import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdminMfa } from "./require-admin-mfa";
import {
  addBundledTestsToCatalogue,
  readTestUploadPlan,
} from "./test-upload.server";

/** The built-in list compared with today's catalogue. */
export const getTestUploadPlan = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminMfa(context);
    return readTestUploadPlan();
  });

/** Adds the ticked tests that are still missing from the catalogue. */
export const addBundledTests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ ids: z.array(z.string().min(1).max(80)).min(1).max(50) })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireAdminMfa(context);
    return addBundledTestsToCatalogue(data.ids, context.userId);
  });
