import { z } from "zod";

// What the test mapper's page gets back from ai-test-mapper.

const suggestionSchema = z.object({
  test: z.object({
    id: z.string(),
    name: z.string(),
    provider_id: z.string(),
  }),
  master: z
    .object({ id: z.string(), name: z.string(), category: z.string() })
    .nullable(),
  verdict: z.enum(["same", "close", "none"]),
  reason: z.string(),
  by: z.enum(["rule", "ai"]),
});

const suggestionsSchema = z.object({
  suggestions: z.array(suggestionSchema),
  unmapped: z.number(),
  next: z.string().nullable(),
});

const savedSchema = z.object({
  saved: z.number(),
  refused: z.array(z.object({ test: z.string(), reason: z.string() })),
});

export type MatchSuggestion = z.infer<typeof suggestionSchema>;
export type MatchSuggestions = z.infer<typeof suggestionsSchema>;
export type SavedMappings = z.infer<typeof savedSchema>;

const STILL_UPDATING =
  "The test mapper is still being updated. Try again in a few minutes.";

function read<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error(STILL_UPDATING);
  return parsed.data;
}

export const readSuggestions = (data: unknown): MatchSuggestions =>
  read(suggestionsSchema, data);
export const readSaved = (data: unknown): SavedMappings =>
  read(savedSchema, data);

export const VERDICT_LABELS: Record<MatchSuggestion["verdict"], string> = {
  same: "Same test",
  close: "Check this one",
  none: "No match",
};

/** The suggestions that start ticked: the ones that need the least checking. */
export const startTicked = (suggestions: readonly MatchSuggestion[]) =>
  new Set(
    suggestions
      .filter(({ verdict, master }) => verdict === "same" && master)
      .map(({ test }) => test.id),
  );

export const countOf = (count: number, thing: string): string =>
  `${count.toLocaleString("en-GB")} ${thing}${count === 1 ? "" : "s"}`;
