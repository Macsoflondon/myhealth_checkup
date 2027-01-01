import { readFileSync } from "node:fs";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn(), read: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: db.from },
}));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<object>()),
  useServerFn: () => db.read,
}));
vi.mock("@/lib/admin/control-data.functions", () => ({ adminAiLeftOut: {} }));

import { AiLeftOutCard } from "@/components/admin/ai-left-out-card";
import { AI_TOOLS } from "@/lib/admin/ai-left-out";
import { readAiLeftOut } from "@/lib/admin/control-data.server";
import { queryStub, type StubCall } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const NOW = Date.parse("2027-01-01T12:00:00Z");
const has = (calls: StubCall[], method: string) =>
  calls.find(([name]) => name === method)?.[1];

describe("how often words were left out", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is counted in the database from finished replies of 30 days", async () => {
    const stub = queryStub((_, calls) => ({
      count: has(calls, "or") || has(calls, "filter") ? 37 : 106,
      error: null,
    }));
    db.from.mockImplementation(stub.from);
    const tools = await readAiLeftOut(NOW);
    // All four tools log, the blood report since 01/01/2027.
    expect(tools.map((tool) => tool.figures?.leftOut)).toEqual([
      37, 37, 37, 37,
    ]);
    for (const { table, calls } of stub.queries) {
      expect(table).toBe("ai_operation_logs");
      expect(has(calls, "select")).toEqual([
        "id",
        { count: "exact", head: true },
      ]);
      expect(calls).toContainEqual(["eq", ["success", true]]);
      expect(has(calls, "gte")).toEqual([
        "created_at",
        "2026-12-02T12:00:00.000Z",
      ]);
    }
    expect(stub.queries.map(({ calls }) => has(calls, "or")?.[0])).toContain(
      "metadata->>left_out_advice.eq.true,metadata->>left_out_price.eq.true,metadata->>left_out_time.eq.true,metadata->>left_out_checker.eq.true,metadata->>left_out_other.eq.true,metadata->>left_out_tests.eq.true",
    );
    expect(
      stub.queries.map(({ calls }) => has(calls, "filter")),
    ).toContainEqual(["metadata->texts_replaced", "gt", 0]);
  });

  it("fails as a whole when one count fails or does not come", async () => {
    for (const answer of [
      { count: null, error: { message: "timeout" } },
      { count: null, error: null },
    ]) {
      db.from.mockImplementation(queryStub(() => answer).from);
      await expect(readAiLeftOut(NOW)).rejects.toThrow("could not be read");
    }
  });

  it("reads the notes each tool writes, and every tool that logs is counted", () => {
    const source: Record<string, string> = {
      "site-assistant": "src/lib/assistant/reply.server.ts",
      "ai-human-context": "supabase/functions/ai-human-context/index.ts",
      "hidden-gap-detector": "supabase/functions/hidden-gap-detector/index.ts",
      // Logs since pass 4 of the public functions (01/01/2027).
      "blood-test-analysis": "supabase/functions/blood-test-analysis/index.ts",
    };
    for (const { job, count, flags = [] } of AI_TOOLS) {
      if (job === null) continue;
      const text = readFileSync(source[job], "utf8");
      for (const note of count ? [count] : flags)
        expect(text, `${job} ${note}`).toContain(`${note}:`);
    }
    // No tool is left as "keeps no log" once its function writes one.
    expect(AI_TOOLS.filter(({ job }) => job === null)).toEqual([]);
    expect(Object.keys(source).sort()).toEqual(
      AI_TOOLS.map(({ job }) => job).sort(),
    );
  });

  it("tells no reply, nothing recorded and none left out apart", async () => {
    db.read.mockResolvedValue([
      { name: "A", figures: { replies: 106, recorded: 102, leftOut: 37 } },
      { name: "B", figures: { replies: 2, recorded: 2, leftOut: 0 } },
      { name: "C", figures: { replies: 0, recorded: 0, leftOut: 0 } },
      { name: "D", figures: { replies: 3, recorded: 0, leftOut: 0 } },
      { name: "E", figures: null },
    ]);
    renderControl(<AiLeftOutCard />);
    await screen.findByText("37 of 102, and 4 not recorded");
    expect(
      screen
        .getAllByRole("row")
        .slice(2)
        .map((row) => row.textContent),
    ).toEqual([
      "B20 of 2",
      "C0No reply yet",
      "D3Not recorded",
      "ENot recordedNot recorded",
    ]);
  });

  it("says that a read failed, with no figure", async () => {
    db.read.mockRejectedValue(new Error("Unauthorized"));
    renderControl(<AiLeftOutCard />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The AI reply counts could not be loaded. The database refused this read.",
    );
    expect(screen.queryByRole("table")).toBeNull();
  });
});
