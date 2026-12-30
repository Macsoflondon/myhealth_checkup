import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { applyProviderList } from "./biomarker-apply.server";
import { requireAdminMfa } from "./require-admin-mfa";

/** Uses the provider's own list on one test, from one sync run's comparison. */
export const applyProviderBiomarkerList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ runId: z.string().uuid(), testId: z.string().uuid() })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireAdminMfa(context);
    return applyProviderList(data.runId, data.testId, context.supabase);
  });
