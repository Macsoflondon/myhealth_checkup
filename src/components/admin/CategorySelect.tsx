import type { CategoryPage } from "@/api/supabase/categoryRules.api";

/** Shared by every query that reads tests waiting for a page. */
export const CATEGORY_REVIEW_KEY = ["category-review"] as const;

interface CategorySelectProps {
  pages: CategoryPage[];
  value: string;
  onChange: (slug: string) => void;
  /** Read out by screen readers. */
  label: string;
  disabled?: boolean;
}

/** The pages a test can be on, from the category_pages table. */
export function CategorySelect({
  pages,
  value,
  onChange,
  label,
  disabled,
}: CategorySelectProps) {
  return (
    <select
      aria-label={label}
      className="h-9 min-w-44 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="" disabled>
        Choose a page
      </option>
      {pages.map((page) => (
        <option key={page.slug} value={page.slug}>
          {page.label}
        </option>
      ))}
    </select>
  );
}
