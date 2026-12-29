/**
 * Read layer for the two biomarker tabs. Biomarker audit: the comparison the
 * price syncs store in scrape_runs, the lists we hold today for the tests that
 * differ, and the archived runs of the audit used before 29 December 2026.
 * Biomarker validation: the listed tests whose own list has a gap.
 */
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";
import {
  newestRunPerPart,
  summariseComparison,
  type BiomarkerComparison,
  type SyncRunDetail,
  type SyncRunRow,
} from "@/lib/admin/biomarker-comparison";

const DAY_MS = 86_400_000;
const IDS_PER_REQUEST = 100;

export interface BiomarkerAudit extends BiomarkerComparison {
  /** Today's list for each test that differs, by provider_tests id. */
  currentLists: ReadonlyMap<string, readonly string[]>;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

async function fetchCurrentLists(
  testIds: readonly string[],
): Promise<Map<string, readonly string[]>> {
  const lists = new Map<string, readonly string[]>();
  for (let at = 0; at < testIds.length; at += IDS_PER_REQUEST) {
    const { data, error } = await supabase
      .from("provider_tests")
      .select("id, biomarkers_list")
      .in("id", testIds.slice(at, at + IDS_PER_REQUEST));
    if (error) throw new Error(error.message);
    for (const row of data ?? [])
      lists.set(row.id, strings(row.biomarkers_list));
  }
  return lists;
}

export async function fetchBiomarkerAudit(
  providerIds: readonly string[],
  now: number = Date.now(),
): Promise<BiomarkerAudit> {
  // Every part of every provider runs at least four times in a day.
  const { data: runs, error } = await supabase
    .from("scrape_runs")
    .select(
      "id, provider_id, started_at, finished_at, part:metadata->biomarker_check->part, page:metadata->page, batch_index:metadata->batch_index, offset:metadata->offset",
    )
    .gte("started_at", new Date(now - DAY_MS).toISOString())
    .order("started_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);

  const chosen = newestRunPerPart((runs ?? []) as unknown as SyncRunRow[]);
  let details: SyncRunDetail[] = [];
  if (chosen.length > 0) {
    const { data, error: detailError } = await supabase
      .from("scrape_runs")
      .select(
        "id, provider_id, finished_at, biomarker_check:metadata->biomarker_check, review_items:metadata->review_items",
      )
      .in(
        "id",
        chosen.map((run) => run.id),
      );
    if (detailError) throw new Error(detailError.message);
    details = (data ?? []) as unknown as SyncRunDetail[];
  }

  const comparison = summariseComparison(providerIds, details);
  const testIds = comparison.differences
    .map((difference) => difference.testId)
    .filter((id): id is string => id !== null);
  return {
    ...comparison,
    currentLists: await fetchCurrentLists([...new Set(testIds)]),
  };
}

export interface ArchivedAuditRow {
  id: string;
  created_at: string;
  provider_id: string;
  test_name: string;
  url: string | null;
  delta: string;
  stored_count: number | null;
  scraped_count: number | null;
}

/** The 100 rows of the four runs made before 29 December 2026. */
export async function fetchArchivedAudit(): Promise<ArchivedAuditRow[]> {
  const { data, error } = await supabase
    .from("biomarker_audit_runs")
    .select(
      "id, created_at, provider_id, test_name, url, delta, stored_count, scraped_count",
    )
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export const BIOMARKER_GAP_KINDS = [
  "no_list",
  "count_mismatch",
  "placeholder_label",
  "unresolved_labels",
] as const;
export type BiomarkerGapKind = (typeof BIOMARKER_GAP_KINDS)[number];

export interface BiomarkerGap {
  id: string;
  providerId: string;
  testName: string;
  category: string | null;
  url: string | null;
  updatedAt: string;
  /** The count we show. Null when the test has none. */
  count: number | null;
  list: string[];
  kind: BiomarkerGapKind;
  /** Names on this test that the biomarker library does not know. */
  unknownNames: string[];
}

/** The function answered with the first two before migration 20261229160000. */
const OLD_KINDS: Record<string, BiomarkerGapKind> = {
  missing_list: "no_list",
  empty_list: "no_list",
};

/** Every listed test with a biomarker gap, from biomarker_data_quality. */
export async function fetchBiomarkerGaps(): Promise<BiomarkerGap[]> {
  const { data, error } = await supabase.rpc("get_biomarker_validation_issues");
  if (error) throw toReadError(error);
  const gaps = (data ?? []).map((row): BiomarkerGap => {
    const kind =
      OLD_KINDS[row.issue] ??
      BIOMARKER_GAP_KINDS.find((known) => known === row.issue);
    if (!kind)
      throw new Error(
        `The database named a gap this page cannot show: ${row.issue}`,
      );
    return {
      id: row.id,
      providerId: row.provider_id,
      testName: row.test_name,
      category: row.category,
      url: row.url,
      updatedAt: row.updated_at,
      count: row.biomarker_count,
      list: strings(row.biomarkers_list),
      kind,
      unknownNames: [],
    };
  });

  const names = new Map<string, string[]>();
  const ids = gaps
    .filter((gap) => gap.kind === "unresolved_labels")
    .map((gap) => gap.id);
  for (let at = 0; at < ids.length; at += IDS_PER_REQUEST) {
    const { data: labels, error: labelError } = await supabase
      .from("provider_test_biomarkers")
      .select("provider_test_id, raw_label")
      .is("biomarker_id", null)
      .in("provider_test_id", ids.slice(at, at + IDS_PER_REQUEST));
    if (labelError) throw toReadError(labelError);
    for (const { provider_test_id, raw_label } of labels ?? [])
      names.set(provider_test_id, [
        ...(names.get(provider_test_id) ?? []),
        raw_label,
      ]);
  }
  return gaps.map((gap) => ({
    ...gap,
    unknownNames: names.get(gap.id) ?? [],
  }));
}
