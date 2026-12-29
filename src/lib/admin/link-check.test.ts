import { describe, expect, it } from "vitest";
import { describeLinkCheck, type LinkCheckRow } from "./link-check";

const NOW = Date.parse("2026-12-29T13:00:00Z");
const row = (over: Partial<LinkCheckRow> = {}): LinkCheckRow => ({
  id: "r1",
  started_at: "2026-12-29T12:58:00Z",
  completed_at: null,
  status: "running",
  details: { scope: "all" },
  ...over,
});
const provider = (total: number, ok: number, broken = 0) => ({
  total,
  ok,
  broken,
  inconclusive: total - ok - broken,
});

describe("describeLinkCheck", () => {
  it("shows a long run as running, never as failed or finished", () => {
    expect(describeLinkCheck(row(), NOW)).toMatchObject({
      state: "running",
      label: "Running",
    });
  });

  it("shows a run that never finished as cut off", () => {
    expect(
      describeLinkCheck(row({ started_at: "2026-12-29T12:50:00Z" }), NOW),
    ).toMatchObject({ state: "stopped", tone: "error" });
  });

  it("names the providers it could not check, for runs that saved no sentence", () => {
    const result = describeLinkCheck(
      row({
        status: "partial",
        details: {
          total: 739,
          ok: 644,
          broken: 0,
          summary: {
            randox: provider(44, 44),
            "lola-health": provider(95, 0),
          },
        },
      }),
      NOW,
    );
    expect(result).toMatchObject({ state: "partial", unchecked: 95 });
    expect(result.summary).toBe(
      "644 of 739 links work, 0 are broken and 95 could not be checked. Not checked: Lola Health (95 of 95).",
    );
  });

  it("uses the run's own sentence when it has one", () => {
    expect(
      describeLinkCheck(
        row({
          status: "partial",
          details: {
            total: 10,
            ok: 7,
            broken: 0,
            problem: "3 of 10 links to Lola Health could not be checked.",
          },
        }),
        NOW,
      ).summary,
    ).toMatch(/3 of 10 links to Lola Health could not be checked\.$/);
  });

  it("does not call a run finished when it saved no figures", () => {
    expect(
      describeLinkCheck(row({ status: "completed", details: null }), NOW),
    ).toMatchObject({ state: "failed", summary: "The run saved no figures." });
    expect(
      describeLinkCheck(row({ status: "failed", details: {} }), NOW).state,
    ).toBe("failed");
  });

  it("is good only when every link works", () => {
    const done = (broken: number) =>
      describeLinkCheck(
        row({
          status: "completed",
          details: { total: 10, ok: 10 - broken, broken },
        }),
        NOW,
      ).tone;
    expect(done(0)).toBe("ok");
    expect(done(1)).toBe("warn");
  });
});
