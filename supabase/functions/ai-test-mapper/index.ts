import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import {
  afterResponse,
  registerPromptVersion,
  writeAiLog,
} from "../_shared/ai-log.ts";
import { askClaudeForJson, resolveClaudeAccess } from "../_shared/claude.ts";
import { signedInUserId } from "../_shared/signed-in-user.ts";
import type { MappingRef } from "../promote-provider-tests/match.ts";
import type { Listing } from "../promote-provider-tests/plan.ts";
import { createHandler } from "./handler.ts";
import {
  MAPPER,
  MAPPER_PROMPT_VERSION,
  MAPPER_SYSTEM,
  type Master,
} from "./mapper.ts";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const store = { url, serviceKey };
const database = () =>
  createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const PAGE = 1000;

/** Every row of a table, in pages of the API's own limit. */
async function readAll<T>(
  table: string,
  columns: string,
  activeOnly: boolean,
): Promise<T[]> {
  const db = database();
  const rows: T[] = [];
  for (;;) {
    let query = db
      .from(table)
      .select(columns)
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (activeOnly) query = query.eq("is_active", true);
    const { data, error } = await query;
    if (error) throw new Error(`${table} read failed: ${error.message}`);
    rows.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

Deno.serve(
  createHandler({
    verify: verifyAdminCaller,
    userId: (req) =>
      signedInUserId(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", req),
    catalogue: async () => {
      const [listings, masters, mappings] = await Promise.all([
        readAll<Listing>(
          "provider_tests",
          "id,provider_id,provider_test_id,test_name,description,price,base_price,url,canonical_category,biomarker_count,biomarkers_list,sample_type,turnaround_days_text,home_kit_available,clinic_visit_available",
          true,
        ),
        readAll<Omit<Master, "biomarkers"> & { biomarkers: unknown }>(
          "tests_master",
          "id,test_name,category,created_at,biomarkers",
          true,
        ),
        readAll<MappingRef>(
          "provider_test_mapping",
          "id,provider_id,test_master_id,provider_test_uuid,provider_test_id",
          false,
        ),
      ]);
      return {
        listings,
        mappings,
        masters: masters.map((master) => {
          const biomarkers = Array.isArray(master.biomarkers)
            ? master.biomarkers.filter(
                (item): item is string => typeof item === "string",
              )
            : [];
          return {
            ...master,
            biomarkers,
            biomarker_count: biomarkers.length || null,
          };
        }),
      };
    },
    save: async (rows) => {
      const { error } = await database()
        .from("provider_test_mapping")
        .upsert(
          rows.map((row) => ({
            ...row,
            last_scraped_at: new Date().toISOString(),
          })),
          { onConflict: "provider_id,test_master_id" },
        );
      return error?.message ?? null;
    },
    recordSave: async (userId, rows, problem) => {
      const { error } = await database()
        .from("admin_activity_log")
        .insert({
          admin_user_id: userId,
          action: "test_mappings_saved",
          resource_type: "provider_test_mapping",
          new_value: {
            mappings: rows.map((row) => ({
              provider_test_uuid: row.provider_test_uuid,
              test_master_id: row.test_master_id,
            })),
          },
          success: problem === null,
          error_message: problem,
        });
      if (error) console.error(`[${MAPPER}] activity log write failed`);
    },
    ask: (request) => {
      const access = resolveClaudeAccess((name) => Deno.env.get(name));
      if (access)
        afterResponse(
          registerPromptVersion(store, {
            promptKey: MAPPER,
            version: MAPPER_PROMPT_VERSION,
            jobType: MAPPER,
            content: MAPPER_SYSTEM,
          }),
        );
      return askClaudeForJson(request, access);
    },
    log: (row) => writeAiLog(store, row),
  }),
);
