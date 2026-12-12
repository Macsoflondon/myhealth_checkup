import { describe, it, expect } from "vitest";
import { sanitiseUserText } from "../assistant-prompt";

describe("site assistant guards", () => {
  it("caps input at 1,000 characters and strips control characters", () => {
    expect(sanitiseUserText("a\u0000b")).toBe("ab");
    expect(sanitiseUserText("x".repeat(1500))).toHaveLength(1000);
  });
});
