import { describe, expect, it } from "vitest";
import {
  actionErrorText,
  errorText,
  NOT_AVAILABLE_YET,
  toReadError,
  toWriteError,
} from "./read-error";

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

describe("a refusal names what was refused", () => {
  const refused = { message: "permission denied", code: "42501" };
  it("a read", () => {
    expect(toReadError(refused).message).toBe(
      "The database refused this read. Sign in again with your two-step code.",
    );
  });
  it("a change", () => {
    expect(toWriteError(refused).message).toBe(
      "The database refused this change. Sign in again with your two-step code.",
    );
    // Row security answers a refused change with no row, not with a refusal.
    expect(
      toWriteError({ message: "Cannot coerce", code: "PGRST116" }).message,
    ).toMatch(/^Nothing changed\./);
    expect(
      toWriteError({ message: "duplicate key value", code: "23505" }).message,
    ).toBe("This is saved already, so nothing changed.");
    // A sentence the database function wrote for the admin is kept.
    expect(
      toWriteError({ message: "This alert no longer exists", code: "22023" })
        .message,
    ).toBe("This alert no longer exists");
    expect(toWriteError({ message: "x", code: "PGRST202" }).message).toBe(
      NOT_AVAILABLE_YET,
    );
  });
  it("a call to one of our server functions", () => {
    expect(actionErrorText(new Error("Unauthorized"))).toBe(
      "The server refused it. Sign in again with your two-step code.",
    );
    expect(actionErrorText(new TypeError("Failed to fetch"))).toBe(
      "The server could not be reached. Check your connection and try again.",
    );
    expect(actionErrorText(new Error("promote [500]: Busy."))).toBe("Busy.");
    expect(actionErrorText(null)).toBe("No reason was given.");
  });
});

describe("what a failed call to a server function reads as", () => {
  it.each([
    ["scrape-and-verify [503]: The check is busy.", "The check is busy."],
    [
      "indexnow-submit: No answer came within 150 seconds.",
      "No answer came within 150 seconds.",
    ],
    [
      "os-plugins: Network error reaching os-plugins: Failed to send a request to the Edge Function",
      "The server could not be reached. Check your connection and try again.",
    ],
    [
      "os-plugins [502]: <html><body>Bad gateway</body></html>",
      "The server answered with an error page. Try again in a few minutes.",
    ],
    ["Medichecks: no answer", "Medichecks: no answer"],
  ])("%s", (message, shown) => {
    expect(errorText(new Error(message))).toBe(shown);
  });
});
