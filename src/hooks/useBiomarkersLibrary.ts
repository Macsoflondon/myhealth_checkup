import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { allRows } from "../../supabase/functions/_shared/all-rows";

export interface BiomarkerDefinition {
  id: string;
  biomarker_name: string;
  biomarker_code: string;
  category: string;
  unit_of_measurement: string | null;
  synonyms: string[];
}

interface UseBiomarkersLibraryReturn {
  isLoading: boolean;
  /** True when the library could not be read. */
  isError: boolean;
  getBiomarkerInfo: (name: string) => BiomarkerDefinition | undefined;
  searchBiomarkers: (query: string) => BiomarkerDefinition[];
}

const BIOMARKERS_LIBRARY_QUERY_KEY = ["biomarkers-library"] as const;
const MAX_RESULTS = 20;

const EMPTY: BiomarkerDefinition[] = [];

interface LibraryRow {
  id: string | null;
  biomarker_name: string | null;
  biomarker_code: string | null;
  category: string | null;
  unit_of_measurement: string | null;
  synonyms: string[] | null;
}

/** The whole library: 1,709 names on 31/12/2026, more than one answer holds. */
export async function fetchBiomarkersLibrary(): Promise<BiomarkerDefinition[]> {
  const rows = await allRows<LibraryRow>((from, to) =>
    supabase
      .from("biomarkers_library")
      .select(
        "id, biomarker_name, biomarker_code, category, unit_of_measurement, synonyms",
      )
      .order("biomarker_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.flatMap((item): BiomarkerDefinition[] => {
    if (!item.id || !item.biomarker_name || !item.biomarker_code) return [];
    return [
      {
        id: item.id,
        biomarker_name: item.biomarker_name,
        biomarker_code: item.biomarker_code,
        category: item.category ?? "Uncategorised",
        unit_of_measurement: item.unit_of_measurement,
        synonyms: (item.synonyms ?? []).filter(
          (value) => typeof value === "string",
        ),
      },
    ];
  });
}

/** How well a biomarker answers a search: 0 is best, null is no match. */
function matchRank(b: BiomarkerDefinition, q: string): number | null {
  const name = b.biomarker_name.toLowerCase();
  const others = [b.biomarker_code, ...b.synonyms].map((v) => v.toLowerCase());
  if (name === q) return 0;
  if (others.includes(q)) return 1;
  if (name.startsWith(q)) return 2;
  if (name.includes(q)) return 3;
  if (others.some((v) => v.includes(q))) return 4;
  return b.category.toLowerCase().includes(q) ? 5 : null;
}

export function useBiomarkersLibrary(): UseBiomarkersLibraryReturn {
  const query = useQuery({
    queryKey: BIOMARKERS_LIBRARY_QUERY_KEY,
    queryFn: fetchBiomarkersLibrary,
    staleTime: 10 * 60 * 1000,
  });

  const biomarkers = query.data ?? EMPTY;

  // First entry wins, matching the previous Array.find order.
  const lookup = useMemo(() => {
    const map = new Map<string, BiomarkerDefinition>();
    for (const b of biomarkers) {
      const name = b.biomarker_name.toLowerCase();
      const code = b.biomarker_code.toLowerCase();
      if (!map.has(name)) map.set(name, b);
      if (!map.has(code)) map.set(code, b);
    }
    return map;
  }, [biomarkers]);

  const getBiomarkerInfo = useCallback(
    (name: string): BiomarkerDefinition | undefined =>
      lookup.get(name.toLowerCase().trim()),
    [lookup],
  );

  // The closest names come first, so a short list still holds the one meant.
  const searchBiomarkers = useCallback(
    (search: string): BiomarkerDefinition[] => {
      const q = search.toLowerCase().trim();
      if (!q) return biomarkers.slice(0, MAX_RESULTS);
      return biomarkers
        .flatMap((b) => {
          const rank = matchRank(b, q);
          return rank === null ? [] : [{ b, rank }];
        })
        .sort((x, y) => x.rank - y.rank)
        .slice(0, MAX_RESULTS)
        .map(({ b }) => b);
    },
    [biomarkers],
  );

  return {
    isLoading: query.isPending,
    isError: query.isError,
    getBiomarkerInfo,
    searchBiomarkers,
  };
}
