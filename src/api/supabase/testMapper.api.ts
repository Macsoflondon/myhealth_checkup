import { supabase } from "@/integrations/supabase/client";
import { edgeInvoke } from "@/lib/edgeInvoke";
import { toReadError } from "@/lib/admin/read-error";
import {
  readCounts,
  readMoved,
  readSuggestions,
  type MapperCounts,
  type MatchSuggestions,
  type MovedTest,
} from "@/lib/admin/test-mapper-result";

/** The function before 29/12/2026 refuses this, so it can never start a run. */
const NOT_THE_OLD_MAPPER = { batchSize: 0 };

/** Counted by the database (migration 20261231180300). */
export async function fetchMapperCounts(): Promise<MapperCounts> {
  const { data, error } = await supabase.rpc("admin_test_mapper_counts");
  if (error) throw toReadError(error);
  return readCounts(data);
}

/** One suggestion for each of the next tests that sit alone. Changes nothing. */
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

export interface TestMove {
  test_id: string;
  from_id: string;
  to_id: string;
}

/** Moves one test to the master test an admin approved. */
export const moveTest = async (move: TestMove): Promise<MovedTest> =>
  readMoved(
    await edgeInvoke("ai-test-mapper", {
      action: "save",
      confirm: true,
      ...move,
      ...NOT_THE_OLD_MAPPER,
    }),
  );
