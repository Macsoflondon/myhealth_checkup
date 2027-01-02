import { expect, it } from "vitest";
import {
  MIN_PASSWORD_LENGTH,
  validatePassword,
} from "@/lib/passwordValidation";
import {
  SIGN_IN_UNREACHABLE,
  signInErrorMessage,
  TOO_MANY_ATTEMPTS,
} from "@/lib/sign-in-error";

it("calls only a refused password a wrong password", () => {
  const wrong = "Invalid email or password.";
  expect(signInErrorMessage({ code: "invalid_credentials", status: 400 })).toBe(
    wrong,
  );
  expect(signInErrorMessage({ message: "Invalid login credentials" })).toBe(
    wrong,
  );
  for (const limited of [
    { status: 429, message: "Request rate limit reached" },
    { code: "over_request_rate_limit" },
    { code: "over_email_send_rate_limit", status: 429 },
  ])
    expect(signInErrorMessage(limited)).toBe(TOO_MANY_ATTEMPTS);
  for (const outage of [
    { name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 },
    { message: "NetworkError when attempting to fetch resource." },
    { status: 503, message: "{}" },
  ])
    expect(signInErrorMessage(outage)).toBe(SIGN_IN_UNREACHABLE);
  expect(signInErrorMessage({ message: "User is banned" })).toBe(
    "User is banned",
  );
  expect(signInErrorMessage({})).toBe("The sign-in did not work. Try again.");
});

it("holds the stated minimum password length to the rule", () => {
  const strong = (length: number) => "Aa1!".repeat(10).slice(0, length);
  expect(validatePassword(strong(MIN_PASSWORD_LENGTH)).isValid).toBe(true);
  expect(validatePassword(strong(MIN_PASSWORD_LENGTH - 1)).isValid).toBe(false);
});
