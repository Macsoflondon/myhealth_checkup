import { countLabel } from "@/lib/count-label";
import { statesACount } from "@/lib/count-wording";
import { describeSampleType } from "@/lib/sampleType";

/**
 * Shared "real row data first" resolvers for provider_tests rows.
 *
 * Provider-level constants are only a last resort: whenever the scraped row
 * states a real value for that specific test, that value wins. Nothing here
 * invents or estimates data the database does not hold.
 */

export interface TurnaroundRowFields {
  turnaround_days_text?: string | null;
}

export interface CollectionRowFields {
  collection_method?: string | null;
  sample_type?: string | null;
}

/**
 * Scraped turnaround text sometimes carries markdown link debris, e.g.
 * "Results in 2 Working Days](https://provider.example/test". Strip anything
 * from the first markdown link tail or bare URL onwards, plus trailing
 * punctuation, so the comparison tables never render scrape artefacts. A
 * bracket goes only when it has no partner: "2 working days (estimated)" stays.
 */
export const sanitiseTurnaroundText = (
  value: string | null | undefined,
): string | null => {
  if (!value) return null;
  const count = (text: string, mark: string) => text.split(mark).length - 1;
  let cleaned = (value.split(/\]\(|https?:\/\//)[0] ?? "").replace(
    /\([^()]*$/,
    "",
  );
  for (;;) {
    cleaned = cleaned.replace(/[\s\][(,;|-]+$/, "");
    if (!cleaned.endsWith(")") || count(cleaned, "(") >= count(cleaned, ")"))
      break;
    cleaned = cleaned.slice(0, -1);
  }
  cleaned = cleaned.trim();
  return cleaned.length > 0 ? cleaned : null;
};

/** Shown when a listing gives no time. A usual time for its provider is a guess. */
export const TURNAROUND_NOT_STATED = "Not stated";

/**
 * What the listing itself says about its results, never an estimate. It reads
 * the one column the listing carries, by the rule every card uses. Until
 * 01/01/2027 it fell back on turnaround_raw, which the cards, the hub and the
 * public API never see: three Randox tests said "24 hours" on their own page
 * and "not stated" on their card. Each sync writes both columns from one read.
 */
export const resolveTurnaround = (row: TurnaroundRowFields): string =>
  displayTurnaround(row.turnaround_days_text) ?? TURNAROUND_NOT_STATED;

/**
 * The longest time a text states, in days: "4 hours" is under a day and "1-2
 * weeks" is 14. Null when it states none. For sorting: show the words.
 */
export const turnaroundInDays = (
  value: string | null | undefined,
): number | null => {
  const text = sanitiseTurnaroundText(value);
  if (!text) return null;
  if (/\bsame[ -]day\b/i.test(text)) return 0.5;
  if (/\bnext[ -]day\b/i.test(text)) return 1;
  const longest = Number(text.match(/\d+(?:\.\d+)?/g)?.at(-1) ?? Number.NaN);
  if (!(longest > 0)) return null;
  if (/\bh(?:ou)?rs?\b/i.test(text)) return longest / 24;
  if (/\bweeks?\b/i.test(text)) return longest * 7;
  if (/\bmonths?\b/i.test(text)) return longest * 30;
  // Five working days are a week: "6 working days" is not before "7 days".
  if (/\b(?:working|business) days?\b/i.test(text)) return (longest * 7) / 5;
  return longest;
};

/** The same for a list sorted fastest first: a test with no stated time is last. */
export const turnaroundSortDays = (value: string | null | undefined): number =>
  turnaroundInDays(value) ?? Number.MAX_SAFE_INTEGER;

/**
 * Remove fee wording such as "(phlebotomy fee £21)" from collection text.
 * Fees come from provider_collection_fee_rules and are shown in their own
 * row, so a stale amount baked into scraped text must never be displayed.
 */
export const stripCollectionFeeText = (
  value: string | null | undefined,
): string => {
  if (!value) return "";
  return value
    .replace(/\s*\([^)]*\bfees?\b[^)]*\)/gi, "")
    .replace(/\s*[,;:\u2014\u2013-]+\s*$/, "")
    .trim();
};

export interface ParsedCollection {
  homeKit: boolean;
  clinic: boolean;
  label: string;
}

/**
 * Classify collection text. The bare word "blood" never implies a clinic or
 * venous draw; capillary/QuickDraw, nail, saliva, stool and urine kits are
 * home collection routes.
 */
export const parseCollection = (collection: string): ParsedCollection => {
  const cleaned = stripCollectionFeeText(collection);
  const s = cleaned.toLowerCase();
  const info = describeSampleType(s);
  const homeKit =
    /finger-?prick|home kit|at-?home/.test(s) ||
    (info.isHomeCollectable && !/clinic/.test(s));
  const clinic =
    /venous|clinic|phlebotom|blood draw/.test(s) && !/\bno venous\b/.test(s);
  let label = cleaned || "\u2014";
  if (homeKit && clinic) label = "At-home kit & venous draw";
  else if (homeKit) label = "At-home kit";
  else if (clinic) label = "Venous draw";
  return { homeKit, clinic, label };
};

const isPlainBlood = (value: string): boolean =>
  /^(whole\s+)?blood(\s+sample)?$/i.test(value);

/** What a card or table says when the row states no way to give a sample. */
export const COLLECTION_NOT_STATED = "Not stated";

/**
 * How the sample is given, from the test's own row. A row that states nothing
 * reads "Not stated": until 31/12/2026 a typed line per provider filled the
 * gap ("Venous (clinic)" for Goodbody Clinic, where 29 of 67 listed tests are
 * home kits), and "Varies" for a provider with no line.
 */
export const resolveCollection = (row: CollectionRowFields): string => {
  const method = stripCollectionFeeText(row.collection_method);
  if (method) return isPlainBlood(method) ? "Blood sample" : method;
  const sample = stripCollectionFeeText(row.sample_type);
  if (sample) {
    if (isPlainBlood(sample)) return "Blood sample";
    return describeSampleType(sample).label ?? sample;
  }
  return COLLECTION_NOT_STATED;
};

export interface BiomarkerCountRowFields {
  /** The number the provider states. */
  biomarker_count?: number | null;
  biomarkers_list?: unknown;
  /**
   * The words the listing gives in place of the bare number: the provider's
   * own (countWording), or the listing's for a list that names a panel
   * (panel_label, which is panelWording below).
   */
  count_label?: string | null;
}

/**
 * Turnaround text fit for display. Some provider feeds captured fragments such
 * as "results" with no actual timeframe; showing those is worse than showing
 * nothing, so we only return text that states a real period.
 */
export const displayTurnaround = (
  value: string | null | undefined,
): string | null => {
  const cleaned = sanitiseTurnaroundText(value);
  if (!cleaned) return null;
  if (/\d/.test(cleaned)) return cleaned;
  if (/\b(same|next)[\s-]+day\b/i.test(cleaned)) return cleaned;
  return null;
};

/**
 * True when a biomarker list entry names a whole panel (for example "Full
 * Blood Count (FBC) + Differential" or "Liver Profile") rather than a single
 * marker. Such entries must not be counted as one biomarker.
 *
 * The listing applies the same rule in the database (private.is_panel_entry),
 * so a card can say it before the names load. Both answer the cases in
 * __tests__/fixtures/panel-wording.json: change the two together.
 */
export const isPanelEntry = (name: string): boolean => {
  const n = name.trim();
  if (!n) return false;
  if (/\b(full blood count|complete blood count|fbc)\b/i.test(n)) return true;
  // An entry that counts what is inside it: "20 Individual Allergens", "22
  // other high-risk HPV types", "Allergen macroarray panel — 300 components".
  if (/^\d+\s+(?:[\w-]+\s+){0,4}(?:allergens|types)$/i.test(n)) return true;
  if (/\bpanel\b.*\b\d+ components\b/i.test(n)) return true;
  // The entry itself must be a panel name ("Liver Profile", "UK allergy
  // panel"), not a longer phrase that merely contains the word, so reject
  // clauses joined by separators or connecting words.
  const core = n.replace(/\s*\([^)]*\)\s*$/, "");
  // Some panels are numbered: "Allergy profile 4".
  if (!/\b(profile|panel)(?:\s+\d+)?$/i.test(core)) return false;
  if (
    /[+,;:/]|\s[-–—]\s|\b(and|with|of|for|from|in|including|via)\b/i.test(core)
  )
    return false;
  return core.split(/\s+/).length <= 5;
};

const listEntries = (list: unknown): string[] => {
  if (!Array.isArray(list)) return [];
  return list
    .map((item: unknown) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && "value" in item) {
        const v = (item as { value: unknown }).value;
        return typeof v === "string" ? v.trim() : "";
      }
      return "";
    })
    .filter((v) => v.length > 0);
};

/**
 * The words for a list that names a panel nobody has itemised, or null. A
 * number above the entries counts what is inside the panels, so such a test
 * keeps its number. The listing gives the same words as panel_label
 * (private.listed_panel_label), for the surfaces that hold no list.
 */
export const panelWording = (
  row: Pick<BiomarkerCountRowFields, "biomarker_count" | "biomarkers_list">,
): string | null => {
  const entries = listEntries(row.biomarkers_list);
  const panels = entries.filter(isPanelEntry).length;
  if (panels === 0 || (row.biomarker_count ?? 0) > entries.length) return null;
  if (entries.length <= 3) return entries.join(" + ");
  return `${entries.length} tests listed, including ${panels} ${panels === 1 ? "panel" : "panels"}`;
};

/** The listing's sentence for such a list, whatever numbers it holds. */
export const LISTED_WORDS = /^\d+ tests listed, including \d+ panels?$/;

/**
 * The one set of words for a test whose list names a panel, or null for every
 * other test. Names in a row are given in the listing's order, so a surface
 * that has read them says the same as one that has not. A counted sentence is
 * worked out from the names when they are held.
 */
export const panelText = (row: BiomarkerCountRowFields): string | null => {
  const words = row.count_label;
  if (words && statesACount(words)) return null;
  const own = panelWording(row);
  return own && (!words || listEntries(row.biomarkers_list).length > 3)
    ? own
    : words || null;
};

/**
 * Biomarker count and display label. The count is the number the provider
 * states, in its own words where it has some ("Up to 150 biomarkers", "200
 * foods and drinks"), and never the length of the list we hold: a page can
 * count more than it names. Names without a stated number are called names
 * ("3 biomarkers named") and give no count. When any listed entry is a panel
 * the provider has not itemised, the count is null and the label is the
 * provider's own entries, so a panel never shows as a bare number.
 */
export const describeBiomarkers = (
  row: BiomarkerCountRowFields,
): { count: number | null; label: string } => {
  const entries = listEntries(row.biomarkers_list);
  const stated =
    row.biomarker_count != null && row.biomarker_count > 0
      ? // The syncs never store a number below the names they store.
        Math.max(row.biomarker_count, entries.length)
      : null;
  const panel = panelText(row);
  if (panel) return { count: null, label: panel };
  if (row.count_label) return { count: stated, label: row.count_label };
  if (stated !== null)
    return { count: stated, label: countLabel(stated, "biomarker") };
  return {
    count: null,
    label:
      entries.length > 0
        ? `${countLabel(entries.length, "biomarker")} named`
        : "Not stated by provider",
  };
};

/**
 * The number of biomarkers the test's own page states, for its text and its
 * structured data: the provider's number, never below the names listed. Null
 * when nothing is stated, or when an entry is a panel nobody has itemised.
 */
export const statedBiomarkerCount = (
  row: BiomarkerCountRowFields,
): number | null => describeBiomarkers(row).count;
