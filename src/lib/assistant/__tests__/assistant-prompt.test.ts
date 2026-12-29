import { describe, it, expect } from "vitest";
import {
  ASSISTANT_INSTRUCTIONS,
  ASSISTANT_MODEL,
  sanitiseUserText,
} from "../assistant-prompt";

describe("site assistant guards", () => {
  it("caps input at 1,000 characters and strips control characters", () => {
    expect(sanitiseUserText("a\u0000b")).toBe("ab");
    expect(sanitiseUserText("x".repeat(1500))).toHaveLength(1000);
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
