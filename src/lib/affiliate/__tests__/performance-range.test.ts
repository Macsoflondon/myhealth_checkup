import { describe, expect, it } from "vitest";
import {
  defaultPerformanceRange,
  rangeProblem,
} from "@/lib/affiliate/performance-range";

describe("affiliate imports dates", () => {
  it("ends on today's UK date, not the UTC one", () => {
    // 00:30 on 2 July in London is still 1 July in UTC.
    expect(defaultPerformanceRange(new Date("2026-07-01T23:30:00Z"))).toEqual({
      from: "2026-06-03",
      to: "2026-07-02",
    });
    expect(defaultPerformanceRange(new Date("2026-12-30T23:30:00Z")).to).toBe(
      "2026-12-30",
    );
  });

  it("says what is wrong with a range instead of showing no data", () => {
    expect(rangeProblem("2026-07-02", "2026-07-02")).toBeNull();
    expect(rangeProblem("2026-07-03", "2026-07-02")).toBe(
      "Choose a From date on or before the To date.",
    );
    expect(rangeProblem("", "2026-07-02")).toMatch(/From date and a To date/);
    expect(rangeProblem("2025-05-29", "2026-07-02")).toBeNull();
    expect(rangeProblem("2025-05-28", "2026-07-02")).toMatch(/400 days/);
  });
});
