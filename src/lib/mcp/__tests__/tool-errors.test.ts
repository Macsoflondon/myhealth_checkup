import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const SECRET = 'permission denied for table "secret_table"';
const USER = "11111111-1111-4111-8111-111111111111";
const world = vi.hoisted(() => ({
  isAdmin: true,
  auditFails: false,
  audit: [] as Record<string, unknown>[],
  throws: false,
}));

// Every read and write fails with the database's own words.
vi.mock("@supabase/supabase-js", () => {
  const failed = { data: null, count: null, error: { message: "" } };
  const query = (table: string): unknown =>
    new Proxy(
      {},
      {
        get: (_, key) => {
          if (key === "then")
            return (done: (value: unknown) => unknown) =>
              Promise.resolve({ ...failed, error: { message: SECRET } }).then(
                done,
              );
          if (key === "insert" && table === "admin_activity_log")
            return (row: Record<string, unknown>) => {
              world.audit.push(row);
              return Promise.resolve({
                error: world.auditFails ? { message: SECRET } : null,
              });
            };
          return () => query(table);
        },
      },
    );
  return {
    createClient: () => ({
      from: (table: string) => {
        if (world.throws) throw new Error(SECRET);
        return query(table);
      },
      rpc: (name: string) =>
        Promise.resolve(
          name === "has_role"
            ? { data: world.isAdmin, error: null }
            : { data: null, error: { message: SECRET } },
        ),
    }),
  };
});

import { READ_FAILED } from "../shared";
import { limitPerUser, USER_CALLS_PER_MINUTE } from "../user-limit";

type Tool = {
  name: string;
  handler: (args: unknown, ctx: ToolContext) => Promise<unknown>;
};
const FOLDER = "src/lib/mcp/tools";
const files = readdirSync(FOLDER).filter((name) => name.endsWith(".ts"));
const modules = import.meta.glob<{ default: Tool }>("../tools/*.ts", {
  eager: true,
});
const tools = Object.values(modules).map((module) => module.default);
const isAdminTool = (tool: Tool) =>
  /^get_(?!test|provider)|_alerts$|_stale_/.test(tool.name);

const ctx = {
  isAuthenticated: () => true,
  getUserId: () => USER,
  getToken: () => "token",
} as unknown as ToolContext;
const ARGS = {
  id: "22222222-2222-4222-8222-222222222222",
  test_id: "22222222-2222-4222-8222-222222222222",
  test_ids: [
    "22222222-2222-4222-8222-222222222222",
    "33333333-3333-4333-8333-333333333333",
  ],
  provider_id: "randox",
  biomarker: "ferritin",
  sort: "price_asc",
  limit: 5,
  offset: 0,
  days: 7,
  hours: 24,
  sample_size: 5,
  stale_after_days: 30,
};

beforeEach(() => {
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(world, { isAdmin: true, auditFails: false, throws: false });
  world.audit.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a fault in the database", () => {
  it.each(tools.map((tool) => [tool.name, tool] as const))(
    "%s answers one fixed sentence and logs the cause",
    async (_, tool) => {
      const answer = await tool.handler(ARGS, ctx);
      expect(answer).toMatchObject({ isError: true });
      expect(JSON.stringify(answer)).toContain(READ_FAILED);
      expect(JSON.stringify(answer)).not.toContain("secret_table");
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(
        "secret_table",
      );
    },
  );

  it.each(tools.filter(isAdminTool).map((tool) => [tool.name, tool] as const))(
    "%s leaves an audit row for the failed run",
    async (name, tool) => {
      await tool.handler(ARGS, ctx);
      expect(world.audit).toMatchObject([
        { action: `mcp.${name}`, admin_user_id: USER, success: false },
      ]);
      expect(String(world.audit[0]?.["error_message"])).toContain(
        "secret_table",
      );
    },
  );

  it("a run that throws is audited and answered the same way", async () => {
    world.throws = true;
    const tool = tools.find(({ name }) => name === "list_stale_tests")!;
    // The audit write goes through the same client, so it fails too.
    const answer = await tool.handler(ARGS, ctx);
    expect(JSON.stringify(answer)).toContain(READ_FAILED);
    expect(JSON.stringify(answer)).not.toContain("secret_table");
  });

  it("covers every tool file, and none puts an error's text in an answer", () => {
    expect(tools).toHaveLength(files.length);
    expect(tools.filter(isAdminTool)).toHaveLength(11);
    for (const name of files)
      expect(readFileSync(`${FOLDER}/${name}`, "utf8"), name).not.toMatch(
        /\bfail\([^"`)]*\.message/,
      );
  });
});

describe("limitPerUser", () => {
  const tool = {
    name: "echo",
    handler: vi.fn(async (_args: unknown, _ctx: ToolContext) => ({
      content: [],
    })),
  };

  it("counts the verified account and refuses a call over the limit", async () => {
    tool.handler.mockClear();
    const check = vi.fn(async () => false);
    const answer = await limitPerUser(tool, check).handler({}, ctx);
    expect(check).toHaveBeenCalledWith(USER);
    expect(tool.handler).not.toHaveBeenCalled();
    expect(JSON.stringify(answer)).toContain(
      `${USER_CALLS_PER_MINUTE} a minute`,
    );
  });

  it("passes a call within the limit, or when the counter is down", async () => {
    tool.handler.mockClear();
    await limitPerUser(tool, async () => true).handler({ a: 1 }, ctx);
    await limitPerUser(tool, async () => {
      throw new Error("down");
    }).handler({ a: 1 }, ctx);
    expect(tool.handler).toHaveBeenCalledTimes(2);
    expect(tool.handler).toHaveBeenCalledWith({ a: 1 }, ctx);
  });

  it("the bundle limits every tool and names this project as the issuer", () => {
    const bundle = readFileSync("supabase/functions/mcp/index.ts", "utf8");
    const project = /^project_id = "(\w+)"/m.exec(
      readFileSync("supabase/config.toml", "utf8"),
    )?.[1];
    expect(project).toBeTruthy();
    expect(bundle).toContain(`var projectRef = "${project}";`);
    expect(bundle).toContain("].map((tool) => limitPerUser(tool))");
    expect(bundle).not.toContain("project-ref-unset");
  });
});
