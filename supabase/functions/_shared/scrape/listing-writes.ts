// Database writes that add a test to the catalogue or bring one back, with
// the picture copy, price history and change log entry each one needs.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { storeListingImage } from "./listing-image.ts";
import {
  automaticallyRetired,
  LISTING_CHANGE_TYPES,
  type ListingChange,
  notATestTitle,
  providerRename,
  type Rename,
} from "./listing-rules.ts";
import type { ReviewItems } from "./review-items.ts";
import type { RunOutcome } from "./run-outcome.ts";

export interface ListingWriter {
  db: SupabaseClient;
  providerId: string;
  /** The function that writes, for product_change_log.changed_by. */
  changedBy: string;
  userAgent: string;
  runId?: string | null;
}

const ID_CHUNK = 100;
/** The most rows the database's REST endpoint gives in one answer. */
const PAGE_SIZE = 1000;
const UNIQUE_VIOLATION = "23505";
/** What the exclusion trigger answers when a name is on the owner's list. */
const CHECK_VIOLATION = "23514";

/** The rows a sync asks for when it reads a provider's stored catalogue. */
export const CATALOGUE_LIMIT = PAGE_SIZE;
/** Said when that answer was full: there may be more, so nothing is added. */
export const CATALOGUE_CUT = `the stored catalogue holds ${CATALOGUE_LIMIT} tests or more and could not be read whole, so nothing was added`;

/**
 * Which of these switched-off tests a job retired. Null when the change log
 * cannot be read: nothing may then be added or brought back, because a
 * person's decision could be undone.
 */
export async function readRetired(
  db: SupabaseClient,
  providerId: string,
  ids: readonly string[],
): Promise<Set<string> | null> {
  const changes: ListingChange[] = [];
  for (let at = 0; at < ids.length; at += ID_CHUNK) {
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await db
        .from("product_change_log")
        .select("provider_test_id, change_type, created_at")
        .eq("provider_id", providerId)
        .in("change_type", [...LISTING_CHANGE_TYPES])
        .in("provider_test_id", ids.slice(at, at + ID_CHUNK))
        // The id settles rows written in the same moment, so no page repeats
        // or skips one.
        .order("created_at")
        .order("id")
        .range(from, from + PAGE_SIZE - 1);
      if (error) return null;
      const page = (data ?? []) as ListingChange[];
      changes.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }
  return automaticallyRetired(changes);
}

/** Copies the picture into our storage and points the listing at the copy. */
export async function keepListingImage(
  writer: ListingWriter,
  rowId: string,
  sourceUrl: string,
): Promise<string | null> {
  const { db, providerId, userAgent } = writer;
  const stored = await storeListingImage(db, {
    providerId,
    rowId,
    sourceUrl,
    userAgent,
  });
  if ("problem" in stored) return stored.problem;
  const { error } = await db
    .from("provider_tests")
    .update({ image_url: stored.url, image_is_stock: false })
    .eq("id", rowId)
    .eq("provider_id", providerId);
  return error ? "picture address update failed" : null;
}

interface ListedPrice {
  test_name: string | null;
  price: unknown;
  url: unknown;
}

/** History and change log rows are records: a failed one never undoes a listing. */
async function record(
  writer: ListingWriter,
  rowId: string,
  listed: ListedPrice,
  change: { type: string; before: unknown; after: Record<string, unknown> },
): Promise<string | null> {
  const { db, providerId, changedBy, runId } = writer;
  const history = await db.from("provider_test_history").insert({
    provider_test_id: rowId,
    provider_id: providerId,
    test_name: listed.test_name,
    price: listed.price,
    scrape_source_url: listed.url,
  });
  const log = await db.from("product_change_log").insert({
    provider_test_id: rowId,
    provider_id: providerId,
    change_type: change.type,
    old_value: change.before,
    new_value: change.after,
    changed_by: changedBy,
    ...(runId ? { scrape_run_id: runId } : {}),
  });
  return history.error || log.error ? "change log write failed" : null;
}

export type NewListingRow = Record<string, unknown> & {
  test_name: string;
  price?: unknown;
  url?: unknown;
  is_addon?: unknown;
  image_url?: unknown;
};

export type AddResult =
  | {
      added: true;
      id: string;
      /** Chosen by the database rules, or null when none matched. */
      category: string | null;
      problems: string[];
    }
  | { added: false; reason: "exists" | "excluded" | "failed" };

/** Adds a test. The exclusion list is enforced by a trigger on the table. */
export async function addListing(
  writer: ListingWriter,
  row: NewListingRow,
): Promise<AddResult> {
  const { data, error } = await writer.db
    .from("provider_tests")
    .insert(row)
    .select("id, canonical_category")
    .maybeSingle();
  if (error)
    return {
      added: false,
      reason: error.code === UNIQUE_VIOLATION ? "exists" : "failed",
    };
  const created = data as {
    id: string;
    canonical_category?: string | null;
  } | null;
  if (!created?.id) return { added: false, reason: "excluded" };
  const category = created.canonical_category ?? null;
  const problems: string[] = [];
  if (typeof row.image_url === "string" && row.image_url) {
    const problem = await keepListingImage(writer, created.id, row.image_url);
    if (problem) problems.push(problem);
  }
  const problem = await record(
    writer,
    created.id,
    {
      test_name: row.test_name,
      price: row.price,
      url: row.url,
    },
    {
      type: "listed_auto",
      before: null,
      after: {
        is_active: true,
        test_name: row.test_name,
        price: row.price,
        url: row.url,
        is_addon: row.is_addon === true,
        category,
        category_review: !category,
      },
    },
  );
  if (problem) problems.push(problem);
  return { added: true, id: created.id, category, problems };
}

export type BringBackResult =
  | { back: true; category: string | null; problems: string[] }
  | { back: false; reason: "held" | "exists" | "failed" };

/**
 * Switches a retired test on again. The change log is read once more right
 * before the write, so a decision a person makes during the run still wins.
 */
export async function bringBackListing(
  writer: ListingWriter,
  row: { id: string; test_name: string; price: unknown; url: unknown },
  patch: Record<string, unknown>,
): Promise<BringBackResult> {
  const { db, providerId } = writer;
  const retired = await readRetired(db, providerId, [row.id]);
  if (!retired) return { back: false, reason: "failed" };
  if (!retired.has(row.id)) return { back: false, reason: "held" };
  const { data, error } = await db
    .from("provider_tests")
    .update({ ...patch, is_active: true })
    .eq("id", row.id)
    .eq("provider_id", providerId)
    .eq("is_active", false)
    .select("id, canonical_category");
  if (error)
    return {
      back: false,
      reason: error.code === UNIQUE_VIOLATION ? "exists" : "failed",
    };
  const [updated] = (data ?? []) as Array<{
    canonical_category?: string | null;
  }>;
  if (!updated) return { back: false, reason: "held" };
  const problem = await record(
    writer,
    row.id,
    {
      test_name: row.test_name,
      price: patch["price"],
      url: patch["url"],
    },
    {
      type: "relisted_auto",
      before: { is_active: false, price: row.price, url: row.url },
      after: { is_active: true, price: patch["price"], url: patch["url"] },
    },
  );
  return {
    back: true,
    category: updated.canonical_category ?? null,
    problems: problem ? [problem] : [],
  };
}

/** Why a name the provider now uses was not stored. */
const NOT_RENAMED = {
  taken: "another listed test of this provider has that name",
  excluded: "that name is on the owner's exclusion list",
} as const;

/**
 * Follows a provider that renamed a listed test: stores the new name and
 * returns the change, or null when the stored name stands. It is its own
 * statement, so a name the database refuses never keeps a price from being
 * stored. The row stays, and with it the page address, the master test and the
 * picture. The database records the old name and keeps links made from it.
 */
export async function followRename(
  db: SupabaseClient,
  row: { id: string; test_name: string | null },
  stated: string | null | undefined,
  run: {
    review: ReviewItems;
    outcome: RunOutcome;
    url: string;
    /** The check dates, so a test that only got a new name counts as read. */
    stamps: Record<string, unknown>;
    dry: boolean;
  },
): Promise<Rename | null> {
  const from = row.test_name ?? "";
  const to = providerRename(from, stated);
  if (!to) return null;
  const about = { url: run.url, test_id: row.id, test_name: from };
  const kept = (reason: string) =>
    run.review.add({
      kind: "listing",
      message: `The provider now calls this test "${to}". The stored name stays: ${reason}.`,
      ...about,
    });
  const other = notATestTitle(to);
  if (other && !notATestTitle(from)) {
    kept(`the new one reads as ${other}`);
    return null;
  }
  if (!run.dry) {
    const { data, error } = await db
      .from("provider_tests")
      .update({ test_name: to, ...run.stamps })
      .eq("id", row.id)
      .eq("is_active", true)
      .select("id");
    if (error) {
      if (error.code === UNIQUE_VIOLATION) kept(NOT_RENAMED.taken);
      else if (error.code === CHECK_VIOLATION) kept(NOT_RENAMED.excluded);
      else
        run.outcome.problem({
          test: from,
          url: run.url,
          message: "the provider's new name could not be stored",
        });
      return null;
    }
    // Switched off, or gone, since the run read it.
    if (!(data ?? []).length) return null;
    row.test_name = to;
  }
  return { test_id: row.id, from, to };
}
