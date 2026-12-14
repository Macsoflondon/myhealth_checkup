import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readUnmappedTestCount } from "./test-mapper.server";

/**
 * Live count of active provider tests with no provider_test_mapping row,
 * for the Test mapper section of Crux Control. Admins with two-factor
 * sign-in only; the rows are read with the server-only admin client.
 */
export const getUnmappedTestCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (context.claims["aal"] !== "aal2") throw new Error("Unauthorized");
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || isAdmin !== true) throw new Error("Unauthorized");
    return readUnmappedTestCount();
  });
