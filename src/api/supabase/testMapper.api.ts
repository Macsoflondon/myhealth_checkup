import { edgeInvoke } from "@/lib/edgeInvoke";
import {
  readSaved,
  readSuggestions,
  type MatchSuggestions,
  type SavedMappings,
} from "@/lib/admin/test-mapper-result";

/** The function before 29/12/2026 refuses this, so it can never start a run. */
const NOT_THE_OLD_MAPPER = { batchSize: 0 };

/** One suggestion for each of the next unmapped tests. Changes nothing. */
export const suggestMatches = async (input: {
  limit: number;
  after: string | null;
}): Promise<MatchSuggestions> =>
  readSuggestions(
    await edgeInvoke("ai-test-mapper", {
      action: "suggest",
      ...input,
      ...NOT_THE_OLD_MAPPER,
    }),
  );

/** Writes the mappings an admin ticked and confirmed, and only those. */
export const saveMatches = async (
  mappings: { test_id: string; master_id: string }[],
): Promise<SavedMappings> =>
  readSaved(
    await edgeInvoke("ai-test-mapper", {
      action: "save",
      confirm: true,
      mappings,
      ...NOT_THE_OLD_MAPPER,
    }),
  );
