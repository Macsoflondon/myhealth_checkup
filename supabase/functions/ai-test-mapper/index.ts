import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import { liveAdminRpc } from "../_shared/admin-rpc.ts";
import {
  afterResponse,
  registerPromptVersion,
  writeAiLog,
} from "../_shared/ai-log.ts";
import { askClaudeForJson, resolveClaudeAccess } from "../_shared/claude.ts";
import { signedInUserId } from "../_shared/signed-in-user.ts";
import type { Listing } from "../promote-provider-tests/plan.ts";
import { createHandler } from "./handler.ts";
import {
  MAPPER,
  MAPPER_PROMPT_VERSION,
  MAPPER_SYSTEM,
  type MapperLink,
  type Master,
} from "./mapper.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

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
  withAdminCors(
    withInvocationLog(
      "ai-test-mapper",
      createHandler({
        ...liveAdminRpc,
        userId: (req) =>
          signedInUserId(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", req),
        catalogue: async () => {
          const [listings, masters, mappings] = await Promise.all([
            readAll<Listing>(
              "provider_tests",
              "id,provider_id,provider_test_id,test_name,description,price,base_price,url,canonical_category,biomarker_count,biomarkers_list,sample_type,turnaround_days_text,home_kit_available,clinic_visit_available",
              true,
            ),
            readAll<Master>(
              "tests_master",
              "id,test_name,category,created_at",
              true,
            ),
            readAll<MapperLink>(
              "provider_test_mapping",
              "id,provider_id,test_master_id,provider_test_uuid,provider_test_id,availability_status",
              false,
            ),
          ]);
          return { listings, masters, mappings };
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
      "admins",
    ),
  ),
);
