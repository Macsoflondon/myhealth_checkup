import { afterEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

/**
 * The database writes the change log row for every recipient change that
 * happens (migration 20261231224505). The browser used to write one as well,
 * in a second request. It now records only a change the database refused.
 */
const { answers, rpc } = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  rpc: vi.fn(),
}));
const stub = queryStub(
  (table) => answers[table] ?? { data: null, error: null },
);
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => stub.from(table), rpc },
}));

const { alertRecipientsApi } = await import("../alertRecipients.api");

const RECIPIENT = {
  id: "r1",
  email: "owner@example.test",
  label: null,
  alert_types: ["system_down"],
  enabled: true,
};
const input = {
  email: " Owner@Example.test ",
  alert_types: ["system_down"],
  enabled: true,
};
const logRows = (): unknown[] =>
  stub
    .callsOn("admin_activity_log")
    .filter(([method]: StubCall) => method === "insert")
    .flatMap(([, args]) => args[0] as unknown[]);

afterEach(() => {
  stub.queries.length = 0;
  for (const key of Object.keys(answers)) delete answers[key];
  vi.restoreAllMocks();
});

describe("alertRecipientsApi", () => {
  it("reads the allowed addresses from the database's own list", async () => {
    const addresses = [{ email: "owner@example.test", in_use: true }];
    rpc.mockResolvedValue({ data: addresses, error: null });
    expect(await alertRecipientsApi.allowedAddresses()).toEqual({
      data: addresses,
      error: null,
    });
    expect(rpc).toHaveBeenCalledWith("admin_alert_recipient_addresses");
    rpc.mockResolvedValue({
      data: null,
      error: { message: "denied", code: "42501" },
    });
    // The page shows this sentence, so it is the admin's, not the database's.
    expect(await alertRecipientsApi.allowedAddresses()).toEqual({
      data: [],
      error: new Error(
        "The database refused this read. Sign in again with your two-step code.",
      ),
    });
  });

  it("says a refused change was a change", async () => {
    answers["security_alert_recipients"] = {
      data: null,
      error: { message: "permission denied", code: "42501" },
    };
    const refused = new Error(
      "The database refused this change. Sign in again with your two-step code.",
    );
    expect((await alertRecipientsApi.create(input)).error).toEqual(refused);
    expect((await alertRecipientsApi.update("r1", input)).error).toEqual(
      refused,
    );
    expect((await alertRecipientsApi.toggle("r1", true)).error).toEqual(
      refused,
    );
    expect((await alertRecipientsApi.remove("r1", "a@b.co")).error).toEqual(
      refused,
    );
  });

  it("leaves the change log to the database when a change works", async () => {
    answers["security_alert_recipients"] = { data: RECIPIENT, error: null };
    await alertRecipientsApi.create(input);
    await alertRecipientsApi.update("r1", input);
    await alertRecipientsApi.toggle("r1", false);
    await alertRecipientsApi.remove("r1", RECIPIENT.email);
    expect(stub.callsOn("admin_activity_log")).toEqual([]);
  });

  it("sends the address trimmed and in lower case", async () => {
    answers["security_alert_recipients"] = { data: RECIPIENT, error: null };
    await alertRecipientsApi.create(input);
    expect(stub.callsOn("security_alert_recipients")[0]).toEqual([
      "insert",
      [
        {
          email: "owner@example.test",
          label: null,
          alert_types: ["system_down"],
          enabled: true,
        },
      ],
    ]);
  });

  it("leaves the time of the change to the database", async () => {
    answers["security_alert_recipients"] = { data: RECIPIENT, error: null };
    await alertRecipientsApi.update("r1", input);
    await alertRecipientsApi.toggle("r1", false);
    const sent = stub
      .callsOn("security_alert_recipients")
      .filter(([method]) => method === "update")
      .map(([, args]) => Object.keys(args[0] as object));
    expect(sent).toEqual([
      ["email", "label", "alert_types", "enabled"],
      ["enabled"],
    ]);
  });

  it.each([
    ["insert", () => alertRecipientsApi.create(input), null],
    ["update", () => alertRecipientsApi.update("r1", input), "r1"],
    ["update", () => alertRecipientsApi.toggle("r1", false), "r1"],
    ["delete", () => alertRecipientsApi.remove("r1", RECIPIENT.email), "r1"],
  ] as const)(
    "records a refused %s as refused, under the database's own action name",
    async (operation, change, resourceId) => {
      answers["security_alert_recipients"] = {
        data: null,
        error: { message: "This address is not an allowed alert recipient" },
      };
      const { error } = await change();
      expect(error?.message).toBe(
        "This address is not an allowed alert recipient",
      );
      const rows = logRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        action: `alert_recipient_${operation}`,
        resource_type: "security_alert_recipients",
        resource_id: resourceId,
        success: false,
        error_message: "This address is not an allowed alert recipient",
      });
      // The database stamps the signed-in admin: the browser names nobody.
      expect(rows[0]).not.toHaveProperty("admin_user_id");
    },
  );

  it("still answers when the record of a refused change cannot be written", async () => {
    answers["security_alert_recipients"] = {
      data: null,
      error: { message: "refused" },
    };
    answers["admin_activity_log"] = { error: { message: "also refused" } };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { error } = await alertRecipientsApi.toggle("r1", false);
    expect(error?.message).toBe("refused");
    expect(logged).toHaveBeenCalledWith(
      "change log not written:",
      "also refused",
    );
  });
});
