import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runPromotionJob } from "./promotion.server";

/**
 * Runs the promotion job from Crux Control. Admins with a two-step sign-in
 * only. The job accepts the service role only, so the browser cannot call it.
 */
export const runPromotion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (context.claims["aal"] !== "aal2") throw new Error("Unauthorized");
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || isAdmin !== true) throw new Error("Unauthorized");
    return runPromotionJob(context.userId);
  });
