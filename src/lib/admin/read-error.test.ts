import { describe, expect, it } from "vitest";
import { errorText, NOT_AVAILABLE_YET, toReadError } from "./read-error";

describe("toReadError", () => {
  it.each(["PGRST202", "PGRST205", "42883", "42P01", "42703"])(
    "says a missing function or table is still being applied (%s)",
    (code) => {
      expect(
        toReadError({ message: "Could not find the function", code }).message,
      ).toBe(NOT_AVAILABLE_YET);
    },
  );

  it("names an expired sign-in, a refusal and a lost connection", () => {
    expect(
      toReadError({ message: "JWT expired", code: "PGRST301" }).message,
    ).toMatch(/sign-in has expired/);
    expect(
      toReadError({ message: "Two-step sign-in required", code: "42501" })
        .message,
    ).toMatch(/two-step code/);
    expect(
      toReadError({ message: "TypeError: Failed to fetch", code: "" }).message,
    ).toMatch(/could not be reached/);
  });

  it("keeps any other reason, and never shows an empty one", () => {
    expect(
      toReadError({ message: "canceling statement", code: "57014" }).message,
    ).toBe("canceling statement");
    expect(toReadError({ message: "  " }).message).toBe(
      "The database gave no reason.",
    );
    expect(errorText(null)).toBe("No reason was given.");
  });

  it("shows what a function said without the function's name", () => {
    expect(errorText(new Error("ai-test-mapper [400]: Choose one."))).toBe(
      "Choose one.",
    );
    expect(errorText(new Error("Price sync: no [400] here"))).toBe(
      "Price sync: no [400] here",
    );
    expect(toReadError({ message: "Unauthorized" }).message).toMatch(
      /two-step code/,
    );
  });
});
