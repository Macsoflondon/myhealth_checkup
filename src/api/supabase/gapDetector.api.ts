import { supabase } from "@/integrations/supabase/client";
import { DATABASE_REGION } from "@/lib/function-region";
import type { GapResponse } from "../../../supabase/functions/hidden-gap-detector/analysis";

export type GapDetectorResult = GapResponse;

export interface GapDetectorInput {
  age: number;
  gender: string;
  lifestyle: string | null;
  lastCheckupYears: string | null;
  existingConditions: string | null;
}

const COULD_NOT_RUN = "The tool could not run just now. Please try again.";

/** The function's own words for a refused request, such as a limit. */
async function refusalMessage(error: unknown): Promise<string> {
  const context =
    error !== null && typeof error === "object" && "context" in error
      ? error.context
      : null;
  if (!(context instanceof Response)) return COULD_NOT_RUN;
  const body: unknown = await context
    .clone()
    .json()
    .catch(() => null);
  const message =
    body !== null && typeof body === "object" && "error" in body
      ? body.error
      : null;
  return typeof message === "string" && message ? message : COULD_NOT_RUN;
}

const isResult = (value: unknown): value is GapDetectorResult =>
  value !== null &&
  typeof value === "object" &&
  "first" in value &&
  Array.isArray(value.first) &&
  "others" in value &&
  Array.isArray(value.others);

/** Runs the hidden gap detector. Throws an Error with a message to show. */
export async function detectGaps(
  input: GapDetectorInput,
): Promise<GapDetectorResult> {
  const { data, error } = await supabase.functions.invoke<unknown>(
    "hidden-gap-detector",
    { body: input, region: DATABASE_REGION },
  );
  if (error) throw new Error(await refusalMessage(error));
  if (!isResult(data)) throw new Error(COULD_NOT_RUN);
  return data;
}
