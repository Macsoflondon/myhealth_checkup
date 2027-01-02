// promote-provider-tests
//
// Gives every listed test in provider_tests its master test in tests_master, through one
// provider_test_mapping row. Matching rules and why: match.ts. What a run changes: plan.ts.
// Runs every six hours from pg_cron, and from the button in Crux Control.
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { internalErrorResponse } from "../_shared/errors.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { loadBiomarkerNames } from "../_shared/scrape/biomarker-names.ts";
import {
  DETAIL_COLUMNS,
  type Listing,
  type StoredMapping,
  type StoredMaster,
} from "./plan.ts";
import {
  runAlone,
  runPromotion,
  type PromotionRunRow,
  type PromotionStore,
} from "./run.ts";

const PAGE = 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function databaseStore(db: SupabaseClient): PromotionStore & PromotionRunRow {
  const readAll = async <T>(
    table: string,
    columns: string,
    activeOnly: boolean,
  ): Promise<T[]> => {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      let query = db
        .from(table)
        .select(columns)
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (activeOnly) query = query.eq("is_active", true);
      const { data, error } = await query;
      if (error) throw new Error(`${table} read failed: ${error.message}`);
      rows.push(...((data ?? []) as unknown as T[]));
      if (!data || data.length < PAGE) return rows;
    }
  };
  /** The reason a write failed, for the run's answer. The detail is logged. */
  const refused = ({
    error,
  }: {
    error: { message: string } | null;
  }): string | null => {
    if (!error) return null;
    console.error("[promote-provider-tests] write refused:", error.message);
    return "the database refused it";
  };
  let runId: string | null = null;
  const finish = async (columns: Record<string, unknown>) => {
    const { error } = await db
      .from("scrape_run_log")
      .update({ ...columns, completed_at: new Date().toISOString() })
      .eq("id", runId);
    if (error) console.error("promotion run log failed:", error.message);
  };

  return {
    listings: () =>
      readAll<Listing>(
        "provider_tests",
        "id,provider_id,provider_test_id,test_name,description,price,base_price,url,canonical_category,biomarker_count,biomarkers_list,sample_type,turnaround_days_text,home_kit_available,clinic_visit_available",
        true,
      ),
    masters: async () =>
      (
        await readAll<StoredMaster>(
          "tests_master",
          "id,test_name,category,created_at,biomarkers",
          true,
        )
      ).map((master) => ({
        ...master,
        biomarker_count:
          Array.isArray(master.biomarkers) && master.biomarkers.length > 0
            ? master.biomarkers.length
            : null,
      })),
    mappings: () =>
      readAll<StoredMapping>(
        "provider_test_mapping",
        `id,provider_id,test_master_id,provider_test_uuid,provider_test_id,provider_test_name,current_price,provider_url,sample_collection_method,turnaround_time_days,availability_status,confirmed_test_id,${DETAIL_COLUMNS.join(",")}`,
        false,
      ),
    names: () => loadBiomarkerNames(db),
    insertMasters: async (rows) =>
      refused(await db.from("tests_master").insert(rows)),
    upsertMappings: async (rows) =>
      refused(
        await db.from("provider_test_mapping").upsert(
          rows.map((row) => ({
            ...row,
            last_scraped_at: new Date().toISOString(),
          })),
          { onConflict: "provider_id,test_master_id" },
        ),
      ),
    moveDetails: async (to, details) =>
      refused(
        await db
          .from("provider_test_mapping")
          .update(details)
          .eq("provider_id", to.provider_id)
          .eq("test_master_id", to.test_master_id),
      ),
    retireMappings: async (ids) =>
      refused(
        await db
          .from("provider_test_mapping")
          .update({ availability_status: "discontinued" })
          .in("id", ids),
      ),
    setMasterCategory: async (ids, category) =>
      refused(await db.from("tests_master").update({ category }).in("id", ids)),
    setMasterBiomarkers: async (id, biomarkers) =>
      refused(
        await db.from("tests_master").update({ biomarkers }).eq("id", id),
      ),
    begin: async () => {
      const { data, error } = await db.rpc("begin_promotion_run");
      if (error) throw new Error(`run could not begin: ${error.message}`);
      runId = typeof data === "string" ? data : null;
      return runId !== null;
    },
    fail: () =>
      finish({
        status: "failed",
        details: {
          error: "The run stopped because of an error before it finished.",
        },
      }),
    log: (outcome) =>
      finish({
        status: outcome.success ? "completed" : "partial",
        tests_scraped: outcome.processed,
        tests_promoted: outcome.mapped,
        mappings_upserted: outcome.mappings_upserted,
        details: outcome,
      }),
  };
}

Deno.serve(
  withInvocationLog("promote-provider-tests", async (req) => {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // The site server's key string can differ from this function's own, so the
    // shared check also accepts a bearer the Auth admin API confirms as service role.
    const authHeader = req.headers.get("Authorization") ?? "";
    if (
      !(await isServiceRoleCaller(authHeader, serviceKey, authAdminProbe(url)))
    )
      return json({ error: "Unauthorized" }, 401);

    const body: unknown = await req.json().catch(() => null);
    const provider =
      body !== null && typeof body === "object" && "provider_id" in body
        ? body.provider_id
        : undefined;
    try {
      const store = databaseStore(
        createClient(url, serviceKey, { auth: { persistSession: false } }),
      );
      const outcome = await runAlone(store, () =>
        runPromotion(store, {
          provider: typeof provider === "string" ? provider : undefined,
        }),
      );
      // The run that is working does this one's job too.
      if (outcome === null) return json({ already_running: true });
      // A run that left a test out has not succeeded, and says so in its status
      // too: that is what the function log and the health check read.
      return json(outcome, outcome.success ? 200 : 500);
    } catch (error) {
      return internalErrorResponse(
        "promote-provider-tests",
        error,
        {},
        { body: { success: false } },
      );
    }
  }),
);
