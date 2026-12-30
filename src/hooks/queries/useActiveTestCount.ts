/**
 * The number of tests the catalogue lists now. Public pages print it, so it
 * is read from the database every time and never typed in: a figure that
 * could not be read is shown as no figure.
 */

import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const activeTestCountQuery = queryOptions({
  queryKey: ["catalogue", "active-test-count"] as const,
  queryFn: async (): Promise<number> => {
    const { count, error } = await supabase
      .from("provider_tests")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true);

    if (error) throw error;
    if (!count || count <= 0) throw new Error("The catalogue gave no count");
    return count;
  },
  staleTime: 60 * 60 * 1000,
});

/** The live count, or null while it is loading or when the read failed. */
export function useActiveTestCount(): number | null {
  const { data } = useQuery(activeTestCountQuery);
  return data ?? null;
}
