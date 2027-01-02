import { useQuery } from "@tanstack/react-query";
import { fetchAccreditationRecord } from "@/api/supabase/accreditationRecord.api";

const MINUTE = 60_000;

/**
 * Every provider and scheme of the accreditation record. It changes with a
 * migration, not from the dashboard, so it is read again when the tab is
 * looked at and not on a timer.
 */
export const useAccreditationRecord = () =>
  useQuery({
    queryKey: ["control", "accreditation-record"],
    queryFn: fetchAccreditationRecord,
    staleTime: 5 * MINUTE,
    refetchOnWindowFocus: true,
  });
