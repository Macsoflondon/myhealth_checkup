import { render } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub(() => ({ data: [], error: null })).from,
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
  },
}));

import {
  UniversalTestCard,
  UniversalTestDetailModal,
} from "@/components/cards/UniversalTestCard";
import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import { EducationalProviderDetails } from "@/components/compare/educational-provider-details";
import { ProviderComparisonTable } from "@/components/compare/ProviderComparisonTable";
import { TestProviderPriceTable } from "@/components/compare/TestProviderPriceTable";
import ProviderTestDetailTemplate, {
  type ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { mapProviderTestRow } from "@/lib/categoryTestMapper";
import { countLabel } from "@/lib/count-label";
import {
  resolveTurnaround,
  statedBiomarkerCount,
} from "@/lib/resolve-test-fields";
import { buildTestSchema } from "@/lib/seo/structured-data";
import { toUnifiedCardProps } from "@/lib/unifiedCardAdapter";
import {
  fromCategoryTestItem,
  fromProviderTest,
  fromSearchRow,
} from "@/lib/universalTestAdapter";
import { TestDataTransformer } from "@/services/transformers/testDataTransformer";
import { HARD_ROWS, MEASURED, type ListedRow } from "@/test/hard-rows";
import { TestProviders } from "@/test/test-providers";

/** Every surface that shows a test, given one listed row. */
const SURFACES: Record<string, (row: ListedRow) => ReactElement | null> = {
  "search card": (row) => (
    <UniversalTestCard test={fromSearchRow(row as never)} />
  ),
  "provider page card": (row) => (
    <UnifiedTestCard
      {...toUnifiedCardProps(row as never, { provider: "Clinilabs" })}
    />
  ),
  "category page card": (row) => (
    <UniversalTestCard
      test={fromCategoryTestItem(mapProviderTestRow(row as never, "#22c0d4"))}
    />
  ),
  "test dialog": (row) => (
    <UniversalTestDetailModal
      test={fromProviderTest(row as never)}
      onClose={() => undefined}
    />
  ),
  "test page": (row) => (
    <ProviderTestDetailTemplate
      test={row as unknown as ProviderTestData}
      providerConfig={getProviderConfig("clinilabs")!}
      isLoading={false}
    />
  ),
  "price table on the test page": (row) => (
    <TestProviderPriceTable
      testName={row.test_name}
      providers={[
        {
          id: row.id,
          providerId: row.provider_id,
          providerName: "Clinilabs",
          price: row.price,
          collection_routes: row.collection_routes,
          turnaroundTime: resolveTurnaround(row),
          biomarkerCount: statedBiomarkerCount(row) ?? undefined,
          countLabel: row.count_label,
        },
      ]}
    />
  ),
  "comparison results": (row) => {
    const test = TestDataTransformer.transformSingle(row as never);
    return test && <ProviderComparisonTable tests={[test]} />;
  },
  "guide comparison": (row) => (
    <EducationalProviderDetails
      provider={{
        id: row.id,
        name: "Clinilabs",
        testName: row.test_name,
        headline: {} as never,
        otherRoutes: [],
        testPrice: row.price,
        turnaround: "Not stated",
        biomarkers: statedBiomarkerCount(row),
        countLabel: row.count_label,
        biomarkerNames: row.biomarkers_list ?? [],
        collection: "Not stated",
        checkedAt: null,
        review: null,
        bookingUrl: "",
      }}
    />
  ),
  "structured data": (row) => (
    <pre>
      {JSON.stringify(
        buildTestSchema({
          testName: row.test_name,
          providerName: "Clinilabs",
          providerId: row.provider_id,
          url: "https://myhealthcheckup.co.uk/x",
          description: "d",
          biomarkerCount: statedBiomarkerCount(row),
          biomarkerLabel: row.count_label,
        }),
      )}
    </pre>
  ),
};

/** Dialogs open outside the container, so the whole document is read. */
const textOf = (element: ReactElement): string => {
  const { unmount } = render(element, { wrapper: TestProviders });
  const text = document.body.textContent ?? "";
  unmount();
  return text;
};

const UNITS = "biomarkers?|allergens?|cancer (?:types?|signals?)|conditions?";
const ANY_COUNT = new RegExp(String.raw`\d[\d,]* (?:${UNITS}|foods?)\b`, "i");

describe.each(Object.entries(SURFACES))("%s", (_name, surface) => {
  it.each(Object.entries(MEASURED))(
    "words what the %s row measures as every surface does",
    (key, words) => {
      const element = surface(HARD_ROWS[key as keyof typeof HARD_ROWS]);
      // A comparison leaves out a test with no price.
      if (!element) return expect(words).toBeNull();
      const text = textOf(element);
      if (words === null) return expect(text).not.toMatch(ANY_COUNT);
      expect(text).toContain(words);
      // Nor is the number given a second unit, or shorn of its word.
      const [number] = /\d+/.exec(words) ?? [];
      const wrongUnit = new RegExp(
        String.raw`\b${number} (?!${words.replace(/^.*?\d+ /, "")})(?:${UNITS})\b`,
        "i",
      );
      expect(text).not.toMatch(wrongUnit);
      if (/up to/i.test(words)) {
        const bare = text.replace(/up to 150/gi, "");
        expect(bare).not.toContain("150");
      }
    },
  );
});

describe("a name that is a group of things is not one biomarker", () => {
  // Listed by Medical Diagnosis and Medichecks on 31/12/2026.
  it.each([
    [["20 Individual Allergens"]],
    [["Allergy profile 4", "Immunoglobulin E"]],
    [["Allergen macroarray panel — 300 components (extracts)"]],
  ])("%j", (biomarkers_list) => {
    const row = {
      ...HARD_ROWS.allergyMarker,
      biomarker_count: biomarkers_list.length,
      biomarkers_list,
    };
    const wrong = countLabel(biomarkers_list.length, "biomarker");
    for (const name of ["test dialog", "test page", "provider page card"]) {
      const text = textOf(SURFACES[name]!(row)!);
      expect(text, name).toContain(biomarkers_list.join(" + "));
      expect(text, name).not.toContain(wrong);
    }
  });
});
