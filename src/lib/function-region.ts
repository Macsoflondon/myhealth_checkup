import { FunctionRegion } from "@supabase/supabase-js";

/**
 * The region the database is in. The AI tools read the catalogue and several
 * counters before they ask Claude, so they run beside the database wherever
 * the visitor is. Measured on 29/12/2026 from the United States: the test
 * finder answered in 2.7 s there, and in 5.5 s in the region nearest the
 * visitor, where the gap detector ran out of time before Claude could answer.
 *
 * The functions must allow the x-region header (supabase/functions/_shared/cors.ts).
 */
export const DATABASE_REGION = FunctionRegion.EuWest2;
