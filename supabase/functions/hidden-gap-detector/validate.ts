// Input rules for hidden-gap-detector: each field must match a fixed list or a
// bounded whole number, and the one free-text field is stripped and cut.
//
// Imports only a shared constant, so it can be unit-tested without the
// function runtime.
import { ADULT_AGE } from "../_shared/health-text.ts";

export const GENDERS = ["male", "female", "other"] as const;
export const LIFESTYLES = [
  "sedentary",
  "lightly-active",
  "moderate",
  "active",
  "very-active",
] as const;
export const AGE_MIN = ADULT_AGE;
export const AGE_MAX = 100;
export const CONDITIONS_MAX = 200;

export type Gender = (typeof GENDERS)[number];
export type Lifestyle = (typeof LIFESTYLES)[number];

export interface GapProfile {
  age: number;
  gender: Gender;
  lifestyle: Lifestyle | null;
  /** Whole years since the last full health check, or null when unknown or never. */
  checkupYears: number | null;
  neverChecked: boolean;
  conditions: string;
}

export type GapValidation =
  { ok: true; profile: GapProfile } | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const cleanWords = (value: string): string =>
  value
    // eslint-disable-next-line no-control-regex -- strip control characters
    .replace(/[<>{}`"\x00-\x1F\x7F]/g, " ")
    .trim()
    .slice(0, CONDITIONS_MAX);

/** The words of a request with an age from 0 to 17, or null for any other. */
export function underAgeRequest(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const { age, existingConditions: words } = body;
  return typeof age === "number" &&
    Number.isInteger(age) &&
    age >= 0 &&
    age < AGE_MIN
    ? typeof words === "string"
      ? cleanWords(words)
      : ""
    : null;
}

export function validateGapRequest(body: unknown): GapValidation {
  if (!isRecord(body)) return { ok: false, error: "Invalid request" };

  const age = body["age"];
  if (
    typeof age !== "number" ||
    !Number.isInteger(age) ||
    age < AGE_MIN ||
    age > AGE_MAX
  )
    return {
      ok: false,
      error: `A valid age (${AGE_MIN} to ${AGE_MAX}) is required`,
    };

  const gender = body["gender"];
  if (
    typeof gender !== "string" ||
    !(GENDERS as readonly string[]).includes(gender)
  )
    return { ok: false, error: "A valid gender is required" };

  const rawLifestyle = body["lifestyle"];
  let lifestyle: Lifestyle | null = null;
  if (
    rawLifestyle !== null &&
    rawLifestyle !== undefined &&
    rawLifestyle !== ""
  ) {
    if (
      typeof rawLifestyle !== "string" ||
      !(LIFESTYLES as readonly string[]).includes(rawLifestyle)
    )
      return { ok: false, error: "A valid lifestyle is required" };
    lifestyle = rawLifestyle as Lifestyle;
  }

  const rawCheckup = body["lastCheckupYears"];
  let checkupYears: number | null = null;
  let neverChecked = false;
  if (rawCheckup === "never") neverChecked = true;
  else if (
    rawCheckup !== null &&
    rawCheckup !== undefined &&
    rawCheckup !== ""
  ) {
    const years =
      typeof rawCheckup === "number"
        ? rawCheckup
        : typeof rawCheckup === "string" && /^\d{1,3}$/.test(rawCheckup)
          ? Number(rawCheckup)
          : NaN;
    if (!Number.isInteger(years) || years < 0 || years > 100)
      return { ok: false, error: "A valid last check-up value is required" };
    checkupYears = years;
  }

  const rawConditions = body["existingConditions"];
  if (
    rawConditions !== null &&
    rawConditions !== undefined &&
    typeof rawConditions !== "string"
  )
    return { ok: false, error: "Existing conditions must be text" };
  const conditions = cleanWords(rawConditions ?? "");

  return {
    ok: true,
    profile: {
      age,
      gender: gender as Gender,
      lifestyle,
      checkupYears,
      neverChecked,
      conditions,
    },
  };
}
