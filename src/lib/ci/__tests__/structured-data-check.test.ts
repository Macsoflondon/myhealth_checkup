// @vitest-environment node
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";

/**
 * scripts/validate-structured-data.mjs against a stand-in for the database.
 * Until 31/12/2026 it checked one made-up test and said that it passed: it
 * never read .env, and a read that failed counted as no fault.
 */
async function check(status: number, rows: unknown) {
  const keys: unknown[] = [];
  const server = createServer((request, response) => {
    keys.push(request.headers["apikey"]);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(rows));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    VITE_SUPABASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  };
  // The key must come from .env, as it does for a developer.
  delete env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  try {
    const run = spawn(
      "node",
      ["--import", "tsx", "scripts/validate-structured-data.mjs"],
      { env },
    );
    let said = "";
    run.stdout.on("data", (part) => (said += part));
    run.stderr.on("data", (part) => (said += part));
    const code = await new Promise((done) => run.on("close", done));
    return { code, said, keys };
  } finally {
    server.close();
  }
}

const row = {
  id: "00000000-0000-4000-8000-000000000001",
  provider_id: "randox",
  provider_name: "Randox",
  test_name: "Iron test",
  price: 30,
  biomarker_count: 1,
};

describe("the structured data check", () => {
  it("reads the listed tests with the key in .env, and passes good ones", async () => {
    const { code, said, keys } = await check(200, [row]);
    expect(said).toContain("Validated 2 test pages and 2 provider pages");
    expect(code).toBe(0);
    expect(keys).toHaveLength(1);
    expect(readFileSync(".env", "utf8")).toContain(`"${String(keys[0])}"`);
  });

  it.each([
    ["a read that fails", 500, { message: "no" }, "could not be read (500)"],
    ["an empty list", 200, [], "listed no test"],
  ])("fails on %s", async (_, status, rows, words) => {
    const { code, said } = await check(status, rows);
    expect(said).toContain(words);
    expect(code).toBe(1);
  });
}, 60_000);
