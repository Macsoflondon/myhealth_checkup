import { FunctionsHttpError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

/**
 * Backup codes are made, checked and removed by the mfa-recovery function
 * (since 31/12/2026). The browser never calls the old database function, never
 * reads a hash and shows the function's own reason for a refusal.
 */
const { invoke, rpc, refreshSession, tables } = vi.hoisted(() => ({
  invoke: vi.fn(),
  rpc: vi.fn(),
  refreshSession: vi.fn(),
  tables: {} as Record<string, unknown>,
}));
const stub = queryStub((table) => tables[table] ?? { data: [], error: null });
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke },
    rpc,
    auth: { refreshSession },
    from: (table: string) => stub.from(table),
  },
}));

const {
  discardBackupCodes,
  getBackupCodeStatus,
  redeemBackupCode,
  replaceBackupCodes,
} = await import("./mfa");

/** What the client returns when the function answers with an error status. */
const refusal = (status: number, body: unknown) => ({
  data: null,
  error: new FunctionsHttpError(new Response(JSON.stringify(body), { status })),
});

beforeEach(() => {
  vi.clearAllMocks();
  stub.queries.length = 0;
  for (const key of Object.keys(tables)) delete tables[key];
});

describe("replaceBackupCodes", () => {
  it("asks the function for new codes and never the old database function", async () => {
    invoke.mockResolvedValue({
      data: { ok: true, codes: ["ABCDE-FGHJK", "LMNPQ-RSTUV"] },
      error: null,
    });
    expect(await replaceBackupCodes()).toEqual(["ABCDE-FGHJK", "LMNPQ-RSTUV"]);
    expect(invoke).toHaveBeenCalledWith("mfa-recovery", {
      body: { action: "issue" },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    [403, "two_step_required", /complete two-step verification/],
    [401, "not_authenticated", /sign in again/],
    [429, "rate_limited", /Wait 15 minutes/],
    [500, "codes_not_stored", /couldn't create your backup codes/],
  ])("explains a %s refusal (%s)", async (status, reason, message) => {
    invoke.mockResolvedValue(refusal(status, { ok: false, reason }));
    await expect(replaceBackupCodes()).rejects.toThrow(message);
  });

  it("does not show codes from an answer it cannot read", async () => {
    for (const data of [
      null,
      { ok: true },
      { ok: true, codes: [] },
      { ok: true, codes: [7] },
      { ok: false, codes: ["ABCDE-FGHJK"] },
    ]) {
      invoke.mockResolvedValue({ data, error: null });
      await expect(replaceBackupCodes()).rejects.toThrow(
        /couldn't create your backup codes/,
      );
    }
    invoke.mockResolvedValue({ data: null, error: new Error("offline") });
    await expect(replaceBackupCodes()).rejects.toThrow(
      /couldn't create your backup codes/,
    );
  });
});

describe("redeemBackupCode", () => {
  it("sends the code and refreshes the session when it is accepted", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    expect(await redeemBackupCode(" abcde-fghjk ")).toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith("mfa-recovery", {
      body: { code: "abcde-fghjk" },
    });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("shows the function's own reason when a code is refused", async () => {
    invoke.mockResolvedValue(
      refusal(429, {
        ok: false,
        reason: "rate_limited",
        message: "Too many attempts. Wait 15 minutes, then try again.",
      }),
    );
    expect(await redeemBackupCode("ABCDE-FGHJK")).toEqual({
      ok: false,
      message: "Too many attempts. Wait 15 minutes, then try again.",
    });
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("still answers when the function cannot be reached", async () => {
    invoke.mockResolvedValue({ data: null, error: new Error("offline") });
    const result = await redeemBackupCode("ABCDE-FGHJK");
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("was not accepted"),
    });
  });

  it("asks for a code before it calls anything", async () => {
    expect(await redeemBackupCode("   ")).toEqual({
      ok: false,
      message: "Enter one of your backup codes.",
    });
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("getBackupCodeStatus", () => {
  it("reads which codes are used and their format, never a hash", async () => {
    tables["mfa_backup_codes"] = {
      data: [
        { id: "1", used_at: null, hash_algorithm: "pbkdf2-sha256" },
        { id: "2", used_at: "2026-12-31T10:00:00Z", hash_algorithm: "sha256" },
      ],
      error: null,
    };
    expect(await getBackupCodeStatus()).toEqual({
      unused: 1,
      oldFormat: false,
    });
    const selected = stub.callsOn("mfa_backup_codes")[0];
    expect(selected).toEqual(["select", ["id, used_at, hash_algorithm"]]);
  });

  it("reports an unused code in the old format", async () => {
    tables["mfa_backup_codes"] = {
      data: [{ id: "1", used_at: null, hash_algorithm: "sha256" }],
      error: null,
    };
    expect(await getBackupCodeStatus()).toEqual({ unused: 1, oldFormat: true });
  });

  it("answers null when the codes cannot be read, and none when there are none", async () => {
    tables["mfa_backup_codes"] = { data: null, error: { message: "denied" } };
    expect(await getBackupCodeStatus()).toBeNull();
    tables["mfa_backup_codes"] = { data: [], error: null };
    expect(await getBackupCodeStatus()).toEqual({
      unused: 0,
      oldFormat: false,
    });
  });
});

describe("discardBackupCodes", () => {
  it("asks the function, which keeps the codes while an authenticator is in use", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    expect(await discardBackupCodes()).toBe(true);
    expect(invoke).toHaveBeenCalledWith("mfa-recovery", {
      body: { action: "discard" },
    });
    invoke.mockResolvedValue(
      refusal(409, { ok: false, reason: "authenticator_present" }),
    );
    expect(await discardBackupCodes()).toBe(false);
    // The browser itself never deletes a code.
    expect(stub.callsOn("mfa_backup_codes")).toEqual([]);
  });
});
