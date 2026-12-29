// Review items are differences a person may want to look at (a provider
// stating one biomarker count while its page lists another, or a page list
// that differs from the stored list). They are not failures: the run still
// counts as a success, so they live in scrape_runs.metadata, never in errors.
//
// Crux Control's Biomarker audit tab reads this structure. Every field added
// after the first version (url, message) is optional, so older rows stay
// readable. Change it only together with that tab.

import {
  type BiomarkerNames,
  compareBiomarkerLists,
} from "./biomarker-names.ts";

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

/** What a provider publishes about one test's biomarkers. */
export interface PublishedMarkers {
  /** The itemised list, or null when the page names none we can read. */
  list: readonly string[] | null;
  /** The number the provider states, when it states one. */
  count: number | null;
  /** Why there is no list. */
  reason: string;
}

export interface ComparedTest {
  id: string;
  test_name: string;
  url: string | null;
  biomarkers_list: unknown;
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
  unreadable_tests: UnreadableTest[];
}

export type CompareOutcome =
  | { outcome: "match" | "differ" | "unreadable" }
  /** The stored list is empty and the provider's can fill it. */
  | { outcome: "fill"; list: string[] };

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
 * Compares every stored list with what the provider publishes and records
 * the result. A stored list is never changed here: an empty one can be
 * filled by the caller, a different one becomes a review item.
 */
export class BiomarkerComparison {
  private match = 0;
  private differ = 0;
  private filled = 0;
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

  compare(test: ComparedTest, published: PublishedMarkers): CompareOutcome {
    const stored = storedMarkers(test.biomarkers_list);
    const list = published.list?.length ? [...published.list] : null;
    if (stored.length === 0) {
      if (list) {
        this.filled++;
        return { outcome: "fill", list };
      }
      this.notCompared(test, `we hold no list, and ${published.reason}`);
      return { outcome: "unreadable" };
    }
    if (list) {
      if (!this.names) {
        this.notCompared(test, "our biomarker library could not be read");
        return { outcome: "unreadable" };
      }
      const { names } = this;
      const difference = compareBiomarkerLists(stored, list, names);
      // A page can state more markers than it names ("and the 11 related
      // indices"). That many of ours may go unnamed.
      const unnamed = Math.max(0, (published.count ?? 0) - list.length);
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
        return { outcome: "match" };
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
        return { outcome: "unreadable" };
      }
      return this.record(test, stored, list, published.count, [
        difference.onlyStored.length
          ? `Only ours: ${quoted(difference.onlyStored)}.`
          : "",
        difference.onlyProvider.length
          ? `Only theirs: ${quoted(difference.onlyProvider)}.`
          : "",
      ]);
    }
    if (published.count === null) {
      this.notCompared(test, published.reason);
      return { outcome: "unreadable" };
    }
    if (published.count === stored.length) {
      this.match++;
      return { outcome: "match" };
    }
    return this.record(test, stored, null, published.count, []);
  }

  private record(
    test: ComparedTest,
    stored: string[],
    provider: string[] | null,
    stated: number | null,
    details: string[],
  ): CompareOutcome {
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
    return { outcome: "differ" };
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
        unreadable_tests: [...this.unreadable],
      },
    };
  }
}
