import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendTestAlert } from "./alert-test.server";

/**
 * Sends a test alert to the recipient chosen on the Alert routing page.
 * Admins with a two-step sign-in only. The browser cannot call the alert
 * sender itself: it accepts the service role only.
 */
export const sendRecipientTestAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ recipientId: z.string().uuid() }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    if (context.claims["aal"] !== "aal2") throw new Error("Unauthorized");
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || isAdmin !== true) throw new Error("Unauthorized");
    return sendTestAlert(data.recipientId, context.userId);
  });
