import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runPromotionJob } from "./promotion.server";
import { requireAdminMfa } from "./require-admin-mfa";

/**
 * Runs the promotion job from Crux Control. Admins with a two-step sign-in
 * only. The job accepts the service role only, so the browser cannot call it.
 */
export const runPromotion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminMfa(context);
    return runPromotionJob(context.userId);
  });
