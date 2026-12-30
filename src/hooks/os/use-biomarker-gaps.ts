import { useQuery } from "@tanstack/react-query";
import { fetchBiomarkerGaps } from "@/api/supabase/biomarkerAudit.api";

/** On its own, so the pages that read control figures do not load the audit. */
export const useBiomarkerGaps = () =>
  useQuery({
    queryKey: ["control", "biomarker-gaps"],
    queryFn: fetchBiomarkerGaps,
    staleTime: 60_000,
  });
