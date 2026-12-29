import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  EXPORT_DATASET_IDS,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
  type ExportDatasetId,
} from "./control-data";
import { requireAdminMfa } from "./require-admin-mfa";
import {
  readExport,
  readJunkScrapeLabels,
  runAdminSearch,
} from "./control-data.server";

/** Labels the scrapers are known to pick up by mistake (service-role table). */
export const getJunkScrapeLabels = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminMfa(context);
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
    await requireAdminMfa(context);
    return runAdminSearch(data.query);
  });

export const adminExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        dataset: z.enum(
          EXPORT_DATASET_IDS as [ExportDatasetId, ...ExportDatasetId[]],
        ),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireAdminMfa(context);
    const { rows, capped } = await readExport(data.dataset);
    // Sent as JSON text: rows hold lists and nested values of mixed shape.
    return { json: JSON.stringify(rows), capped };
  });
