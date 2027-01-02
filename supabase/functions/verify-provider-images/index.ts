// For every listed test, checks that the stored image_url is present, not a
// placeholder, hosted by the provider or by us, reachable, and an image. Each
// result is a row in public.provider_image_audit under one run_id.
//
// Called weekly by the cron job verify-provider-images-weekly, and by an admin
// with two-step sign-in from Crux Control. It takes about half a minute. It
// answers 500 when a result could not be stored: a check nobody can read back
// has not been done. Optional ?provider=<provider_id> checks one provider.
import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { allowedPicture } from "./hosts.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";

const PLACEHOLDER_PATTERNS = [
  /gb\.png/i,
  /flag/i,
  /placeholder/i,
  /no[-_ ]image/i,
  /default/i,
];

interface Row {
  id: string;
  provider_id: string;
  category: string | null;
  provider_test_id: string | null;
  test_name: string | null;
  image_url: string | null;
}

const PAGE_SIZE = 1000;
const CONCURRENCY = 12;

interface Result {
  status:
    | "ok"
    | "missing"
    | "placeholder"
    | "unreachable"
    | "wrong_type"
    | "wrong_host";
  http_status?: number;
  content_type?: string;
  issue?: string;
}

const MOST_REDIRECTS = 3;

const wrongHost = (row: Row, what: "address" | "redirect"): Result => ({
  status: "wrong_host",
  issue:
    what === "address"
      ? `host not in allowlist for ${row.provider_id}`
      : `redirects to a host not in allowlist for ${row.provider_id}`,
});

/**
 * Asks for a picture and follows each redirect only to a place its provider's
 * pictures may be. Null when one leads elsewhere: that address is not opened.
 */
async function askWithin(
  providerId: string,
  start: URL,
  method: "HEAD" | "GET",
): Promise<Response | null> {
  let url = start;
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, {
      method,
      ...(method === "GET" ? { headers: { Range: "bytes=0-0" } } : {}),
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    // Only the status and the type are read.
    await res.body?.cancel();
    const target = res.headers.get("location");
    if (res.status < 300 || res.status > 399 || !target) return res;
    if (hop >= MOST_REDIRECTS) throw new Error("too many redirects");
    const next = allowedPicture(providerId, target, url);
    if (!next) return null;
    url = next;
  }
}

async function checkOne(row: Row): Promise<Result> {
  const url = row.image_url?.trim();
  if (!url) return { status: "missing", issue: "image_url is null/empty" };

  if (PLACEHOLDER_PATTERNS.some((re) => re.test(url))) {
    return {
      status: "placeholder",
      issue: `matches placeholder pattern (${url})`,
    };
  }

  const place = allowedPicture(row.provider_id, url);
  if (!place) return wrongHost(row, "address");

  try {
    let res = await askWithin(row.provider_id, place, "HEAD");
    // Some CDNs don't allow HEAD: fall back to a GET of one byte.
    if (res?.status === 405 || res?.status === 403)
      res = await askWithin(row.provider_id, place, "GET");
    if (!res) return wrongHost(row, "redirect");
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok) {
      return {
        status: "unreachable",
        http_status: res.status,
        content_type: ct,
        issue: `HTTP ${res.status}`,
      };
    }
    if (!/^image\//i.test(ct) && !/octet-stream/i.test(ct)) {
      return {
        status: "wrong_type",
        http_status: res.status,
        content_type: ct,
        issue: `content-type ${ct}`,
      };
    }
    return { status: "ok", http_status: res.status, content_type: ct };
  } catch (error) {
    return {
      status: "unreachable",
      issue: error instanceof Error ? error.message : "request failed",
    };
  }
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status });

Deno.serve(
  withAdminCors(
    withInvocationLog("verify-provider-images", async (req) => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const authHeader = req.headers.get("Authorization") ?? "";
      if (
        !(await isServiceRoleCaller(
          authHeader,
          serviceKey,
          authAdminProbe(supabaseUrl),
        ))
      ) {
        const refusal = await verifyAdminCaller(authHeader);
        if (refusal) return json({ error: refusal.error }, refusal.status);
      }
      const providerFilter = new URL(req.url).searchParams.get("provider");
      if (providerFilter !== null && !/^[a-z0-9-]{1,60}$/.test(providerFilter))
        return json({ error: "provider is not a provider id" }, 400);

      const db = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false },
      });
      const rows: Row[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        let query = db
          .from("provider_tests")
          .select(
            "id, provider_id, category, provider_test_id, test_name, image_url",
          )
          .eq("is_active", true)
          .order("id")
          .range(from, from + PAGE_SIZE - 1);
        if (providerFilter) query = query.eq("provider_id", providerFilter);
        const { data, error } = await query;
        if (error) {
          console.error("image check: tests could not be read", error.code);
          return json({ error: "The list of tests could not be read." }, 500);
        }
        rows.push(...((data ?? []) as Row[]));
        if (!data || data.length < PAGE_SIZE) break;
      }
      if (rows.length === 0)
        return json({ error: "No listed test was found." }, 500);

      const runId = crypto.randomUUID();
      const counts: Record<Result["status"], number> = {
        ok: 0,
        missing: 0,
        placeholder: 0,
        unreachable: 0,
        wrong_type: 0,
        wrong_host: 0,
      };
      const records: Array<Record<string, unknown>> = [];
      let next = 0;
      const worker = async (): Promise<void> => {
        for (let row = rows[next++]; row; row = rows[next++]) {
          const result = await checkOne(row);
          counts[result.status]++;
          records.push({
            run_id: runId,
            provider_id: row.provider_id,
            category: row.category,
            provider_test_id: row.provider_test_id,
            test_name: row.test_name,
            image_url: row.image_url,
            status: result.status,
            http_status: result.http_status ?? null,
            content_type: result.content_type ?? null,
            issue: result.issue ?? null,
          });
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));

      for (let at = 0; at < records.length; at += 500) {
        const { error } = await db
          .from("provider_image_audit")
          .insert(records.slice(at, at + 500));
        if (error) {
          console.error("image check: results could not be stored", error.code);
          return json(
            {
              error:
                "The images were checked, but the results could not be stored.",
            },
            500,
          );
        }
      }
      return json({ ok: true, run_id: runId, checked: records.length, counts });
    }),
  ),
);
