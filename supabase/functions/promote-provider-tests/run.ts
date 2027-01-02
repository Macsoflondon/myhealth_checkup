// Carries out one promotion run and says honestly how it went.

import {
  planPromotion,
  type Listing,
  type MarkerNames,
  type MappingDetails,
  type MappingWrite,
  type NewMaster,
  type ReplacedMapping,
  type SkippedTest,
  type StoredMapping,
  type StoredMaster,
} from "./plan.ts";

/** What the run needs from the database. Every write resolves to an error message or null. */
export interface PromotionStore {
  listings: () => Promise<Listing[]>;
  masters: () => Promise<StoredMaster[]>;
  mappings: () => Promise<StoredMapping[]>;
  /** The biomarker library's names, or null when it cannot be read. */
  names: () => Promise<MarkerNames | null>;
  insertMasters: (rows: NewMaster[]) => Promise<string | null>;
  upsertMappings: (rows: MappingWrite[]) => Promise<string | null>;
  /** Copies collection and review details onto the mapping of one master. */
  moveDetails: (
    to: ReplacedMapping["by"],
    details: MappingDetails,
  ) => Promise<string | null>;
  retireMappings: (ids: string[]) => Promise<string | null>;
  setMasterCategory: (
    ids: string[],
    category: string,
  ) => Promise<string | null>;
  setMasterBiomarkers: (
    id: string,
    biomarkers: string[],
  ) => Promise<string | null>;
  /** Best effort: a failed log never changes the outcome. */
  log: (outcome: PromotionOutcome) => Promise<void>;
}

/** The run's own row in scrape_run_log, which also keeps a second run out. */
export interface PromotionRunRow {
  /** False when another run is working. */
  begin: () => Promise<boolean>;
  /** The run stopped before it had an outcome. */
  fail: () => Promise<void>;
}

/** One run, or null when another is working. A run that stops says so in its row. */
export async function runAlone<T>(
  row: PromotionRunRow,
  run: () => Promise<T>,
): Promise<T | null> {
  if (!(await row.begin())) return null;
  try {
    return await run();
  } catch (error) {
    await row.fail().catch(() => {});
    throw error;
  }
}

export interface PromotionOutcome {
  /** True only when every listed test is mapped and nothing failed. */
  success: boolean;
  processed: number;
  mapped: number;
  master_created: number;
  mappings_upserted: number;
  mappings_added: number;
  mappings_changed: number;
  mappings_retired: number;
  masters_recategorised: number;
  /** Masters given the biomarkers their listed tests share now. */
  masters_relisted: number;
  skipped: number;
  /** Number of skipped tests per reason. */
  skipped_reasons: Record<string, number>;
  /** The first 50 skipped tests. */
  skipped_tests: SkippedTest[];
  error_count: number;
  /** The first 20 failures. */
  errors: { id: string; msg: string }[];
  /** Present when something failed or was left out. */
  error?: string;
}

const BATCH = 200;

const batches = <T>(rows: readonly T[], size = BATCH): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
};

/**
 * Writes in batches. When a batch is refused its rows are tried one by one, so
 * one bad row cannot hold back the rest. Returns the rows that were written.
 */
async function writeAll<T>(
  rows: readonly T[],
  write: (rows: T[]) => Promise<string | null>,
  failed: (row: T, message: string) => void,
): Promise<T[]> {
  const written: T[] = [];
  for (const batch of batches(rows)) {
    if ((await write(batch)) === null) {
      written.push(...batch);
      continue;
    }
    for (const row of batch) {
      const message = await write([row]);
      if (message === null) written.push(row);
      else failed(row, message);
    }
  }
  return written;
}

export async function runPromotion(
  store: PromotionStore,
  options: { provider?: string; newId?: () => string } = {},
): Promise<PromotionOutcome> {
  // All three lists are read in full. Matching against part of them is what
  // made duplicate masters in August 2026, so a failed read ends the run.
  const [listings, masters, mappings, names] = await Promise.all([
    store.listings(),
    store.masters(),
    store.mappings(),
    store.names(),
  ]);
  const plan = planPromotion({
    listings,
    masters,
    mappings,
    names,
    provider: options.provider,
    newId: options.newId ?? (() => crypto.randomUUID()),
  });

  const errors: { id: string; msg: string }[] = [];
  const created = await writeAll(
    plan.newMasters,
    store.insertMasters,
    (row, msg) =>
      errors.push({ id: row.id, msg: `master ${row.test_name}: ${msg}` }),
  );
  const missing = new Set(plan.newMasters.map((m) => m.id));
  for (const master of created) missing.delete(master.id);
  const written = await writeAll(
    plan.mappings.filter((m) => !missing.has(m.test_master_id)),
    store.upsertMappings,
    (row, msg) =>
      errors.push({
        id: row.provider_test_uuid,
        msg: `mapping ${row.provider_test_name}: ${msg}`,
      }),
  );

  // A replaced mapping is retired only after the one that takes its place is
  // written and holds its details. Until then it is the test's mapping.
  const key = (m: ReplacedMapping["by"]) =>
    `${m.provider_id}/${m.test_master_id}`;
  const inPlace = new Set(written.map(key));
  const retiring = [...plan.retired];
  for (const old of plan.replaced) {
    if (!inPlace.has(key(old.by))) continue;
    const msg = old.details
      ? await store.moveDetails(old.by, old.details)
      : null;
    if (msg) errors.push({ id: old.id, msg: `moving mapping details: ${msg}` });
    else retiring.push(old.id);
  }

  let retired = 0;
  for (const ids of batches(retiring)) {
    const msg = await store.retireMappings(ids);
    if (msg) errors.push({ id: ids[0]!, msg: `retiring mappings: ${msg}` });
    else retired += ids.length;
  }
  let recategorised = 0;
  const byCategory = new Map<string, string[]>();
  for (const { id, category } of plan.recategorised)
    byCategory.set(category, [...(byCategory.get(category) ?? []), id]);
  for (const [category, all] of byCategory)
    for (const ids of batches(all)) {
      const msg = await store.setMasterCategory(ids, category);
      if (msg) errors.push({ id: ids[0]!, msg: `master category: ${msg}` });
      else recategorised += ids.length;
    }

  let relisted = 0;
  for (const { id, biomarkers } of plan.relisted) {
    const msg = await store.setMasterBiomarkers(id, biomarkers);
    if (msg) errors.push({ id, msg: `master biomarkers: ${msg}` });
    else relisted++;
  }

  const reasons: Record<string, number> = {};
  for (const { reason } of plan.skipped)
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  const unmapped = plan.processed - written.length;
  const problems = [
    ...(unmapped > 0
      ? [`${unmapped} of ${plan.processed} listed tests are not mapped.`]
      : []),
    ...(errors.length > 0
      ? [`${errors.length} ${errors.length === 1 ? "write" : "writes"} failed.`]
      : []),
    ...(names === null
      ? [
          "The biomarker library could not be read, so no master test's list was refreshed.",
        ]
      : []),
    ...(plan.processed === 0 ? ["No listed test was found."] : []),
  ];
  const outcome: PromotionOutcome = {
    success: problems.length === 0,
    processed: plan.processed,
    mapped: written.length,
    master_created: created.length,
    mappings_upserted: written.length,
    mappings_added: plan.added,
    mappings_changed: plan.changed,
    mappings_retired: retired,
    masters_recategorised: recategorised,
    masters_relisted: relisted,
    skipped: plan.skipped.length,
    skipped_reasons: reasons,
    skipped_tests: plan.skipped.slice(0, 50),
    error_count: errors.length,
    errors: errors.slice(0, 20),
    ...(problems.length > 0 ? { error: problems.join(" ") } : {}),
  };
  await store.log(outcome).catch(() => {});
  return outcome;
}
