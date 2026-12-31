// Review items are differences a person may want to look at (a provider
// stating one biomarker count while its page lists another, or a stored list
// the run replaced). They are not failures: the run still
// counts as a success, so they live in scrape_runs.metadata, never in errors.
//
// Crux Control's Biomarker audit tab reads this structure. Every field added
// after the first version (url, message) is optional, so older rows stay
// readable. Change it only together with that tab.

import {
  type BiomarkerNames,
  compareBiomarkerLists,
} from "./biomarker-names.ts";
import { readMarkerEntries } from "./normaliseBiomarkers.ts";

export const MAX_REVIEW_ITEMS = 50;
/** Names stored per list. The counts beside them stay exact. */
const MAX_LISTED_NAMES = 200;
/** Names quoted in a message; the full lists sit beside it. */
const MAX_QUOTED_NAMES = 6;

export type ReviewKind =
  "biomarkers" | "stock" | "listing" | "price" | "category";

export interface ReviewItem {
  message: string;
  /** The provider's page. */
  url?: string;
  kind?: ReviewKind;
  /** provider_tests.id */
  test_id?: string;
  test_name?: string;
  /** Only on kind "biomarkers": the list we hold and show. */
  stored?: string[];
  /** The list on the provider's page, or null when it states only a number. */
  provider?: string[] | null;
  stored_count?: number;
  provider_count?: number | null;
}

export class ReviewItems {
  private readonly items: ReviewItem[] = [];
  private total = 0;

  add(item: ReviewItem | string): void {
    this.total++;
    if (this.items.length < MAX_REVIEW_ITEMS)
      this.items.push(typeof item === "string" ? { message: item } : item);
  }

  get count(): number {
    return this.total;
  }

  /** Merge into scrape_runs.metadata: at most 50 items plus the full count. */
  metadata(): { review_items: ReviewItem[]; review_count: number } {
    return { review_items: [...this.items], review_count: this.total };
  }
}

/** What a provider says beside its number. No word means the number is exact. */
export type CountQualifier = "up to" | "over" | "at least";

/** What a provider publishes about one test's biomarkers. */
export interface PublishedMarkers {
  /** The itemised list, or null when the page names none we can read. */
  list: readonly string[] | null;
  /** The number the provider states, when it states one. */
  count: number | null;
  /** "up to" or "over", when the provider says it beside that number. */
  qualifier?: CountQualifier | null;
  /** Why there is no list. */
  reason: string;
  /**
   * The provider's own list was read and holds group headings only, or its
   * page gives a number and no names. A stored list is then not the provider's.
   */
  namesNone?: boolean;
  /** The list is our reading of the product's title, never a published list. */
  fromTitle?: boolean;
}

export interface ComparedTest {
  id: string;
  test_name: string;
  url: string | null;
  biomarkers_list: unknown;
  biomarker_count?: number | null;
  biomarker_count_qualifier?: unknown;
}

export interface UnreadableTest {
  test_id: string;
  test_name: string;
  url: string | null;
  reason: string;
}

/** scrape_runs.metadata.biomarker_check: how one run's comparison went. */
export interface BiomarkerCheck {
  /** Which part of the provider's catalogue this run read, from 1. */
  part: number;
  /** match + differ. */
  compared: number;
  match: number;
  differ: number;
  /** Not compared: page not read, or no list published that we can read. */
  unreadable: number;
  /** Stored list was empty and this run filled it. Not counted as compared. */
  filled: number;
  /** Of `match`: our list differed and now is the provider's. */
  replaced: number;
  unreadable_tests: UnreadableTest[];
}

/** The columns to write so that the test holds what the provider publishes. */
export interface MarkerColumns {
  biomarkers_list?: string[] | null;
  biomarker_count?: number | null;
  biomarker_count_qualifier?: CountQualifier | null;
  biomarkers_not_stated?: boolean;
}

export interface CompareResult {
  outcome:
    | "match"
    /** They differ and nothing the provider published settles it. */
    | "differ"
    | "unreadable"
    /** The stored list was empty. */
    | "fill"
    /** The provider's list takes the place of ours. */
    | "replace"
    /** Our list is not the provider's, and it names none. */
    | "clear";
  /** Empty when the stored list and count stand. */
  columns: MarkerColumns;
}

/** The stored list as plain labels: [] for null or anything unexpected. */
export function storedMarkers(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (label): label is string =>
          typeof label === "string" && label.trim() !== "",
      )
    : [];
}

const quoted = (names: readonly string[]): string =>
  names.length > MAX_QUOTED_NAMES
    ? `${names.slice(0, MAX_QUOTED_NAMES).join(", ")} and ${names.length - MAX_QUOTED_NAMES} more`
    : names.join(", ");

/**
 * Compares every stored list with what the provider publishes, records the
 * result and says what to write. A list the provider publishes takes the place
 * of a stored one that names other markers, so a corrected reader corrects the
 * rows on its next run. Other words for the same markers change nothing: the
 * stored words are the ones our library knows. The count is the number the
 * provider states, and never below the names we show. Nothing is padded.
 */
export class BiomarkerComparison {
  private match = 0;
  private differ = 0;
  private filled = 0;
  private replaced = 0;
  private unreadableTotal = 0;
  private readonly unreadable: UnreadableTest[] = [];

  constructor(
    private readonly review: ReviewItems,
    /** Null when the library could not be read: nothing is then compared. */
    private readonly names: BiomarkerNames | null,
    private readonly part = 1,
  ) {}

  /** Records a test that was not compared. Never counted as a match. */
  notCompared(
    test: Omit<ComparedTest, "biomarkers_list">,
    reason: string,
  ): void {
    this.unreadableTotal++;
    if (this.unreadable.length < MAX_REVIEW_ITEMS)
      this.unreadable.push({
        test_id: test.id,
        test_name: test.test_name,
        url: test.url,
        reason,
      });
  }

  compare(test: ComparedTest, published: PublishedMarkers): CompareResult {
    const held = readMarkerEntries(test.biomarkers_list);
    const theirs = readMarkerEntries(published.list);
    const list = theirs.names.length > 0 ? theirs.names : null;
    const count = published.count ?? theirs.stated;
    const outcome = this.judge(test, held.names, list, count, published);
    const shown =
      outcome === "fill" || outcome === "replace"
        ? (list ?? [])
        : outcome === "clear"
          ? []
          : held.names;
    const columns: MarkerColumns = {};
    const rewritten =
      outcome === "fill" ||
      outcome === "replace" ||
      outcome === "clear" ||
      held.cleaned;
    if (rewritten) {
      columns.biomarkers_list = shown.length > 0 ? shown : null;
      columns.biomarkers_not_stated = shown.length === 0;
    }
    const stored = test.biomarker_count ?? null;
    const next =
      count !== null
        ? Math.max(count, shown.length)
        : rewritten
          ? Math.max(shown.length, held.stated ?? 0) || null
          : // "0" is not something a provider states.
            stored || shown.length || null;
    if (next !== stored) columns.biomarker_count = next;
    // The word belongs to the number the provider states. Our own count of the
    // names has none, and a page that states no number leaves both alone.
    const qualifier =
      count !== null && next === count ? (published.qualifier ?? null) : null;
    if (
      (count !== null || next !== stored) &&
      qualifier !== (test.biomarker_count_qualifier ?? null)
    )
      columns.biomarker_count_qualifier = qualifier;
    return { outcome, columns };
  }

  private judge(
    test: ComparedTest,
    stored: string[],
    list: string[] | null,
    count: number | null,
    published: PublishedMarkers,
  ): CompareResult["outcome"] {
    if (stored.length === 0) {
      if (list) {
        this.filled++;
        return "fill";
      }
      this.notCompared(test, `we hold no list, and ${published.reason}`);
      return "unreadable";
    }
    if (list) {
      if (!this.names) {
        this.notCompared(test, "our biomarker library could not be read");
        return "unreadable";
      }
      const { names } = this;
      const difference = compareBiomarkerLists(stored, list, names);
      // A page can state more markers than it names ("and the 11 related
      // indices"). That many of ours may go unnamed.
      const unnamed = Math.max(0, (count ?? 0) - list.length);
      // Two names for one marker on either side leave the other list longer.
      const sameLength =
        stored.length === list.length &&
        (difference.onlyProvider.length === 0 ||
          difference.onlyStored.length === 0);
      if (
        sameLength ||
        (difference.onlyProvider.length === 0 &&
          difference.onlyStored.length <= unnamed)
      ) {
        this.match++;
        return "match";
      }
      // It may only be the provider's wording when the library knows none of
      // the names left on one side and either the same number is left on both,
      // or nothing matches at all: the page then names a panel, or itself.
      const { onlyStored, onlyProvider } = difference;
      const unknown = (left: readonly string[]) =>
        left.length > 0 && left.every((name) => names.resolve(name) === null);
      const nothingShared =
        onlyStored.length ===
        new Set(stored.map((label) => names.key(label))).size;
      const wording =
        onlyStored.length === onlyProvider.length
          ? [onlyProvider, onlyStored].find(unknown)
          : nothingShared && unknown(onlyProvider)
            ? onlyProvider
            : undefined;
      if (wording) {
        this.notCompared(
          test,
          `our biomarker library does not know the name ${quoted(wording)}`,
        );
        return "unreadable";
      }
      const details = [
        onlyStored.length ? `Only ours: ${quoted(onlyStored)}.` : "",
        onlyProvider.length ? `Only theirs: ${quoted(onlyProvider)}.` : "",
      ];
      if (published.fromTitle)
        return this.record(test, stored, list, count, details);
      this.match++;
      this.replaced++;
      this.changed(
        test,
        `Our list had ${stored.length} biomarkers and the provider's page lists ${list.length}. We now show the provider's list.`,
        details,
      );
      return "replace";
    }
    if (published.namesNone && stored.length !== count) {
      this.notCompared(test, published.reason);
      this.changed(
        test,
        `The provider does not name the biomarkers in this test, so our list of ${stored.length} was removed.`,
        [`It held: ${quoted(stored)}.`],
      );
      return "clear";
    }
    if (count === null) {
      this.notCompared(test, published.reason);
      return "unreadable";
    }
    if (count === stored.length) {
      this.match++;
      return "match";
    }
    return this.record(test, stored, null, count, []);
  }

  /** A person may want to see a list the run changed. It needs no action. */
  private changed(
    test: ComparedTest,
    message: string,
    details: readonly string[],
  ): void {
    this.review.add({
      kind: "listing",
      message: [message, ...details].filter(Boolean).join(" "),
      ...(test.url ? { url: test.url } : {}),
      test_id: test.id,
      test_name: test.test_name,
    });
  }

  private record(
    test: ComparedTest,
    stored: string[],
    provider: string[] | null,
    stated: number | null,
    details: string[],
  ): "differ" {
    this.differ++;
    const named = provider?.length ?? 0;
    const theirs = Math.max(named, stated ?? 0);
    const says =
      named === 0
        ? `states ${theirs}`
        : theirs > named
          ? `states ${theirs} and names ${named}`
          : `lists ${named}`;
    this.review.add({
      kind: "biomarkers",
      message: [
        `Our list has ${stored.length} biomarkers, the provider ${says}.`,
        ...details,
      ]
        .filter(Boolean)
        .join(" "),
      ...(test.url ? { url: test.url } : {}),
      test_id: test.id,
      test_name: test.test_name,
      stored: stored.slice(0, MAX_LISTED_NAMES),
      provider: provider?.slice(0, MAX_LISTED_NAMES) ?? null,
      stored_count: stored.length,
      provider_count: theirs,
    });
    return "differ";
  }

  /** Merge into scrape_runs.metadata. */
  metadata(): { biomarker_check: BiomarkerCheck } {
    return {
      biomarker_check: {
        part: this.part,
        compared: this.match + this.differ,
        match: this.match,
        differ: this.differ,
        unreadable: this.unreadableTotal,
        filled: this.filled,
        replaced: this.replaced,
        unreadable_tests: [...this.unreadable],
      },
    };
  }
}
