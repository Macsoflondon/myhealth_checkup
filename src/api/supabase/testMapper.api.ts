import { supabase } from "@/integrations/supabase/client";
import { MAPPER_ANSWER_SHAPE } from "../../../supabase/functions/_shared/test-mapper-shape";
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

/**
 * The function before 29/12/2026 refuses `batchSize: 0`, so it can never start
 * a run. The shape number tells the function which answer this page reads: a
 * page published before the function changed is refused before Claude is asked.
 */
const NOT_THE_OLD_MAPPER = { batchSize: 0, shape: MAPPER_ANSWER_SHAPE };

/** Counted by the database (migration 20270102120534). */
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
