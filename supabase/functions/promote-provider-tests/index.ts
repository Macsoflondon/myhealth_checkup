// promote-provider-tests
// Promotes rows from provider_tests into tests_master + provider_test_mapping.
// Matching order and its guards are in ./match.ts, read against every active
// master, every mapping and every active listing. A new tests_master entry is
// created only when none matches; it is named from and mapped to that listing.
import "https://deno.land/std@0.224.0/dotenv/load.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  mappedMasterIds,
  normaliseName,
  pickMaster,
  takenMasterIds,
  type ListingRef,
  type MappingRef,
  type MasterRow,
} from "./match.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface ProviderTestRow {
  id: string;
  provider_id: string;
  provider_test_id: string | null;
  test_name: string;
  description: string | null;
  price: number | null;
  base_price: number | null;
  url: string | null;
  image_url: string | null;
  canonical_category: string | null;
  category: string | null;
  source_section: string | null;
  biomarker_count: number | null;
  biomarkers_list: unknown;
  sample_type: string | null;
  turnaround_days_text: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
}

function parseTurnaroundDays(text: string | null): number | null {
  if (!text) return null;
  const m = text.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

Deno.serve(
  withInvocationLog("promote-provider-tests", async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Auth: require service-role bearer (cron/internal calls). Admin JWTs go through
  // run-all-scrapers / scrape-and-verify, which call this with the service key.
  // The site server's key string can differ from this function's own, so the
  // shared check also accepts a bearer the Auth admin API confirms as service role.
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!(await isServiceRoleCaller(authHeader, serviceKey, authAdminProbe(url)))) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  const body = await req.json().catch(() => ({}));
  const sinceIso: string =
    body.since || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const providerFilter: string | undefined = body.provider_id;

  // Fetch candidate rows
  let q = supabase
    .from("provider_tests")
    .select(
      "id,provider_id,provider_test_id,test_name,description,price,base_price,url,image_url,canonical_category,category,source_section,biomarker_count,biomarkers_list,sample_type,turnaround_days_text,home_kit_available,clinic_visit_available",
    )
    .eq("is_active", true)
    .gte("updated_at", sinceIso);
  if (providerFilter) q = q.eq("provider_id", providerFilter);

  const { data: rows, error: rowsErr } = await q.limit(5000);
  if (rowsErr) {
    return new Response(JSON.stringify({ error: rowsErr.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const fail = (msg: string) =>
    new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  const count = (v: unknown): number | null =>
    Array.isArray(v) && v.length > 0 ? v.length : null;

  // Every active master, oldest first. Matching against a sample of them is
  // what created duplicate masters in August 2026. Without the full lists a
  // match could be missed or another listing's mapping overwritten, so a
  // failed read ends the run.
  const masters: MasterRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error } = await supabase
      .from("tests_master")
      .select("id,test_name,category,created_at,biomarkers")
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) return fail("master list read failed");
    for (const m of page ?? [])
      masters.push({
        id: String(m.id),
        test_name: String(m.test_name),
        category: String(m.category),
        created_at: String(m.created_at),
        biomarker_count: count(m.biomarkers),
      });
    if (!page || page.length < 1000) break;
  }

  const mappings: MappingRef[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error } = await supabase
      .from("provider_test_mapping")
      .select("provider_id,test_master_id,provider_test_uuid,provider_test_id")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) return fail("mapping list read failed");
    mappings.push(...((page ?? []) as MappingRef[]));
    if (!page || page.length < 1000) break;
  }

  const activeListings: ListingRef[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error } = await supabase
      .from("provider_tests")
      .select("id,provider_id,provider_test_id")
      .eq("is_active", true)
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) return fail("listing list read failed");
    activeListings.push(...((page ?? []) as ListingRef[]));
    if (!page || page.length < 1000) break;
  }

  let masterCreated = 0;
  let mappingsUpserted = 0;
  let skipped = 0;
  const errors: { id: string; msg: string }[] = [];

  for (const row of (rows as ProviderTestRow[]) || []) {
    try {
      if (!row.canonical_category || !row.url || !row.provider_test_id) {
        skipped++;
        continue;
      }
      const normName = normaliseName(row.test_name);
      if (!normName) {
        skipped++;
        continue;
      }

      const listingCount = row.biomarker_count ?? count(row.biomarkers_list);
      let masterId: string | null = pickMaster(
        {
          test_name: row.test_name,
          canonical_category: row.canonical_category,
          biomarker_count: listingCount,
        },
        masters,
        mappedMasterIds(row, mappings),
        takenMasterIds(row, mappings, activeListings),
      );

      if (!masterId) {
        // Create new tests_master entry
        const biomarkers = Array.isArray(row.biomarkers_list)
          ? row.biomarkers_list
          : [];
        const { data: newMaster, error: insertErr } = await supabase
          .from("tests_master")
          .insert({
            test_name: row.test_name,
            category: row.canonical_category,
            description: row.description || `${row.test_name} from provider.`,
            biomarkers,
            sample_type: row.sample_type,
            typical_turnaround_days: parseTurnaroundDays(
              row.turnaround_days_text,
            ),
            is_active: true,
          })
          .select("id")
          .single();
        if (insertErr) {
          errors.push({
            id: row.id,
            msg: `master insert: ${insertErr.message}`,
          });
          continue;
        }
        masterId = newMaster.id as string;
        masterCreated++;
        // Later rows in this run can match it.
        masters.push({
          id: masterId,
          test_name: row.test_name,
          category: row.canonical_category,
          created_at: new Date().toISOString(),
          biomarker_count: listingCount,
        });
      }

      // Upsert mapping
      const { error: mapErr } = await supabase
        .from("provider_test_mapping")
        .upsert(
          {
            provider_id: row.provider_id,
            test_master_id: masterId,
            provider_test_id: row.provider_test_id,
            provider_test_uuid: row.id,
            provider_test_name: row.test_name,
            current_price: row.price ?? row.base_price,
            provider_url: row.url,
            sample_collection_method: row.clinic_visit_available
              ? row.home_kit_available
                ? "Home Kit or Clinic"
                : "Clinic"
              : "Home Kit",
            turnaround_time_days: parseTurnaroundDays(row.turnaround_days_text),
            availability_status: "available",
            last_scraped_at: new Date().toISOString(),
          },
          { onConflict: "provider_id,test_master_id" },
        );
      if (mapErr) {
        errors.push({ id: row.id, msg: `mapping upsert: ${mapErr.message}` });
        continue;
      }
      mappingsUpserted++;
      // Later rows of this provider must see this master as held.
      const held = mappings.find(
        (m) => m.provider_id === row.provider_id && m.test_master_id === masterId,
      );
      if (held) {
        held.provider_test_uuid = row.id;
        held.provider_test_id = row.provider_test_id;
      } else {
        mappings.push({
          provider_id: row.provider_id,
          test_master_id: masterId,
          provider_test_uuid: row.id,
          provider_test_id: row.provider_test_id,
        });
      }
    } catch (e) {
      errors.push({ id: row.id, msg: String(e) });
    }
  }

  return new Response(
    JSON.stringify({
      success: true,
      processed: rows?.length || 0,
      master_created: masterCreated,
      mappings_upserted: mappingsUpserted,
      skipped,
      errors: errors.slice(0, 20),
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
  }),
);
