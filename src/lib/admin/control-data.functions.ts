import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  EXPORT_DATASET_IDS,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
  type ExportDatasetId,
} from "./control-data";
import {
  readExport,
  readJunkScrapeLabels,
  runAdminSearch,
} from "./control-data.server";

interface AdminContext {
  claims: Record<string, unknown>;
  userId: string;
  supabase: {
    rpc: (
      name: "has_role",
      args: { _user_id: string; _role: "admin" },
    ) => PromiseLike<{ data: unknown; error: unknown }>;
  };
}

/** Admin role and a two-step sign-in, checked on the server for every call. */
async function requireAdminMfa(context: AdminContext): Promise<void> {
  if (context.claims["aal"] !== "aal2") throw new Error("Unauthorized");
  const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || isAdmin !== true) throw new Error("Unauthorized");
}

/** Labels the scrapers are known to pick up by mistake (service-role table). */
export const getJunkScrapeLabels = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminMfa(context as unknown as AdminContext);
    return readJunkScrapeLabels();
  });

export const adminSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        query: z.string().trim().min(SEARCH_MIN_LENGTH).max(SEARCH_MAX_LENGTH),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireAdminMfa(context as unknown as AdminContext);
    return runAdminSearch(data.query);
  });

export const adminExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        dataset: z.enum(EXPORT_DATASET_IDS as [ExportDatasetId, ...ExportDatasetId[]]),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireAdminMfa(context as unknown as AdminContext);
    const result = await readExport(data.dataset);
    // Plain JSON only: values are strings, numbers, booleans, lists or null.
    return JSON.parse(JSON.stringify(result)) as {
      rows: Record<string, string | number | boolean | null | unknown[]>[];
      capped: boolean;
    };
  });
