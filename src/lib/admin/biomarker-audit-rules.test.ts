import { describe, expect, it } from "vitest";
import {
  auditApplyBlockReason,
  isOlderAuditRun,
  junkLabelSet,
} from "./biomarker-audit-rules";

const NOW = Date.parse("2026-12-14T04:00:00Z");
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const junk = junkLabelSet(["Malti", "View all tests"]);
const row = (extra = {}) => ({
  delta: "list-mismatch",
  notes: null,
  created_at: daysAgo(1),
  scraped_biomarkers: ["Ferritin", "Vitamin D"],
  ...extra,
});

describe("biomarker audit Apply rules", () => {
  it("allows a recent, clean run", () => {
    expect(auditApplyBlockReason(row(), junk, NOW)).toBeNull();
  });

  it("blocks a row whose scraped list holds a known junk label", () => {
    expect(
      auditApplyBlockReason(row({ scraped_biomarkers: ["Ferritin", " malti "] }), junk, NOW),
    ).toContain("known junk label");
  });

  it("blocks a run that errored", () => {
    expect(auditApplyBlockReason(row({ delta: "extraction-failed" }), junk, NOW)).toContain(
      "reported an error",
    );
    expect(auditApplyBlockReason(row({ notes: "Firecrawl 429" }), junk, NOW)).toContain(
      "reported an error",
    );
  });

  it("blocks a run older than 14 days and allows one at 14 days", () => {
    expect(auditApplyBlockReason(row({ created_at: daysAgo(15) }), junk, NOW)).toContain(
      "more than 14 days old",
    );
    expect(auditApplyBlockReason(row({ created_at: daysAgo(13.9) }), junk, NOW)).toBeNull();
  });

  it("treats runs older than 30 days as older runs", () => {
    expect(isOlderAuditRun(daysAgo(31), NOW)).toBe(true);
    expect(isOlderAuditRun(daysAgo(29), NOW)).toBe(false);
  });
});
