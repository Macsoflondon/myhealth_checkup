// Decides whether two biomarker labels name the same marker, using the
// platform's own library (biomarker_hub: names, synonyms, abbreviations).
// A provider writes "Total testosterone" where our list says "Testosterone",
// so comparing the text alone would report differences that are not there.
//
// The rules and their order mirror refresh_provider_test_biomarkers_impl(),
// which links the same labels to the library in the database. The library is
// only read here. It is locked, and nothing may write to it.
//
// Imports nothing, so Deno and Vitest both load it.

/** The columns of biomarker_hub the comparison reads. */
export interface HubRow {
  id: string;
  name: string | null;
  abbreviation: string | null;
  synonyms: string[] | null;
  status: string | null;
  canonical_id: string | null;
}

/** Labels too general to identify a marker, as in the database function. */
const GENERAL_WORDS: ReadonlySet<string> = new Set([
  "total",
  "free",
  "ratio",
  "level",
  "levels",
  "profile",
  "panel",
  "screen",
  "test",
  "count",
  "other",
  "index",
]);

/**
 * "F-35 Potato": the code is the laboratory's reference for the allergen.
 * Only the letters of the allergen groups, so "B-12" is never one.
 */
const ALLERGEN_CODE = /^[defghikmtw]-\d{2,3}\s+(?=[a-z]{3})/i;

interface Entry {
  id: string;
  /** 1 when the key came from a row merged into another. */
  alias: 0 | 1;
}

const lowered = (text: string): string => text.trim().toLowerCase();
const stem = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .slice(0, 4);

export class BiomarkerNames {
  private readonly byName = new Map<string, Entry>();
  private readonly bySynonym = new Map<string, Entry>();
  private readonly byAbbreviation = new Map<string, Entry>();
  /** Allergens by name alone: the library holds some with their code. */
  private readonly byAllergen = new Map<string, Entry>();
  private readonly stems = new Map<string, Set<string>>();

  constructor(rows: readonly HubRow[]) {
    for (const row of rows) {
      const merged = row.status === "duplicate";
      if (merged && !row.canonical_id) continue;
      const entry: Entry = {
        id: merged && row.canonical_id ? row.canonical_id : row.id,
        alias: merged ? 1 : 0,
      };
      this.add(this.byName, row.name, entry);
      for (const synonym of row.synonyms ?? [])
        this.add(this.bySynonym, synonym, entry);
      this.add(this.byAbbreviation, row.abbreviation, entry);
      for (const name of [row.name, ...(row.synonyms ?? [])])
        if (name && ALLERGEN_CODE.test(name))
          this.add(this.byAllergen, name.replace(ALLERGEN_CODE, ""), entry);
    }
  }

  get size(): number {
    return this.byName.size;
  }

  private add(
    index: Map<string, Entry>,
    raw: string | null,
    entry: Entry,
  ): void {
    const key = lowered(raw ?? "");
    if (!key || GENERAL_WORDS.has(key)) return;
    const start = stem(key);
    const known = this.stems.get(entry.id) ?? new Set<string>();
    known.add(start);
    this.stems.set(entry.id, known);
    const held = index.get(key);
    // An active row wins over a merged one, then the lowest id, as in SQL.
    if (
      !held ||
      entry.alias < held.alias ||
      (entry.alias === held.alias && entry.id < held.id)
    )
      index.set(key, entry);
  }

  /** The library id a label stands for, or null when the library has no such name. */
  resolve(label: string): string | null {
    const text = lowered(label);
    if (!text) return null;
    const unmarked = label
      .replace(/^#{1,6}\s*/, "")
      .trim()
      .replace(/^\*+|\*+$/g, "")
      .trim()
      .toLowerCase();
    const beforeBracket = lowered(label.replace(/\s*\([^)]*\)\s*$/, ""));
    const inBracket = lowered(/\(([^)]+)\)$/.exec(label.trim())?.[1] ?? "");
    const direct =
      this.byName.get(text) ??
      this.bySynonym.get(text) ??
      this.byAbbreviation.get(text) ??
      this.byName.get(unmarked) ??
      this.byAbbreviation.get(unmarked) ??
      (beforeBracket !== text
        ? (this.byName.get(beforeBracket) ?? this.bySynonym.get(beforeBracket))
        : undefined);
    if (direct) return direct.id;
    if (!inBracket) return null;
    for (const index of [this.byAbbreviation, this.byName]) {
      const entry = index.get(inBracket);
      // A short abbreviation needs a second signal: the words before the
      // bracket must start like one of that marker's own names.
      if (
        entry &&
        (inBracket.length > 3 ||
          (stem(beforeBracket).length === 4 &&
            this.stems.get(entry.id)?.has(stem(beforeBracket))))
      )
        return entry.id;
    }
    return null;
  }

  /** "Total cholesterol to HDL ratio" is "Total Cholesterol : HDL Ratio". */
  private resolveRatio(label: string): string | null {
    const parts = /^(.+?)\s*(?:\bto\b|:|\/)\s*(.+?)\s+ratio$/i.exec(
      label.trim(),
    );
    if (!parts) return null;
    for (const joint of [" : ", ":", "/", " to "]) {
      const id = this.resolve(`${parts[1]}${joint}${parts[2]} ratio`);
      if (id) return id;
    }
    return null;
  }

  /** A comparable key: the library id, or the plain words when unknown. */
  key(label: string): string {
    const name = label.trim().replace(ALLERGEN_CODE, "");
    return (
      this.resolve(label) ??
      this.resolveRatio(label) ??
      this.resolve(name) ??
      this.byAllergen.get(lowered(name))?.id ??
      `text:${plainWords(name)}`
    );
  }
}

/** Letters and digits only, British spelling, so punctuation never differs. */
function plainWords(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9α-ω%]+/g, " ")
    .replace(/\boestro/g, "estro")
    .replace(/haem/g, "hem")
    .trim();
}

export interface ListDifference {
  same: boolean;
  /** Labels only we hold, as stored. */
  onlyStored: string[];
  /** Labels only the provider lists, as written on its page. */
  onlyProvider: string[];
}

/** Compares two lists as sets of markers, ignoring order and wording. */
export function compareBiomarkerLists(
  stored: readonly string[],
  provider: readonly string[],
  names: BiomarkerNames,
): ListDifference {
  const ours = new Map(stored.map((label) => [names.key(label), label]));
  const theirs = new Map(provider.map((label) => [names.key(label), label]));
  const onlyStored = [...ours]
    .filter(([key]) => !theirs.has(key))
    .map(([, label]) => label);
  const onlyProvider = [...theirs]
    .filter(([key]) => !ours.has(key))
    .map(([, label]) => label);
  return {
    same: onlyStored.length === 0 && onlyProvider.length === 0,
    onlyStored,
    onlyProvider,
  };
}

/** The part of a supabase-js query this module uses. */
interface HubQuery {
  select(columns: string): {
    order(column: string): {
      range(
        from: number,
        to: number,
      ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
}

/** PostgREST returns at most 1,000 rows a request, so the library is paged. */
const PAGE = 1000;

/**
 * Reads the library. Returns null when it cannot be read, so the caller
 * records "not compared" and never a false difference.
 */
export async function loadBiomarkerNames(db: {
  from(table: string): unknown;
}): Promise<BiomarkerNames | null> {
  const rows: HubRow[] = [];
  try {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await (db.from("biomarker_hub") as HubQuery)
        .select("id, name, abbreviation, synonyms, status, canonical_id")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error || !Array.isArray(data)) return null;
      rows.push(...(data as HubRow[]));
      if (data.length < PAGE) break;
    }
  } catch {
    return null;
  }
  return rows.length > 0 ? new BiomarkerNames(rows) : null;
}
