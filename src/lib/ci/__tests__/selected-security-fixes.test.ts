import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { Request, Response } from "undici";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { transpileModule, ModuleKind } from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "@/lib/mcp/rate-limit";
import {
  invalidJsonResponse,
  readJsonBody,
} from "../../../../supabase/functions/_shared/request-body";
import { isActiveAccount } from "../../../../supabase/functions/_shared/account-status";
import { isEmailAddress } from "../../../../supabase/functions/_shared/email-address";
import { outputAccessError } from "../../../../supabase/functions/fhir-export/output-access";
import {
  signExportOutput,
  verifyExportOutput,
} from "../../../../supabase/functions/fhir-export/output-proof";
import {
  checkShareToken,
  createShareToken,
  MAX_SHARE_DAYS,
} from "../../../../supabase/functions/fhir-export/share-token";

type Result = { data?: unknown; error?: unknown; count?: number };
type Handler = (request: Request) => Promise<Response>;

/** Each key the shared limiter was asked to count, as endpoint:key. */
const rateLimitKeys: string[] = [];
/** Who the shared sender was asked to email. */
const sentEmails: string[] = [];

function loadHandler(name: string, createClient: () => unknown) {
  const source = readFileSync(
    resolve(`supabase/functions/${name}/index.ts`),
    "utf8",
  ).replace(/^import[\s\S]*?from\s+["'][^"']+["'];/gm, "");
  const holder: { handler?: Handler } = {};
  runInNewContext(
    transpileModule(source, { compilerOptions: { module: ModuleKind.None } })
      .outputText,
    {
      Deno: {
        env: { get: () => "test-config" },
        serve: (handler: Handler) => {
          holder.handler = handler;
        },
      },
      createClient,
      // The call log wrapper is not under test here: the handler runs bare.
      withInvocationLog: (_name: string, handler: Handler) => handler,
      trustedClientIp: clientIp,
      readJsonBody,
      invalidJsonResponse,
      isActiveAccount,
      outputAccessError,
      signExportOutput,
      verifyExportOutput,
      checkShareToken,
      createShareToken,
      MAX_SHARE_DAYS,
      outboundEmailAllowed: async () => true,
      // The shared sender: here every email is accepted.
      sendEmail: async (email: { to: string[] }) => {
        sentEmails.push(email.to.join(","));
        return {
          outcome: "sent",
          accepted: 1,
          sender: "support@myhealthcheckup.co.uk",
          status: 200,
          error: null,
        };
      },
      // The real rule for what counts as one email address.
      isEmailAddress,
      BRAND_SENDER_NAME: "YourHealth Checkup",
      SUPPORT_ADDRESS: "support@myhealthcheckup.co.uk",
      // The shared limiter: a keyed hash of the address, never the address.
      ipRateKey: async () => "hashed-address",
      hmacHex: async () => "hashed-mailbox",
      rateLimitHit: async (_client: unknown, endpoint: string, key: string) => {
        rateLimitKeys.push(`${endpoint}:${key}`);
        return true;
      },
      Request,
      Response,
      URL,
      TextEncoder,
      crypto: webcrypto,
      console,
      buildBundle: vi.fn(() => ({ entry: [] })),
      validateBundle: (bundle: unknown) => bundle,
    },
  );
  if (!holder.handler) throw new Error("Missing handler");
  return holder.handler;
}

function mockClient(results: Record<string, Result>) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: "verified-user" } } }),
      getClaims: async () => ({ data: { claims: { sub: "verified-user" } } }),
    },
    from(table: string) {
      const chain: Record<string, unknown> = {};
      for (const method of [
        "select",
        "eq",
        "is",
        "order",
        "limit",
        "gte",
        "insert",
        "update",
      ]) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return chain;
        };
      }
      chain.maybeSingle = async () => results[table] ?? {};
      chain.single = async () => results[table] ?? {};
      chain.then = (resolveResult: (result: Result) => unknown) =>
        Promise.resolve(results[table] ?? {}).then(resolveResult);
      return chain;
    },
    rpc: async (fn: string, args: unknown) => {
      calls.push({ table: `rpc:${fn}`, method: "rpc", args: [args] });
      return results[`rpc:${fn}`] ?? {};
    },
  };
  return { client, calls };
}

describe("FHIR shared export consent", () => {
  const grant = {
    id: "grant",
    user_id: "owner",
    status: "active",
    expires_at: "2099-01-01",
  };
  const DAY = 86_400_000;
  const sharedRequest = (token: string) =>
    new Request(`https://example.test/fhir-export/shared/${token}`);
  const request = async (expiresAt = Date.now() + DAY, owner = "owner") =>
    sharedRequest(await createShareToken(owner, expiresAt, "test-config"));

  beforeEach(() => vi.stubGlobal("crypto", webcrypto));
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the signed expiry when the owner extends the grant row", async () => {
    const attempts: [Request, string][] = [
      // The row says 2099; the link itself ran out a second ago.
      [await request(Date.now() - 1000), "grant_expired"],
      [sharedRequest("a".repeat(136)), "grant_unverified"],
      // A link hash the owner wrote into the row themselves.
      [sharedRequest("a".repeat(64)), "grant_unverified"],
      [await request(undefined, "someone-else"), "grant_unverified"],
    ];
    for (const [attempt, error] of attempts) {
      const { client, calls } = mockClient({
        data_sharing_grants: { data: grant },
        clinical_consent_records: { data: { id: "c1", expires_at: null } },
      });
      const response = await loadHandler("fhir-export", () => client)(attempt);
      expect(response.status).toBe(410);
      expect(await response.json()).toEqual({ error });
      expect(calls.some((c) => c.table === "biomarker_readings")).toBe(false);
    }
  });

  it.each([
    [36_500, MAX_SHARE_DAYS],
    ["never", 30],
    [7, 7],
  ])("issues a link for %s days that ends after %s", async (asked, given) => {
    const { client } = mockClient({
      data_sharing_grants: { data: { id: "grant", expires_at: "x" } },
      clinical_consent_records: { data: { id: "c1", expires_at: null } },
    });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(
      new Request("https://example.test/fhir-export/grants", {
        method: "POST",
        headers: { Authorization: "Bearer test" },
        body: JSON.stringify({
          recipient_email: "gp@example.test",
          purpose: "Follow-up appointment",
          expires_in_days: asked,
        }),
      }),
    );
    expect(response.status).toBe(201);
    const { access_token } = (await response.json()) as {
      access_token: string;
    };
    const at = (days: number) =>
      checkShareToken(
        access_token,
        "verified-user",
        "test-config",
        Date.now() + days * DAY,
      );
    expect(await at(given - 0.01)).toBe("valid");
    expect(await at(given + 0.01)).toBe("expired");
  });

  it.each([
    [{ data: { id: "grant" } }, 200],
    [{ data: null }, 409],
  ])("revokes a grant only while it is active", async (result, status) => {
    const { client, calls } = mockClient({ data_sharing_grants: result });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(
      new Request(
        "https://example.test/fhir-export/grants/00000000-0000-0000-0000-000000000001/revoke",
        {
          method: "POST",
          headers: { Authorization: "Bearer test" },
          body: JSON.stringify({ reason: "Changed my mind" }),
        },
      ),
    );
    expect(response.status).toBe(status);
    // The database applies this filter, so a second revocation matches no row.
    expect(
      calls.some(
        (c) =>
          c.method === "eq" && c.args[0] === "status" && c.args[1] === "active",
      ),
    ).toBe(true);
  });

  it("adds to the recorded number of accesses", async () => {
    const { client, calls } = mockClient({
      data_sharing_grants: { data: { ...grant, access_count: 4 } },
      clinical_consent_records: { data: { id: "c1", expires_at: null } },
    });
    await loadHandler("fhir-export", () => client)(await request());
    expect(calls.find((c) => c.method === "update")?.args[0]).toMatchObject({
      access_count: 5,
    });
  });

  // Until 31/12/2026 every call to the read log failed in the database and
  // the function dropped the answer, so no read of health data was recorded.
  it("records a recipient's read against the sharing grant", async () => {
    const { client, calls } = mockClient({
      data_sharing_grants: { data: grant },
      clinical_consent_records: { data: { id: "c1", expires_at: null } },
    });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(await request());
    expect(response.status).toBe(200);
    expect(
      calls.find((c) => c.table === "rpc:log_data_access_with_reason")?.args[0],
    ).toEqual({
      _table_name: "data_sharing_grants",
      _record_id: "grant",
      _reason_code: "DATA_SHARING_GRANT_ACCESS",
      _purpose: "Recipient accessed grant grant",
      _classification: "C3",
    });
  });

  it("says so when a read could not be recorded", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = mockClient({
      data_sharing_grants: { data: grant },
      clinical_consent_records: { data: { id: "c1", expires_at: null } },
      "rpc:log_data_access_with_reason": {
        error: { message: "permission denied for table audit_logs" },
      },
    });
    await loadHandler("fhir-export", () => client)(await request());
    expect(said).toHaveBeenCalledWith(
      "fhir-export: the read was not recorded (DATA_SHARING_GRANT_ACCESS): permission denied for table audit_logs",
    );
    said.mockRestore();
  });

  it.each([
    { data: null },
    { data: { id: "c1", expires_at: "2020-01-01" } },
    { error: { message: "unavailable" } },
  ])(
    "blocks private reads when consent is absent, expired or unavailable",
    async (consent) => {
      const { client, calls } = mockClient({
        data_sharing_grants: { data: grant },
        clinical_consent_records: consent,
      });
      const response = await loadHandler(
        "fhir-export",
        () => client,
      )(await request());
      expect(response.status).toBe(403);
      expect(
        calls.some((call) =>
          ["uploaded_test_results", "biomarker_readings"].includes(call.table),
        ),
      ).toBe(false);
      expect(calls.some((call) => call.table === "user_consents")).toBe(false);
    },
  );

  it.each([
    [{ data: { account_status: "suspended" } }, 403],
    [{ data: { account_status: "deleted" } }, 403],
    [{ error: { message: "unavailable" } }, 500],
  ])(
    "blocks a shared link when the owner is not confirmed active",
    async (profile, status) => {
      const { client, calls } = mockClient({
        data_sharing_grants: { data: grant },
        clinical_consent_records: { data: { id: "c1", expires_at: null } },
        user_profiles: profile,
      });
      const response = await loadHandler(
        "fhir-export",
        () => client,
      )(await request());
      expect(response.status).toBe(status);
      expect(
        calls.some(
          (c) =>
            c.table === "user_profiles" &&
            c.args[0] === "user_id" &&
            c.args[1] === "owner",
        ),
      ).toBe(true);
      expect(
        calls.some((c) =>
          ["uploaded_test_results", "biomarker_readings"].includes(c.table),
        ),
      ).toBe(false);
    },
  );

  it("reads only a live fhir_data_export consent for the grant owner", async () => {
    const { client, calls } = mockClient({
      data_sharing_grants: { data: grant },
      clinical_consent_records: { data: { id: "c1", expires_at: null } },
    });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(await request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const consentCalls = calls.filter(
      (call) => call.table === "clinical_consent_records",
    );
    const has = (method: string, a0: unknown, a1: unknown) =>
      consentCalls.some(
        (c) => c.method === method && c.args[0] === a0 && c.args[1] === a1,
      );
    expect(has("eq", "user_id", "owner")).toBe(true);
    expect(has("eq", "consent_type", "fhir_data_export")).toBe(true);
    expect(has("eq", "granted", true)).toBe(true);
    expect(has("is", "revoked_at", null)).toBe(true);
  });

  const consentPost = (body: unknown) =>
    new Request("https://example.test/fhir-export/consent", {
      method: "POST",
      headers: { Authorization: "Bearer test" },
      body: JSON.stringify(body),
    });

  it("grants through record_grant_consent with the shown wording hash", async () => {
    const { client, calls } = mockClient({});
    const hash = "a".repeat(64);
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(consentPost({ grant: true, version: "1.0", wording_hash: hash }));
    expect(response.status).toBe(200);
    expect(calls.some((call) => call.table === "user_consents")).toBe(false);
    expect(
      calls.find((call) => call.table === "rpc:record_grant_consent")?.args[0],
    ).toEqual({
      p_type: "fhir_data_export",
      p_version: "1.0",
      p_wording_hash: hash,
    });
  });

  it("refuses a grant without the wording hash", async () => {
    const { client, calls } = mockClient({});
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(consentPost({ grant: true }));
    expect(response.status).toBe(400);
    expect(calls.some((call) => call.method === "rpc")).toBe(false);
  });

  it("passes the database reason through when a grant is refused", async () => {
    const { client } = mockClient({
      "rpc:record_grant_consent": {
        error: { code: "P0001", hint: "gate_closed" },
      },
    });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(
      consentPost({
        grant: true,
        version: "1.0",
        wording_hash: "b".repeat(64),
      }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "gate_closed" });
  });

  it("withdraws through record_withdraw_consent and reports failure", async () => {
    const { client, calls } = mockClient({
      "rpc:record_withdraw_consent": { error: { message: "unavailable" } },
    });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(consentPost({ grant: false }));
    expect(response.status).toBe(400);
    expect(
      calls.find((call) => call.table === "rpc:record_withdraw_consent")
        ?.args[0],
    ).toEqual({ p_type: "fhir_data_export" });
  });
});

describe("selected subscriber and export security fixes", () => {
  beforeEach(() => vi.stubGlobal("crypto", webcrypto));
  afterEach(() => vi.unstubAllGlobals());

  it("signs the output produced by the async export handler", async () => {
    const jobId = "00000000-0000-0000-0000-000000000001";
    const { client, calls } = mockClient({
      fhir_export_jobs: { data: { id: jobId, expires_at: "2099-01-01" } },
      clinical_consent_records: { data: { expires_at: null } },
      uploaded_test_results: { data: [] },
      biomarker_readings: { data: [] },
    });
    const response = await loadHandler(
      "fhir-export",
      () => client,
    )(
      new Request("https://example.test/fhir-export/$export", {
        method: "POST",
        headers: { Authorization: "Bearer test" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(202);
    await vi.waitFor(() =>
      expect(
        calls.some((call) => {
          const update = call.args[0] as { status?: string } | undefined;
          return call.method === "update" && update?.status === "completed";
        }),
      ).toBe(true),
    );
    const completed = calls.find((call) => {
      const update = call.args[0] as { status?: string } | undefined;
      return call.method === "update" && update?.status === "completed";
    });
    const update = completed?.args[0] as {
      output: unknown;
      expires_at: string;
    };
    // The row says 2099; the server sets and signs its own seven days.
    const days = (Date.parse(update.expires_at) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
    expect(
      await verifyExportOutput(
        jobId,
        "verified-user",
        update.expires_at,
        update.output,
        "test-config",
      ),
    ).toBe(true);
  });
  it("newsletter signup never reads or updates private subscriber records", async () => {
    // The handler does the same for an address that is new, pending,
    // unsubscribed or already active: one call to the database function
    // that holds the rule (migration 20261231131000), which gives back only
    // the unsubscribe token for the email. It never reads the list, so its
    // answer cannot tell a caller who is subscribed, and it never writes a
    // status, so it cannot undo an opt-out.
    const { client, calls } = mockClient({
      "rpc:newsletter_request_confirmation": {
        data: "7b0a4f6e-3c1d-4e2a-9f5b-0a1b2c3d4e5f",
      },
    });
    sentEmails.length = 0;
    const response = await loadHandler(
      "newsletter-subscribe",
      () => client,
    )(
      new Request("https://example.test/newsletter-subscribe", {
        method: "POST",
        body: JSON.stringify({
          email: "visitor@example.test",
          consent: true,
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      message:
        "Check your inbox. We have sent a link to confirm your subscription.",
    });
    expect(calls.filter((call) => call.method !== "rpc")).toEqual([]);
    expect(calls.map((call) => call.table)).toEqual([
      "rpc:newsletter_request_confirmation",
    ]);
    const [args] = calls[0].args as [Record<string, unknown>];
    expect(Object.keys(args).sort()).toEqual([
      "p_email",
      "p_expires_at",
      "p_source",
      "p_token_hash",
    ]);
    // Nothing is active until the mailbox follows the link in this email.
    expect(sentEmails).toEqual(["visitor@example.test"]);
    // The limiters count hashes through the shared counter: one of the
    // caller's address, one of the mailbox named. The function writes no
    // address of either kind to api_rate_limits.
    expect(rateLimitKeys.slice(-2)).toEqual([
      "newsletter-subscribe:hashed-address",
      "newsletter-subscribe-recipient:hashed-mailbox",
    ]);
    expect(calls.filter((call) => call.table === "api_rate_limits")).toEqual(
      [],
    );
  });

  it.each(["output", "status"])(
    "rejects fabricated completed export %s",
    async (route) => {
      const { client } = mockClient({
        fhir_export_jobs: {
          data: {
            user_id: "verified-user",
            status: "completed",
            expires_at: "2099-01-01",
            output: { bundle: { invented: true } },
          },
        },
        clinical_consent_records: { data: { expires_at: null } },
      });
      const response = await loadHandler(
        "fhir-export",
        () => client,
      )(
        new Request(
          `https://example.test/fhir-export/${route}/00000000-0000-0000-0000-000000000001`,
          { headers: { Authorization: "Bearer test" } },
        ),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "export_unverified" });
    },
  );

  it("verifies server output after jsonb reordering but rejects altered output or identity", async () => {
    const output = {
      bundle: { resourceType: "Bundle", entry: [] },
      request: "export",
    };
    const proof = await signExportOutput(
      "job",
      "owner",
      "2099-01-01",
      output,
      "test-config",
    );
    const reordered = {
      request: "export",
      bundle: { entry: [], resourceType: "Bundle" },
      proof,
    };
    expect(
      await verifyExportOutput(
        "job",
        "owner",
        "2099-01-01T00:00:00+00:00",
        reordered,
        "test-config",
      ),
    ).toBe(true);
    for (const [job, owner, expiry, data] of [
      ["other-job", "owner", "2099-01-01", reordered],
      ["job", "other-owner", "2099-01-01", reordered],
      ["job", "owner", "2099-01-02", reordered],
      [
        "job",
        "owner",
        "2099-01-01",
        { ...reordered, bundle: { invented: true } },
      ],
    ] as const) {
      expect(
        await verifyExportOutput(job, owner, expiry, data, "test-config"),
      ).toBe(false);
    }
    expect(
      await verifyExportOutput("job", "owner", "2099-01-01", reordered, ""),
    ).toBe(false);
  });

  it.each(["output", "status"])(
    "accepts an intact server-signed export %s and rejects tampering",
    async (route) => {
      const jobId = "00000000-0000-0000-0000-000000000001";
      const output = {
        bundle: { resourceType: "Bundle", entry: [] },
        output: [{ type: "Bundle", url: "https://example.test/output" }],
      };
      const proof = await signExportOutput(
        jobId,
        "verified-user",
        "2099-01-01",
        output,
        "test-config",
      );
      for (const tampered of [false, true]) {
        const { client } = mockClient({
          fhir_export_jobs: {
            data: {
              user_id: "verified-user",
              status: "completed",
              expires_at: "2099-01-01",
              output: {
                ...output,
                ...(tampered ? { bundle: { invented: true } } : {}),
                proof,
              },
            },
          },
          clinical_consent_records: { data: { expires_at: null } },
        });
        const response = await loadHandler(
          "fhir-export",
          () => client,
        )(
          new Request(`https://example.test/fhir-export/${route}/${jobId}`, {
            headers: { Authorization: "Bearer test" },
          }),
        );
        expect(response.status).toBe(tampered ? 409 : 200);
        if (!tampered) {
          const data = await response.json();
          expect(data).toEqual(
            route === "output" ? output.bundle : { output: output.output },
          );
        }
      }
    },
  );
});

describe("translation quota identity", () => {
  it("uses the same verified identity despite forged forwarding headers", async () => {
    const { client, calls } = mockClient({ api_rate_limits: { count: 300 } });
    const handler = loadHandler("translate", () => client);
    for (const ip of ["1.2.3.4", "5.6.7.8"]) {
      const response = await handler(
        new Request("https://example.test/translate", {
          method: "POST",
          headers: { Authorization: "Bearer test", "x-forwarded-for": ip },
          body: JSON.stringify({ texts: ["Hello"], language: "fr" }),
        }),
      );
      expect(response.status).toBe(429);
    }
    expect(
      calls.filter((call) => call.method === "eq").map((call) => call.args),
    ).toEqual([
      ["client_key", "translate:user:verified-user"],
      ["client_key", "translate:user:verified-user"],
    ]);
  });

  it("fails closed when quota storage is unavailable", async () => {
    const { client } = mockClient({
      api_rate_limits: { error: { message: "unavailable" } },
    });
    const response = await loadHandler(
      "translate",
      () => client,
    )(
      new Request("https://example.test/translate", {
        method: "POST",
        headers: { Authorization: "Bearer test" },
        body: JSON.stringify({ texts: ["Hello"], language: "fr" }),
      }),
    );
    expect(response.status).toBe(503);
  });
});
