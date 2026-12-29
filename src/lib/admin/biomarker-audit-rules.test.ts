import { describe, expect, it } from "vitest";
import {
  applyBlockReason,
  junkLabelSet,
  sameNames,
  type ApplyCheck,
} from "./biomarker-audit-rules";

const NOW = Date.parse("2026-12-29T04:00:00Z");
const daysAgo = (days: number) =>
  new Date(NOW - days * 86_400_000).toISOString();
const check = (extra: Partial<ApplyCheck> = {}): ApplyCheck => ({
  difference: {
    stored: ["Ferritin", "Magnesium"],
    provider: ["Ferritin", "Vitamin D"],
  },
  checkedAt: daysAgo(0.1),
  currentList: ["Ferritin", "Magnesium"],
  junkLabels: junkLabelSet(["Malti", "View all tests"]),
  now: NOW,
  ...extra,
});

describe("using the provider's biomarker list", () => {
  it("is allowed for a fresh, clean comparison", () => {
    expect(applyBlockReason(check())).toBeNull();
  });

  it("is refused when the list holds a known page label", () => {
    expect(
      applyBlockReason(
        check({
          difference: {
            stored: ["Ferritin"],
            provider: ["Ferritin", " malti "],
          },
          currentList: ["Ferritin"],
        }),
      ),
    ).toContain('"malti"');
  });

  it.each([null, []])(
    "is refused when the provider gives no list",
    (provider) => {
      expect(
        applyBlockReason(check({ difference: { stored: [], provider } })),
      ).toContain("number only");
    },
  );

  it("is refused when our list changed after the check", () => {
    expect(applyBlockReason(check({ currentList: ["Ferritin"] }))).toContain(
      "changed since this check",
    );
  });

  it("is refused for a check older than 14 days or without a date", () => {
    expect(applyBlockReason(check({ checkedAt: daysAgo(15) }))).toContain(
      "more than 14 days old",
    );
    expect(applyBlockReason(check({ checkedAt: null }))).toContain(
      "more than 14 days old",
    );
    expect(applyBlockReason(check({ checkedAt: daysAgo(13.9) }))).toBeNull();
  });

  it("ignores order, spacing and capitals when it compares lists", () => {
    expect(sameNames(["A  b", "C"], ["c", "a b"])).toBe(true);
    expect(sameNames(["A"], ["A", "A"])).toBe(false);
  });
});
