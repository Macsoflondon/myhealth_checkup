// Counts each provider's listed tests by category page, and names those with none. Called by
// run-all-scrapers after a batch, and by an admin. Reads only: the database keeps every listed
// test on a page itself (migration *_category_rules_applied), and Crux Control's Category normaliser lists
// the ones an admin has not confirmed.

import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { adminJson } from "../_shared/admin-rpc.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { summariseCategories, type ListedTest } from "./summary.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const PAGE = 1000;

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "audit-provider-taxonomy",
      async (req) => {
        const url = Deno.env.get("SUPABASE_URL")!;
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const authHeader = req.headers.get("Authorization") ?? "";
        if (
          !(await isServiceRoleCaller(
            authHeader,
            serviceKey,
            authAdminProbe(url),
          ))
        ) {
          const refusal = await verifyAdminCaller(authHeader);
          if (refusal)
            return adminJson({ error: refusal.error }, refusal.status);
        }

        try {
          const db = createClient(url, serviceKey, {
            auth: { persistSession: false },
          });
          const tests: ListedTest[] = [];
          for (let from = 0; ; from += PAGE) {
            const { data, error } = await db
              .from("provider_tests")
              .select("id,provider_id,test_name,canonical_category")
              .eq("is_active", true)
              .order("id")
              .range(from, from + PAGE - 1);
            if (error) throw error;
            tests.push(...((data ?? []) as ListedTest[]));
            if (!data || data.length < PAGE) break;
          }
          return adminJson({
            auditedAt: new Date().toISOString(),
            ...summariseCategories(tests),
          });
        } catch (error) {
          return internalErrorResponse("audit-provider-taxonomy", error, {});
        }
      },
      "admins",
    ),
  ),
);
