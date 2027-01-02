import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

/**
 * scripts/audit-provider-taxonomy.mjs, run against a stand-in for the
 * database. Until 30/12/2026 it only asked whether a category was filled in,
 * so a test in a category with no page passed as "on a category page".
 */
let server: Server | undefined;
afterEach(() => server?.close());

interface Listed {
  canonical_category: string | null;
}

async function audit(
  tests: Listed[],
  pages: { slug: string; page_path: string }[],
): Promise<{ code: number | null; output: string }> {
  server = createServer((request, response) => {
    const url = request.url ?? "";
    const rows = url.includes("/category_pages")
      ? pages
      : tests.map((test, index) => ({
          id: `id-${index}`,
          provider_id: "lola-health",
          test_name: `Test ${index}`,
          ...test,
        }));
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(rows));
  });
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return new Promise((done) => {
    const child = spawn("node", ["scripts/audit-provider-taxonomy.mjs"], {
      env: {
        PATH: process.env["PATH"],
        SUPABASE_URL: `http://127.0.0.1:${port}`,
        SUPABASE_ANON_KEY: "test",
      },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += String(chunk)));
    child.stderr.on("data", (chunk) => (output += String(chunk)));
    child.on("close", (code) => done({ code, output }));
  });
}

const PAGES = [
  { slug: "sexual-health", page_path: "/compare?category=sexual-health" },
  { slug: "thyroid", page_path: "/tests/thyroid" },
  { slug: "heart", page_path: "/tests/heart" },
];
const listed = (...categories: (string | null)[]): Listed[] =>
  categories.map((canonical_category) => ({ canonical_category }));

describe("provider taxonomy audit", () => {
  it("passes when each category's page exists", async () => {
    const result = await audit(
      listed("sexual-health", "thyroid", "heart"),
      PAGES,
    );
    expect(result.output).toContain("whose page exists");
    expect(result.code).toBe(0);
  });

  it("fails for a category with no page of its own", async () => {
    const result = await audit(listed("thyroid", "unlisted"), PAGES);
    expect(result.output).toMatch(/unlisted.*no row in category_pages/);
    expect(result.code).toBe(1);
  });

  it("fails for a page address that no route answers", async () => {
    const result = await audit(listed("liver"), [
      { slug: "liver", page_path: "/tests/liver" },
    ]);
    expect(result.output).toContain("/tests/liver has no route");
    expect(result.code).toBe(1);
  });

  it("still fails for a test with no category, and for an empty catalogue", async () => {
    expect((await audit(listed(null, "thyroid"), PAGES)).code).toBe(1);
    server?.close();
    expect((await audit([], PAGES)).code).toBe(1);
  });
});
