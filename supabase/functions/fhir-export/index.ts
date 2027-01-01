/* eslint-disable @typescript-eslint/no-explicit-any -- TODO: type properly; inherited from upstream merge 2026-07-10 */
// FHIR R4 export + async bulk-data pattern + consent-based sharing grants.
//
// Routes (all under /fhir-export):
//   GET  /metadata            -> FHIR CapabilityStatement
//   GET  /consent             -> current export consent status
//   POST /consent             -> grant/withdraw consent { grant: boolean }
//   GET  /                    -> synchronous FHIR Bundle download (kept for backward compat)
//   POST /$export             -> async export kickoff (202 + Content-Location)
//   GET  /status/:jobId       -> async export status/manifest
//   GET  /output/:jobId       -> download completed bundle
//   GET  /grants              -> list caller's data-sharing grants
//   POST /grants              -> create grant { recipient_email, recipient_org?, purpose, expires_in_days? }
//   POST /grants/:id/revoke   -> revoke grant { reason }
//   GET  /shared/:token       -> anonymous fetch by grant access token (recipient view)
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  buildBundle,
  buildCapabilityStatement,
  validateBundle,
} from "../_shared/fhir.ts";
import { isActiveAccount } from "../_shared/account-status.ts";
import { outputAccessError, type StoredExportJob } from "./output-access.ts";
import { signExportOutput, verifyExportOutput } from "./output-proof.ts";
import {
  checkShareToken,
  createShareToken,
  MAX_SHARE_DAYS,
} from "./share-token.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, prefer",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const CONSENT_TYPE = "fhir_data_export";
const EXPORT_DAYS = 7;
/** The error an answer carries in place of data nobody could account for. */
const READ_NOT_RECORDED = "read_not_recorded";

function json(
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });
}

function fhirJson(
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/fhir+json",
      ...extra,
    },
  });
}

/** The code an answer or a job row carries for a failure. Never its own text. */
const failureCode = (error: unknown): string =>
  error instanceof Error && error.message === READ_NOT_RECORDED
    ? READ_NOT_RECORDED
    : "export_failed";

/** Keeps the cause in the function's log and answers with a code of ours. */
function failed(code: string, cause: unknown) {
  console.error(`fhir-export: ${code}:`, cause);
  return json(500, { error: code });
}

function exportFailed(reason: string) {
  if (reason === READ_NOT_RECORDED)
    return json(503, {
      error: READ_NOT_RECORDED,
      message:
        "We did not send the data, because we could not record that it was read. Try again later.",
    });
  return json(500, { error: "export_failed" });
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function fetchUserData(supabase: SupabaseClient, userId: string) {
  const [uploadsRes, readingsRes] = await Promise.all([
    supabase
      .from("uploaded_test_results")
      .select("id, test_name, provider_id, test_date, uploaded_at, notes")
      .eq("user_id", userId),
    supabase
      .from("biomarker_readings")
      .select(
        "id, biomarker_name, value, unit, reference_range_min, reference_range_max, status, recorded_at, uploaded_test_result_id",
      )
      .eq("user_id", userId),
  ]);
  if (uploadsRes.error) throw new Error(uploadsRes.error.message);
  if (readingsRes.error) throw new Error(readingsRes.error.message);
  return {
    uploads: (uploadsRes.data as any[]) ?? [],
    readings: (readingsRes.data as any[]) ?? [],
  };
}

function consentError(error: { code?: string; hint?: string | null }) {
  // Pass the database's reason code (aal2_required, gate_closed,
  // consent_required:health_record_storage) so the page can explain it.
  const reason = error.hint || "consent_update_failed";
  return json(error.code === "42501" || error.code === "P0001" ? 403 : 400, {
    error: reason,
  });
}

async function activeConsent(supabase: SupabaseClient, userId: string) {
  // clinical_consent_records is the single consent table (My Health Record A3).
  // Signed-in callers read their own rows through RLS; the service client reads
  // the grant owner's rows for the recipient view.
  const { data, error } = await supabase
    .from("clinical_consent_records")
    .select("id, expires_at")
    .eq("user_id", userId)
    .eq("consent_type", CONSENT_TYPE)
    .eq("granted", true)
    .is("revoked_at", null)
    .limit(1)
    .maybeSingle();
  if (error || !data) return false;
  const expires = (data as { expires_at: string | null }).expires_at;
  return !expires || new Date(expires).getTime() > Date.now();
}

/**
 * Records a read of health data in audit_logs. The row names the signed-in
 * user of the client it is given. A recipient has no account, so that read is
 * recorded with the service client against the sharing grant.
 *
 * No record, no data: it throws when the read was not recorded, and every
 * caller records before it hands anything over.
 */
async function auditRead(
  supabase: SupabaseClient,
  reason: string,
  purpose: string,
  record: { table: string; id: string | null } = {
    table: "uploaded_test_results",
    id: null,
  },
) {
  let failure: string | null = null;
  try {
    // The call answers with its error instead of throwing. Until 31/12/2026
    // the answer was dropped, and every call had failed for months unseen.
    const { error } = await supabase.rpc("log_data_access_with_reason", {
      _table_name: record.table,
      _record_id: record.id,
      _reason_code: reason,
      _purpose: purpose,
      _classification: "C3",
    });
    if (error) failure = error.message;
  } catch {
    failure = "no answer";
  }
  if (failure === null) return;
  console.error(
    `fhir-export: the read was not recorded (${reason}): ${failure}`,
  );
  throw new Error(READ_NOT_RECORDED);
}

/** The platform's own object. Absent where the tests run. */
declare const EdgeRuntime:
  { waitUntil(promise: Promise<unknown>): void } | undefined;

Deno.serve(
  withInvocationLog(
    "fhir-export",
    async (req) => {
      if (req.method === "OPTIONS")
        return new Response("ok", { headers: corsHeaders });

      const url = new URL(req.url);
      // The function is mounted under /functions/v1/fhir-export/... — normalise the path
      const path = url.pathname.replace(/^.*\/fhir-export/, "") || "/";

      // ---------- Public routes (no auth) ----------
      if (req.method === "GET" && path === "/metadata") {
        return fhirJson(
          200,
          buildCapabilityStatement(url.origin + "/functions/v1/fhir-export"),
        );
      }

      // Recipient anonymous fetch via grant access token
      const sharedMatch = path.match(/^\/shared\/([a-f0-9]{32,})$/);
      if (req.method === "GET" && sharedMatch) {
        const token = sharedMatch[1];
        const tokenHash = await sha256Hex(token);
        const svc = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        );
        const { data: grant } = await svc
          .from("data_sharing_grants")
          .select("id, user_id, status, expires_at, scope, access_count")
          .eq("access_token_hash", tokenHash)
          .maybeSingle();
        if (!grant) return json(404, { error: "not_found" });
        // The row is owner-writable; the signed expiry inside the link is not.
        const linkState = await checkShareToken(
          token,
          grant.user_id as string,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
        );
        if (linkState !== "valid")
          return json(410, { error: `grant_${linkState}` });
        if (grant.status !== "active")
          return json(410, { error: "grant_" + grant.status });
        if (new Date(grant.expires_at as string).getTime() < Date.now()) {
          await svc
            .from("data_sharing_grants")
            .update({ status: "expired" })
            .eq("id", grant.id);
          return json(410, { error: "grant_expired" });
        }
        try {
          // The service key bypasses row-level security, so a suspended owner's
          // links stop here. The recipient is not told why.
          if (!(await isActiveAccount(svc, grant.user_id as string))) {
            return json(403, { error: "grant_unavailable" });
          }
          if (!(await activeConsent(svc, grant.user_id as string))) {
            return json(403, { error: "consent_required" });
          }
          const { uploads, readings } = await fetchUserData(
            svc,
            grant.user_id as string,
          );
          const bundle = validateBundle(
            buildBundle(grant.user_id as string, uploads, readings),
          );
          await auditRead(
            svc,
            "DATA_SHARING_GRANT_ACCESS",
            `Recipient accessed grant ${grant.id}`,
            { table: "data_sharing_grants", id: grant.id as string },
          );
          await svc
            .from("data_sharing_grants")
            .update({
              last_accessed_at: new Date().toISOString(),
              access_count: ((grant.access_count as number | null) ?? 0) + 1,
            })
            .eq("id", grant.id);
          return fhirJson(200, bundle, { "Cache-Control": "no-store" });
        } catch (e) {
          console.error("fhir-export: the export failed:", e);
          return exportFailed(failureCode(e));
        }
      }

      // ---------- Authenticated routes ----------
      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer "))
        return json(401, { error: "Unauthorized" });

      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } },
      );
      const token = authHeader.replace("Bearer ", "");
      const { data: claimsData, error: claimsErr } =
        await supabase.auth.getClaims(token);
      if (claimsErr || !claimsData?.claims?.sub)
        return json(401, { error: "Unauthorized" });
      const userId = claimsData.claims.sub as string;

      // ---- consent ----
      // Grants and withdrawals go through record_grant_consent and
      // record_withdraw_consent, which check two-factor sign-in, the My Health
      // Record gate and the storage consent, and store only a trusted address hash.
      if (path === "/consent") {
        if (req.method === "GET") {
          const { data } = await supabase
            .from("clinical_consent_records")
            .select("granted_at, revoked_at, version, expires_at")
            .eq("user_id", userId)
            .eq("consent_type", CONSENT_TYPE)
            .order("granted_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          const active = await activeConsent(supabase, userId);
          return json(200, { active, record: data ?? null });
        }
        if (req.method === "POST") {
          const body = await req.json().catch(() => ({}));
          const grant = body?.grant === true;
          if (grant) {
            const version =
              typeof body?.version === "string" ? body.version : "";
            const wordingHash =
              typeof body?.wording_hash === "string" ? body.wording_hash : "";
            if (!version || !/^[0-9a-f]{64}$/.test(wordingHash)) {
              return json(400, { error: "consent_wording_required" });
            }
            const { error } = await supabase.rpc("record_grant_consent", {
              p_type: CONSENT_TYPE,
              p_version: version,
              p_wording_hash: wordingHash,
            });
            if (error) return consentError(error);
            return json(200, { active: true });
          }
          const { error } = await supabase.rpc("record_withdraw_consent", {
            p_type: CONSENT_TYPE,
          });
          if (error) return consentError(error);
          return json(200, { active: false });
        }
      }

      // ---- Async $export (kickoff) ----
      if (req.method === "POST" && path === "/$export") {
        if (!(await activeConsent(supabase, userId))) {
          return json(403, { error: "consent_required" });
        }
        const params = await req.json().catch(() => ({}));
        const { data: job, error } = await supabase
          .from("fhir_export_jobs")
          .insert({
            user_id: userId,
            status: "accepted",
            request_params: params ?? {},
          })
          .select("id")
          .single();
        if (error || !job) return failed("insert_failed", error);

        // Runs on after the answer (edge functions have no queue): a small
        // dataset per user, well within the CPU budget.
        const work = (async () => {
          const svc = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
          );
          await svc
            .from("fhir_export_jobs")
            .update({ status: "in-progress" })
            .eq("id", job.id);
          try {
            const { uploads, readings } = await fetchUserData(svc, userId);
            const bundle = validateBundle(
              buildBundle(userId, uploads, readings),
            );
            // Set here, never read from the row: owners could have edited it.
            const expiresAt = new Date(
              Date.now() + EXPORT_DAYS * 86400_000,
            ).toISOString();
            const output = {
              transactionTime: new Date().toISOString(),
              request: `${url.origin}/functions/v1/fhir-export/$export`,
              requiresAccessToken: true,
              output: [
                {
                  type: "Bundle",
                  url: `${url.origin}/functions/v1/fhir-export/output/${job.id}`,
                  count: bundle.entry.length,
                },
              ],
              error: [],
              bundle,
            };
            const proof = await signExportOutput(
              job.id,
              userId,
              expiresAt,
              output,
              Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
            );
            // With the caller's own client, so the row names the caller. Before the
            // bundle is stored: once it is, it can be downloaded.
            await auditRead(
              supabase,
              "FHIR_ASYNC_EXPORT",
              `Async $export job ${job.id}`,
            );
            const { error: storeErr } = await svc
              .from("fhir_export_jobs")
              .update({
                status: "completed",
                completed_at: new Date().toISOString(),
                expires_at: expiresAt,
                output: { ...output, proof },
              })
              .eq("id", job.id);
            // The client answers with the error, it does not throw. Left
            // alone, the job would read as in progress for good.
            if (storeErr) throw storeErr;
          } catch (e) {
            console.error("fhir-export: the export job failed:", e);
            await svc
              .from("fhir_export_jobs")
              .update({
                status: "error",
                error_message: failureCode(e),
                completed_at: new Date().toISOString(),
              })
              .eq("id", job.id);
          }
        })();
        // Without this the platform may stop the copy of the function, and the
        // export with it, once the answer has gone.
        if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work);

        const contentLocation = `${url.origin}/functions/v1/fhir-export/status/${job.id}`;
        return new Response(null, {
          status: 202,
          headers: { ...corsHeaders, "Content-Location": contentLocation },
        });
      }

      // ---- Async status polling ----
      const statusMatch = path.match(/^\/status\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && statusMatch) {
        const jobId = statusMatch[1];
        const { data: job, error } = await supabase
          .from("fhir_export_jobs")
          .select(
            "id, user_id, status, output, error_message, requested_at, completed_at, expires_at",
          )
          .eq("id", jobId)
          .maybeSingle();
        if (error || !job) return json(404, { error: "job_not_found" });
        if (job.user_id !== userId) return json(403, { error: "forbidden" });
        if (job.status === "accepted" || job.status === "in-progress") {
          return new Response(null, {
            status: 202,
            headers: { ...corsHeaders, "X-Progress": job.status },
          });
        }
        if (job.status === "error")
          return exportFailed(job.error_message ?? "export_failed");
        if (
          !(await verifyExportOutput(
            jobId,
            job.user_id,
            job.expires_at,
            job.output,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
          ))
        )
          return json(409, { error: "export_unverified" });
        // completed — return manifest (Bulk Data spec: exclude the inline bundle from manifest)
        const output = (job.output as any) ?? {};
        const { bundle: _drop, proof: _proof, ...manifest } = output;
        return json(200, manifest);
      }

      // ---- Async output download ----
      const outputMatch = path.match(/^\/output\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && outputMatch) {
        const jobId = outputMatch[1];
        const { data: job } = await supabase
          .from("fhir_export_jobs")
          .select("user_id, status, output, expires_at")
          .eq("id", jobId)
          .maybeSingle();
        if (!job) return json(404, { error: "job_not_found" });
        const accessError = await outputAccessError(
          job as StoredExportJob,
          userId,
          () => activeConsent(supabase, userId),
        );
        if (accessError) {
          return json(accessError.status, { error: accessError.error });
        }
        // Owners can currently write job rows. Status and output are not evidence:
        // require the server's proof, bound to this job, owner, expiry and output.
        if (
          !(await verifyExportOutput(
            jobId,
            job.user_id,
            job.expires_at,
            job.output,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
          ))
        )
          return json(409, { error: "export_unverified" });
        // The export was recorded when it was made. Each download is a read too.
        try {
          await auditRead(
            supabase,
            "FHIR_ASYNC_DOWNLOAD",
            `Downloaded the finished export ${jobId}`,
            { table: "fhir_export_jobs", id: jobId },
          );
        } catch (e) {
          console.error("fhir-export: the export failed:", e);
          return exportFailed(failureCode(e));
        }
        const bundle = (job.output as StoredExportJob["output"])?.bundle;
        const filename = `yourhealth-checkup-fhir-${userId}-${new Date().toISOString().slice(0, 10)}.json`;
        return fhirJson(200, bundle, {
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        });
      }

      // ---- Sharing grants ----
      if (path === "/grants") {
        if (req.method === "GET") {
          const { data, error } = await supabase
            .from("data_sharing_grants")
            .select(
              "id, recipient_email, recipient_org, purpose, status, scope, granted_at, expires_at, revoked_at, revoked_reason, last_accessed_at, access_count",
            )
            .eq("user_id", userId)
            .order("granted_at", { ascending: false });
          if (error) return failed("grants_unreadable", error);
          return json(200, { grants: data ?? [] });
        }
        if (req.method === "POST") {
          if (!(await activeConsent(supabase, userId)))
            return json(403, { error: "consent_required" });
          const body = await req.json().catch(() => ({}));
          const recipient_email = String(body?.recipient_email ?? "")
            .trim()
            .toLowerCase();
          const purpose = String(body?.purpose ?? "").trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient_email))
            return json(400, { error: "invalid_email" });
          if (purpose.length < 10 || purpose.length > 500)
            return json(400, { error: "purpose_length_10_500" });
          const requestedDays = Number(body?.expires_in_days ?? 30);
          const expires_in_days = Math.min(
            MAX_SHARE_DAYS,
            Math.max(1, Number.isFinite(requestedDays) ? requestedDays : 30),
          );
          const expiresAtMs = Date.now() + expires_in_days * 86400_000;
          const rawToken = await createShareToken(
            userId,
            expiresAtMs,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
          );
          const access_token_hash = await sha256Hex(rawToken);
          const { data, error } = await supabase
            .from("data_sharing_grants")
            .insert({
              user_id: userId,
              recipient_email,
              recipient_org: body?.recipient_org
                ? String(body.recipient_org).slice(0, 200)
                : null,
              purpose,
              access_token_hash,
              expires_at: new Date(expiresAtMs).toISOString(),
              scope: body?.scope ?? {
                resources: ["Patient", "DiagnosticReport", "Observation"],
              },
            })
            .select("id, expires_at")
            .single();
          if (error || !data) return failed("insert_failed", error);
          const shareUrl = `${url.origin}/functions/v1/fhir-export/shared/${rawToken}`;
          return json(201, {
            id: data.id,
            expires_at: data.expires_at,
            access_token: rawToken,
            share_url: shareUrl,
          });
        }
      }

      const revokeMatch = path.match(/^\/grants\/([0-9a-f-]{36})\/revoke$/);
      if (req.method === "POST" && revokeMatch) {
        const id = revokeMatch[1];
        const body = await req.json().catch(() => ({}));
        const reason = String(body?.reason ?? "").trim();
        if (reason.length < 3) return json(400, { error: "reason_required" });
        // Revoking happens once: a repeat must not replace the recorded reason.
        const { data: revoked, error } = await supabase
          .from("data_sharing_grants")
          .update({
            status: "revoked",
            revoked_at: new Date().toISOString(),
            revoked_reason: reason,
          })
          .eq("id", id)
          .eq("user_id", userId)
          .eq("status", "active")
          .select("id")
          .maybeSingle();
        if (error) return json(500, { error: "revoke_failed" });
        if (!revoked) return json(409, { error: "grant_not_active" });
        return json(200, { revoked: true });
      }

      // ---- Legacy synchronous download (kept for backward compat) ----
      if (req.method === "GET" && (path === "/" || path === "")) {
        if (!(await activeConsent(supabase, userId))) {
          return json(403, {
            error: "consent_required",
            message: "Grant FHIR export consent before downloading.",
          });
        }
        try {
          const { uploads, readings } = await fetchUserData(supabase, userId);
          const bundle = validateBundle(buildBundle(userId, uploads, readings));
          await auditRead(
            supabase,
            "FHIR_SELF_EXPORT",
            "Patient-initiated FHIR R4 export (Art.20 portability).",
          );
          const filename = `yourhealth-checkup-fhir-${userId}-${new Date().toISOString().slice(0, 10)}.json`;
          return fhirJson(200, bundle, {
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "no-store",
          });
        } catch (e) {
          console.error("fhir-export: the export failed:", e);
          return exportFailed(failureCode(e));
        }
      }

      return json(404, { error: "not_found", path });
    },
    "visitors",
  ),
);
