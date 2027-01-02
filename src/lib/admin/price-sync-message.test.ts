import { describe, expect, it } from "vitest";
import { describeCycle, runProblem } from "./price-sync-message";

const cycle = {
  status: "success",
  started_at: "2026-12-30T18:08:00Z",
  finished_at: "2026-12-30T18:10:00Z",
  tests_seen: 95,
  // Rows written. Every sync but Lola's counts rows that did not change.
  tests_updated: 95,
  tests_new: 0,
  tests_deactivated: 0,
  errors: 0,
  runs: 1,
};

describe("describeCycle", () => {
  it("says how many prices changed, never how many rows were written", () => {
    expect(describeCycle({ ...cycle, prices_changed: 1 })).toBe(
      "95 tests read, 1 price changed, 0 new tests",
    );
  });

  it("leaves price changes out until the database counts them", () => {
    expect(describeCycle({ ...cycle, tests_seen: 1 })).toBe(
      "1 test read, 0 new tests",
    );
  });
});

describe("runProblem", () => {
  const held = "9 of 9 prices: so no price was written and no test was added";
  it("names a run that held its prices back before a page it could not read", () => {
    expect(runProblem([{ message: "HTTP 503" }, { message: held }])).toBe(
      `2 problems. The main one: ${held}`,
    );
    expect(runProblem([{ message: held }])).toBe(held);
  });
  it("gives the first of the others, and copes with what old runs stored", () => {
    expect(runProblem(["a", { message: "b" }])).toBe("2 problems. First: a");
    expect(runProblem([{ url: "x" }])).toBe("no reason stored");
    expect(runProblem([])).toBeNull();
    expect(runProblem(null)).toBeNull();
  });
});
