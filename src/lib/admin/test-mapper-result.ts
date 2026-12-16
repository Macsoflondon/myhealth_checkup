import { z } from "zod";

/** Shown while the mapper's OpenAI key is missing. Matches the edge function. */
export const OPENAI_KEY_MISSING_MESSAGE =
  "AI mapping needs an OpenAI key. Add OPENAI_API_KEY in Supabase, Edge Functions, Secrets.";
export const OPENAI_KEY_MISSING_CODE = "openai_key_missing";

const suggestionSchema = z.object({
  master_test_name: z.string().catch(""),
  confidence_score: z.number().catch(0),
  reasoning: z.string().optional().catch(undefined),
});

const resultSchema = z.object({
  total_processed: z.number(),
  high_confidence_mapped: z.number(),
  medium_confidence_review: z.number(),
  low_confidence_skipped: z.number(),
  mappings_created: z
    .array(
      z.object({
        provider: z.string().catch(""),
        test: z.string().catch(""),
        master: z.string().catch(""),
        confidence: z.number().catch(0),
      }),
    )
    .catch([]),
  review_needed: z
    .array(
      z.object({
        provider: z.string().catch(""),
        test: z.string().catch(""),
        suggestions: z.array(suggestionSchema).catch([]),
      }),
    )
    .catch([]),
});

export type MappingResult = z.infer<typeof resultSchema>;

/** A mapper reply the page can render, or null when it is not a result. */
export function parseMappingResult(data: unknown): MappingResult | null {
  const parsed = resultSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export interface MapperFailure {
  message: string;
  keyMissing: boolean;
}

/**
 * What to show for a failed mapper call, from its HTTP status and JSON body.
 * Never throws: an unreadable reply still gives a message.
 */
export function describeMapperFailure(
  status: number | null,
  body: unknown,
): MapperFailure {
  const record =
    body !== null && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};
  const text = typeof record["error"] === "string" ? record["error"].trim() : "";
  if (
    record["code"] === OPENAI_KEY_MISSING_CODE ||
    /OPENAI_API_KEY/.test(text)
  )
    return { message: OPENAI_KEY_MISSING_MESSAGE, keyMissing: true };
  if (text) return { message: text.slice(0, 300), keyMissing: false };
  return {
    message: status
      ? `The mapper answered ${status} with no details. Nothing was changed by this page.`
      : "The mapper could not be reached. Check your connection and try again.",
    keyMissing: false,
  };
}

/** Share of processed tests mapped automatically, 0 when nothing was processed. */
export function completionRate(result: MappingResult | null): number {
  if (!result || result.total_processed <= 0) return 0;
  return Math.round(
    (result.high_confidence_mapped / result.total_processed) * 100,
  );
}
