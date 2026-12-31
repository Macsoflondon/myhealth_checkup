import { supabase } from "@/integrations/supabase/client";
import {
  ACCREDITATION_COLUMNS,
  toShownAccreditations,
  type AccreditationRow,
  type ProviderAccreditation,
} from "@/lib/provider-accreditation";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

/**
 * The accreditation record as a visitor may read it: the shown rows of
 * public.provider_accreditations. The database returns no other row to a
 * visitor, and toShownAccreditations() applies the same rule again.
 */
export function fetchProviderAccreditations(): Promise<
  ProviderAccreditation[]
> {
  return publicCatalogueRead(
    "provider-accreditations",
    async () => {
      const { data, error } = await supabase
        .from("provider_accreditations")
        .select(ACCREDITATION_COLUMNS)
        .eq("is_shown", true)
        .order("provider_id", { ascending: true })
        .order("scheme", { ascending: true });
      if (error) throw error;
      return toShownAccreditations(
        (data ?? []) as unknown as AccreditationRow[],
      );
    },
    { shared: true },
  );
}
