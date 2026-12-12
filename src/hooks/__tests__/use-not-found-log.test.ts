import { describe, expect, it } from "vitest";
import { nextNotFoundLog } from "@/hooks/use-not-found-log";

describe("nextNotFoundLog", () => {
  it("logs the path that failed", () => {
    expect(nextNotFoundLog("/missing", null)).toBe("/missing");
  });

  it("does not log the same path twice", () => {
    expect(nextNotFoundLog("/missing", "/missing")).toBeNull();
  });

  it("does not log before a navigation has resolved", () => {
    expect(nextNotFoundLog(undefined, null)).toBeNull();
  });

  it("logs a second missing path reached from the first", () => {
    expect(nextNotFoundLog("/also-missing", "/missing")).toBe("/also-missing");
  });
});
