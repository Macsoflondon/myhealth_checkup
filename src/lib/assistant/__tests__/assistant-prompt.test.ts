import { describe, it, expect } from "vitest";
import { ASSISTANT_RATE_RULES } from "../assistant-rate";
import {
  ASSISTANT_INSTRUCTIONS,
  ASSISTANT_MODEL,
  sanitiseUserText,
} from "../assistant-prompt";

describe("site assistant guards", () => {
  it("asks the shared counter only for windows it accepts", () => {
    // public.rate_limit_hit refuses more than an hour, and a refused count
    // turns every visitor away.
    for (const { windowSeconds = 60 } of ASSISTANT_RATE_RULES)
      expect(windowSeconds).toBeLessThanOrEqual(3600);
  });

  it("caps input at 1,000 characters and strips control characters", () => {
    expect(sanitiseUserText("a\u0000b")).toBe("ab");
    expect(sanitiseUserText("x".repeat(1500))).toHaveLength(1000);
  });

  it("sends a question about a child to a GP and not to a search", () => {
    expect(ASSISTANT_INSTRUCTIONS).toMatch(/under 18, do not search/);
    expect(ASSISTANT_INSTRUCTIONS).not.toContain("age limit");
  });

  it("runs on Claude Sonnet and knows all nine providers", () => {
    expect(ASSISTANT_MODEL).toBe("claude-sonnet-5-6");
    for (const name of [
      "Medichecks",
      "Randox Health",
      "Goodbody Clinic",
      "Lola Health",
      "London Medical Laboratory",
      "London Health Company",
      "Clinilabs",
      "Medical Diagnosis",
      "EDGE",
    ])
      expect(ASSISTANT_INSTRUCTIONS).toContain(name);
    expect(ASSISTANT_INSTRUCTIONS).not.toMatch(/thriva|—/i);
  });
});
