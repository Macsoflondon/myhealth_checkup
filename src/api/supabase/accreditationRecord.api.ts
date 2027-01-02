/**
 * The accreditation record as Crux Control reads it (migration
 * 20270102120500): one row for every provider and scheme, with what backs it.
 * The function checks the admin role and the two-step sign-in itself. The
 * record changes only through a migration, so there is nothing to write here.
 */
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";

/**
 * One provider and scheme. The generated type marks every field as never
 * empty, as it does for any function that returns a table. These are the
 * fields that can be.
 */
export interface AccreditationRecordRow {
  provider_id: string;
  provider_name: string;
  /** "ukas", "iso15189" or "cqc". */
  scheme: string;
  /**
   * "verified", "owner_confirmed", "claimed" or "none". Empty when the record
   * holds no row for this provider and scheme: a gap, not a "none".
   */
  status: string | null;
  holder_name: string | null;
  /** True for a partner, false for the provider's own, empty when not stated. */
  holder_is_partner: boolean | null;
  reference: string | null;
  register_url: string | null;
  evidence_url: string | null;
  scope_note: string | null;
  /** For the CQC: whether the registration covers testing. */
  covers_testing: boolean | null;
  /** YYYY-MM-DD. */
  checked_on: string | null;
  /** The research record in its own words. Admins only. */
  note: string | null;
  /** The name of the research document the row was taken from. */
  research_source: string | null;
  /** The database's own answer to "does the site show this". */
  is_shown: boolean;
  /** The provider's listed tests, counted in the database. */
  listed_tests: number;
}

export async function fetchAccreditationRecord(): Promise<
  AccreditationRecordRow[]
> {
  const { data, error } = await supabase.rpc("admin_provider_accreditations");
  if (error) throw toReadError(error);
  if (data === null || data === undefined)
    throw new Error("The database gave an empty answer.");
  return data as unknown as AccreditationRecordRow[];
}
