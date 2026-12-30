import { z } from "zod";

// What the test mapper's page gets back from ai-test-mapper and the database.

const comparedSchema = z.object({
  provider_id: z.string(),
  name: z.string(),
  price: z.coerce.number().nullable(),
  url: z.string().nullable(),
  biomarkers: z.array(z.string()),
  biomarker_count: z.number().nullable(),
});

const suggestionSchema = z.object({
  test: comparedSchema.extend({ id: z.string(), master_id: z.string() }),
  master: z
    .object({
      id: z.string(),
      name: z.string(),
      category: z.string(),
      tests: z.array(comparedSchema).min(1),
    })
    .nullable(),
  verdict: z.enum(["same", "close", "none"]),
  reason: z.string(),
  by: z.enum(["rule", "ai"]),
});

const suggestionsSchema = z.object({
  suggestions: z.array(suggestionSchema),
  next: z.string().nullable(),
});

const movedSchema = z.object({
  test_id: z.string(),
  test_name: z.string(),
  from_master_id: z.string(),
  to_master_id: z.string(),
  master_name: z.string(),
});

const countsSchema = z.object({
  listed: z.number(),
  alone: z.number(),
  grouped: z.number(),
  unlinked: z.number(),
});

export type ComparedTest = z.infer<typeof comparedSchema>;
export type MatchSuggestion = z.infer<typeof suggestionSchema>;
export type MatchSuggestions = z.infer<typeof suggestionsSchema>;
export type MovedTest = z.infer<typeof movedSchema>;
export type MapperCounts = z.infer<typeof countsSchema>;

const STILL_UPDATING =
  "The test mapper is still being updated. Try again in a few minutes.";

function read<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error(STILL_UPDATING);
  return parsed.data;
}

export const readSuggestions = (data: unknown): MatchSuggestions =>
  read(suggestionsSchema, data);
export const readMoved = (data: unknown): MovedTest => read(movedSchema, data);
export const readCounts = (data: unknown): MapperCounts =>
  read(countsSchema, data);

export const VERDICT_LABELS: Record<MatchSuggestion["verdict"], string> = {
  same: "Looks the same",
  close: "Check this one",
  none: "No match",
};
