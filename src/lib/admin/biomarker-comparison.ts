/**
 * Reads the biomarker comparison each price sync makes against the provider's
 * own page and stores in scrape_runs.metadata. A sync may read a catalogue in
 * parts (Medichecks 3, Medical Diagnosis 5, Randox 2), so a provider's figures
 * are its newest run of each part, added up.
 *
 * Runs from before the syncs recorded a comparison hold at most a message per
 * difference. Those providers show as not compared, never as a match.
 */

/**
 * Every sync runs four times a day, but one run covers a part: half of Randox,
 * so each half is read twice a day, and a quarter of Lola Health's lists, so
 * each quarter is compared once a day. The extra half day leaves room for a
 * run that is late or failed.
 */
export const AUDIT_WINDOW_HOURS = 36;

export interface SyncRunRow {
  id: string;
  provider_id: string;
  started_at: string;
  finished_at: string | null;
  /** metadata.biomarker_check.part, or null when the run recorded no check. */
  part: unknown;
  /** Where older runs say which part they read. */
  page: unknown;
  batch_index: unknown;
  offset: unknown;
}

export interface SyncRunDetail {
  id: string;
  provider_id: string;
  finished_at: string | null;
  biomarker_check: unknown;
  review_items: unknown;
}

export interface BiomarkerDifference {
  key: string;
  runId: string;
  providerId: string;
  testId: string | null;
  testName: string;
  url: string | null;
  /** Our list. Null when the run stored only counts. */
  stored: string[] | null;
  /** The provider's list. Null when it states a number only. */
  provider: string[] | null;
  storedCount: number | null;
  providerCount: number | null;
}

interface UnreadableTest {
  providerId: string;
  testId: string;
  testName: string;
  url: string | null;
  reason: string;
}

export interface ProviderComparison {
  providerId: string;
  state: "compared" | "not_compared" | "no_comparison_in_sync";
  /** When the oldest part of this comparison finished. */
  checkedAt: string | null;
  compared: number;
  match: number;
  differ: number;
  unreadable: number;
  filled: number;
  /** Parts whose newest run recorded no comparison, or that no run read. */
  partsMissing: number;
}

export interface BiomarkerComparison {
  providers: ProviderComparison[];
  differences: BiomarkerDifference[];
  /** Differences counted by a sync but past the number it stores. */
  differencesNotListed: number;
  unreadable: UnreadableTest[];
}

/** EDGE syncs from a function outside this repository that compares nothing. */
const NO_COMPARISON_IN_SYNC = new Set(["sports-blood-tests"]);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const toCount = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
const toText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;
const toList = (value: unknown): string[] | null =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : null;

/**
 * Lola's sync reads every page in each run and compares the lists of one
 * quarter of them (LOLA_COMPARE_PARTS in mhc-shopify-sync).
 */
export const LOLA_QUARTERS = 4;

/** Which slice of the provider's pages a run read. */
function pagesOf(run: SyncRunRow): number {
  const page = toCount(run.page);
  if (page !== null) return page;
  const batch = toCount(run.batch_index);
  if (batch !== null) return batch + 1;
  return (toCount(run.offset) ?? 0) > 0 ? 2 : 1;
}

/** Which part of the biomarker comparison a run made. */
const partOf = (run: SyncRunRow): number => toCount(run.part) ?? pagesOf(run);

/** The newest finished run for each provider and slice of its pages. */
export function newestRunPerPages<Run extends SyncRunRow>(
  runs: readonly Run[],
): Run[] {
  const chosen = new Map<string, Run>();
  for (const run of runs) {
    const key = `${run.provider_id}:${pagesOf(run)}`;
    if (run.finished_at && !chosen.has(key)) chosen.set(key, run);
  }
  return [...chosen.values()];
}

/**
 * The run to read for each provider and part: the newest that recorded a
 * comparison, or the newest of any kind when none did. `runs` is newest first.
 */
export function newestRunPerPart<Run extends SyncRunRow>(
  runs: readonly Run[],
): Run[] {
  const chosen = new Map<string, Run>();
  for (const run of runs) {
    if (!run.finished_at) continue;
    const key = `${run.provider_id}:${partOf(run)}`;
    const current = chosen.get(key);
    if (
      !current ||
      (toCount(current.part) === null && toCount(run.part) !== null)
    )
      chosen.set(key, run);
  }
  return [...chosen.values()];
}

/** "mens-essentials-plus" from an address, for older items with no name. */
function nameFromUrl(url: string | null): string | null {
  const slug = url?.split(/[?#]/)[0].split("/").filter(Boolean).at(-1);
  if (!slug) return null;
  const words = slug.replace(/[-_]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : null;
}

const OLD_LIST_MESSAGE =
  /^biomarker list differs from stored list \((\d+) vs (\d+)\)/;
const OLD_COUNT_MESSAGE =
  /^(.+): provider states (\d+) biomarkers, page lists (\d+)$/;

function toDifference(
  item: unknown,
  run: SyncRunDetail,
  index: number,
): BiomarkerDifference | null {
  if (!isObject(item)) return null;
  const url = toText(item["url"]);
  const base = {
    key: `${run.id}:${index}`,
    runId: run.id,
    providerId: run.provider_id,
    testId: toText(item["test_id"]),
    url,
  };
  if (item["kind"] === "biomarkers") {
    const stored = toList(item["stored"]);
    const provider = toList(item["provider"]);
    return {
      ...base,
      testName: toText(item["test_name"]) ?? nameFromUrl(url) ?? "Unnamed test",
      stored,
      provider,
      storedCount: toCount(item["stored_count"]) ?? stored?.length ?? null,
      providerCount:
        toCount(item["provider_count"]) ?? provider?.length ?? null,
    };
  }
  if (item["kind"] !== undefined) return null;
  const message = toText(item["message"]) ?? "";
  const list = OLD_LIST_MESSAGE.exec(message);
  if (list)
    return {
      ...base,
      testName: nameFromUrl(url) ?? "Unnamed test",
      stored: null,
      provider: null,
      providerCount: Number(list[1]),
      storedCount: Number(list[2]),
    };
  const count = OLD_COUNT_MESSAGE.exec(message);
  if (count)
    return {
      ...base,
      testName: count[1],
      stored: null,
      provider: null,
      providerCount: Number(count[2]),
      storedCount: Number(count[3]),
    };
  return null;
}

function toUnreadable(value: unknown, providerId: string): UnreadableTest[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isObject).map((test) => ({
    providerId,
    testId: toText(test["test_id"]) ?? "",
    testName:
      toText(test["test_name"]) ??
      nameFromUrl(toText(test["url"])) ??
      "Unnamed test",
    url: toText(test["url"]),
    reason: toText(test["reason"]) ?? "The sync gave no reason.",
  }));
}

export function summariseComparison(
  providerIds: readonly string[],
  details: readonly SyncRunDetail[],
): BiomarkerComparison {
  const differences: BiomarkerDifference[] = [];
  const unreadable: UnreadableTest[] = [];
  let differencesNotListed = 0;

  const providers = providerIds.map((providerId): ProviderComparison => {
    const runs = details.filter((run) => run.provider_id === providerId);
    const total = {
      compared: 0,
      match: 0,
      differ: 0,
      unreadable: 0,
      filled: 0,
    };
    let checkedAt: string | null = null;
    let partsMissing =
      providerId === "lola-health"
        ? Math.max(0, LOLA_QUARTERS - runs.length)
        : 0;
    for (const run of runs) {
      const listed = Array.isArray(run.review_items)
        ? run.review_items
            .map((item, index) => toDifference(item, run, index))
            .filter((item): item is BiomarkerDifference => item !== null)
        : [];
      differences.push(...listed);
      if (!isObject(run.biomarker_check)) {
        partsMissing += 1;
        continue;
      }
      const check = run.biomarker_check;
      for (const key of Object.keys(total) as (keyof typeof total)[])
        total[key] += toCount(check[key]) ?? 0;
      differencesNotListed += Math.max(
        0,
        (toCount(check["differ"]) ?? 0) - listed.length,
      );
      unreadable.push(...toUnreadable(check["unreadable_tests"], providerId));
      if (run.finished_at && (!checkedAt || run.finished_at < checkedAt))
        checkedAt = run.finished_at;
    }
    return {
      providerId,
      state: checkedAt
        ? "compared"
        : NO_COMPARISON_IN_SYNC.has(providerId)
          ? "no_comparison_in_sync"
          : "not_compared",
      checkedAt,
      ...total,
      partsMissing: checkedAt ? partsMissing : 0,
    };
  });

  return { providers, differences, differencesNotListed, unreadable };
}

const spelling = (name: string): string =>
  name.replace(/\s+/g, " ").trim().toLowerCase();

/** Names in `list` that `other` does not hold under the same spelling. */
export function onlyIn(
  list: readonly string[],
  other: readonly string[],
): ReadonlySet<string> {
  const known = new Set(other.map(spelling));
  return new Set(list.filter((name) => !known.has(spelling(name))));
}
