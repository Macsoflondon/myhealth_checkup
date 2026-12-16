import { describe, expect, it } from "vitest";
import {
  completionRate,
  describeMapperFailure,
  OPENAI_KEY_MISSING_MESSAGE,
  parseMappingResult,
} from "./test-mapper-result";

describe("test mapper replies", () => {
  it("names a missing OpenAI key from the code or the message", () => {
    expect(describeMapperFailure(503, { error: "x", code: "openai_key_missing" })).toEqual({
      message: OPENAI_KEY_MISSING_MESSAGE,
      keyMissing: true,
    });
    expect(describeMapperFailure(500, { error: "OPENAI_API_KEY not configured" }).keyMissing).toBe(true);
    expect(OPENAI_KEY_MISSING_MESSAGE).toBe(
      "AI mapping needs an OpenAI key. Add OPENAI_API_KEY in Supabase, Edge Functions, Secrets.",
    );
  });

  it("shows the function's own message for any other error", () => {
    expect(describeMapperFailure(403, { error: "Forbidden: Admin access required" })).toEqual({
      message: "Forbidden: Admin access required",
      keyMissing: false,
    });
  });

  it("still gives a message for an empty, odd or missing reply", () => {
    for (const body of [null, undefined, "text", 42, [], { error: 7 }, { error: "  " }]) {
      const failure = describeMapperFailure(500, body);
      expect(failure.keyMissing).toBe(false);
      expect(failure.message).toContain("500");
    }
    expect(describeMapperFailure(null, null).message).toContain("could not be reached");
  });

  it("accepts a real result and refuses anything else", () => {
    const result = parseMappingResult({
      total_processed: 4,
      high_confidence_mapped: 1,
      medium_confidence_review: 1,
      low_confidence_skipped: 2,
      mappings_created: [{ provider: "randox", test: "A", master: "B", confidence: 90 }],
      review_needed: [{ provider: "randox", test: "C", suggestions: [{ master_test_name: "D", confidence_score: 70 }] }],
    });
    expect(result?.mappings_created).toHaveLength(1);
    expect(completionRate(result)).toBe(25);
    for (const bad of [null, undefined, {}, { error: "Internal error" }, "ok", []])
      expect(parseMappingResult(bad)).toBeNull();
  });

  it("renders a result whose lists are missing or malformed", () => {
    const result = parseMappingResult({
      total_processed: 0,
      high_confidence_mapped: 0,
      medium_confidence_review: 0,
      low_confidence_skipped: 0,
      review_needed: [{ provider: "x", test: "y", suggestions: null }],
    });
    expect(result?.mappings_created).toEqual([]);
    expect(result?.review_needed[0]?.suggestions).toEqual([]);
    // Nothing processed is 0 per cent, never NaN.
    expect(completionRate(result)).toBe(0);
    expect(completionRate(null)).toBe(0);
  });
});
