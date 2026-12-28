import { describe, expect, it } from "vitest";
import { describePopularRefresh } from "./popular-refresh";

describe("describePopularRefresh", () => {
  it("names the labelled tests for each provider", () => {
    expect(
      describePopularRefresh({
        success: true,
        providers: [
          { provider: "lola-health", matched: 1, tests: ["Peak Insights 70"] },
          { provider: "medichecks", matched: 0, tests: [] },
        ],
      }),
    ).toBe("lola-health: Peak Insights 70 • medichecks: 0 labelled");
  });

  it("does not claim success for an empty answer", () => {
    expect(describePopularRefresh(null)).toBe("No provider was refreshed.");
    expect(describePopularRefresh({ providers: [] })).toBe(
      "No provider was refreshed.",
    );
  });
});
