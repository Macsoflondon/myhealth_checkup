import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { Request, Response } from "undici";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { transpileModule, ModuleKind } from "typescript";
import { describe, expect, it, vi } from "vitest";
import { clientIp } from "@/lib/mcp/rate-limit";
import {
  invalidJsonResponse,
  readJsonBody,
} from "../../../../supabase/functions/_shared/request-body";

type Result = { data?: unknown; error?: unknown; count?: number };
type Handler = (request: Request) => Promise<Response>;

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
      trustedClientIp: clientIp,
      readJsonBody,
      invalidJsonResponse,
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
  const request = () =>
    new Request(`https://example.test/fhir-export/shared/${"a".repeat(64)}`);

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
      )(request());
      expect(response.status).toBe(403);
      expect(
        calls.some((call) =>
          ["uploaded_test_results", "biomarker_readings"].includes(call.table),
        ),
      ).toBe(false);
      expect(calls.some((call) => call.table === "user_consents")).toBe(false);
    },
  );

  it("reads only a live fhir_data_export consent for the grant owner", async () => {
    const { client, calls } = mockClient({
      data_sharing_grants: { data: grant },
      clinical_consent_records: { data: { id: "c1", expires_at: null } },
    });
    const response = await loadHandler("fhir-export", () => client)(request());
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
