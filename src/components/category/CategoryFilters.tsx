import { providers } from "@/constants/providers";
import { useProviderRatings } from "@/hooks/queries/useProviderRatings";

interface CategoryFiltersProps {
  sort: string;
  onSortChange: (sort: string) => void;
  resultCount: number;
}

/** The count of tests on the page and the order to show them in. */
export function CategoryFilters({
  sort,
  onSortChange,
  resultCount,
}: CategoryFiltersProps) {
  // With no rating recent enough to show, that order would change nothing.
  const { getRating } = useProviderRatings();
  const hasRatings = providers.some(({ id }) => getRating(id) !== null);
  return (
    <div className="mb-5">
      {/* Sort + result count row */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="min-w-0 text-xs font-semibold text-brand-turquoise-text">
          {resultCount} test{resultCount !== 1 ? "s" : ""} found
        </div>

        <select
          aria-label="Sort tests"
          value={sort}
          onChange={(e) => onSortChange(e.target.value)}
          className="min-h-11 max-w-full rounded-lg px-3 py-2 text-base sm:text-sm font-semibold cursor-pointer outline-hidden border-2 border-brand-turquoise bg-background text-brand-turquoise-text"
        >
          <option value="popular">Most popular</option>
          {hasRatings && <option value="rating">Highest rated</option>}
          <option value="price-asc">Price: Low → High</option>
          <option value="price-desc">Price: High → Low</option>
          <option value="biomarkers">Most biomarkers</option>
          <option value="turnaround">Fastest results</option>
        </select>
      </div>
    </div>
  );
}
