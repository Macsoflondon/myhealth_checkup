import type { ReactNode } from "react";
import { groupByMatch, type SearchMatch } from "@/lib/search-match";

/** Each heading's words before and after the visitor's own. */
const HEADINGS: Record<SearchMatch, [before: string, after: string]> = {
  provider: ["Tests from a provider named", ""],
  name: ["Tests with", "in the name"],
  measures: ["Tests that list", "among what they measure"],
  mentions: ["Tests with", "in the description or category"],
};

/**
 * Search results under the reason each was found, so a general panel in a
 * search for one biomarker says why it is there. Rows with no reason (a list,
 * or a search sorted by price) stand in one grid with no heading.
 */
export function SearchResultGroups<T>({
  words,
  rows,
  matchOf,
  gridClassName,
  renderRow,
}: {
  words: string;
  rows: readonly T[];
  matchOf: (row: T) => SearchMatch | undefined;
  gridClassName: string;
  renderRow: (row: T) => ReactNode;
}) {
  return groupByMatch(rows, matchOf).map(({ match, rows: found }) => (
    <div key={match ?? "all"} className={match ? "mb-10 last:mb-0" : undefined}>
      {match && (
        <h3 className="mb-4 break-words font-heading text-base font-bold text-brand-navy">
          {HEADINGS[match][0]} &ldquo;
          {/* The visitor's own words: never sent for translation. */}
          <span data-no-translate="true">{words}</span>&rdquo;
          {HEADINGS[match][1] && ` ${HEADINGS[match][1]}`}
        </h3>
      )}
      <div className={gridClassName}>{found.map(renderRow)}</div>
    </div>
  ));
}
