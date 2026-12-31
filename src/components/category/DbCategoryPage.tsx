import { useSearchParams } from "@/lib/router-compat";
import {
  CategoryPageLayout,
  CategoryPageLayoutProps,
} from "./CategoryPageLayout";
import { useCategoryTests } from "@/hooks/queries/useCategoryTests";
import { SubcategoryChips } from "./SubcategoryChips";
import { findSubcategory } from "@/config/subcategoryMap";
import { resolveCategoryMenuName } from "@/components/header/menuIcons";

interface Props extends Omit<CategoryPageLayoutProps, "tests"> {
  canonicalCategory: string;
}

/**
 * Database-driven wrapper around CategoryPageLayout.
 * Shows the listed tests of one canonical category, and nothing else: a
 * category with no listed test shows none. Reads ?subcategory= from the URL
 * and narrows both the query and the result set.
 */
export function DbCategoryPage({ canonicalCategory, ...rest }: Props) {
  const [params] = useSearchParams();
  const subSlug = params.get("subcategory");
  const sub = findSubcategory(canonicalCategory, subSlug);

  const { data, isPending, isError, refetch } = useCategoryTests(
    canonicalCategory,
    sub?.slug ?? null,
  );
  const tests = data ?? [];

  const layoutProps: CategoryPageLayoutProps = sub
    ? (() => {
        // Derive parent path from the provided canonicalUrl (strip host + query).
        const parentPath = (() => {
          try {
            return (
              new URL(rest.canonicalUrl).pathname.replace(/\/$/, "") || "/"
            );
          } catch {
            return rest.canonicalUrl;
          }
        })();
        const canonicalUrl = `https://myhealthcheckup.co.uk${parentPath}?subcategory=${sub.slug}`;
        const parentTitleRoot = rest.seoTitle.split("|")[0].trim();
        return {
          ...rest,
          seoTitle: `${sub.label} — ${parentTitleRoot} | YourHealth Checkup`,
          seoDescription: `Compare ${sub.label.toLowerCase()} from UK providers. ${rest.seoDescription}`,
          canonicalUrl,
          headline: sub.label,
          breadcrumbs: [
            ...rest.breadcrumbs
              .filter((b) => b.label !== sub.label)
              .map((b) =>
                b.href === undefined && b.label !== "Home"
                  ? { ...b, href: parentPath }
                  : b,
              ),
            { label: sub.label },
          ],
          tests,
        };
      })()
    : { ...rest, tests };

  return (
    <CategoryPageLayout
      {...layoutProps}
      read={{
        loading: isPending,
        failed: isError,
        retry: () => void refetch(),
      }}
      categoryAccent={resolveCategoryMenuName(canonicalCategory) ?? undefined}
      subsectionNav={
        <SubcategoryChips
          canonicalCategory={canonicalCategory}
          parentPath={(() => {
            try {
              return (
                new URL(rest.canonicalUrl).pathname.replace(/\/$/, "") || "/"
              );
            } catch {
              return rest.canonicalUrl;
            }
          })()}
          activeSlug={sub?.slug ?? null}
        />
      }
    />
  );
}
