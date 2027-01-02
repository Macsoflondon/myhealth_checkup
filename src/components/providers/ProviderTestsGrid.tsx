import { countLabel } from "@/lib/count-label";
import { useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadViewPricing, mergeActiveRows } from "@/lib/viewPricing";
import { getProviderGridTests } from "@/services/provider-grid-tests";
import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import { Button } from "@/components/ui/button";
import {
  ShowMoreTests,
  useShownTests,
} from "@/components/common/ShowMoreTests";
import { Skeleton } from "@/components/ui/skeleton";
import { getBranding } from "@/data/providerBranding";
import { toUnifiedCardProps } from "@/lib/unifiedCardAdapter";
import type { ProviderTestCardData } from "@/components/providers/ProviderTestCard";
import { isJunkTestName } from "@/utils/is-junk-test-name";
import { testListings } from "@/lib/collectionVariants";

const PROVIDER_ID_DB_MAP: Record<string, string> = {
  "randox-health": "randox",
  "goodbody-clinic": "goodbody-clinic",
  medichecks: "medichecks",
  "lola-health": "lola-health",
  "london-medical-laboratory": "london-medical-laboratory",
  "london-health-company": "london-health-company",
  clinilabs: "clinilabs",
  "medical-diagnosis": "medical-diagnosis",
};

/** "75 tests and 20 add-ons listed". An add-on is not a test on its own. */
const listedWords = (rows: readonly { is_addon?: boolean | null }[]) => {
  const addOns = rows.filter((row) => row.is_addon === true).length;
  const tests = countLabel(rows.length - addOns, "test");
  return addOns > 0
    ? `${tests} and ${countLabel(addOns, "add-on")} listed`
    : `${tests} listed`;
};

interface Props {
  providerSlug: string;
  providerDisplayName: string;
  limit?: number;
}

export const ProviderTestsGrid = ({
  providerSlug,
  providerDisplayName,
  limit = 1000,
}: Props) => {
  const dbId = PROVIDER_ID_DB_MAP[providerSlug] ?? providerSlug;
  const branding = getBranding(providerDisplayName);

  const queryClient = useQueryClient();
  const gridId = useId();
  const { shown, showMore } = useShownTests(dbId);
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["provider-tests-grid", dbId, limit],
    queryFn: async () => {
      const data = await getProviderGridTests(dbId, limit);
      const rows = (data ?? []).filter(
        (test) => !isJunkTestName(test.test_name),
      );
      return mergeActiveRows(
        rows,
        await loadViewPricing(
          queryClient,
          rows.map((r) => r.id),
        ),
      );
    },
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-72 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  // A failed read is not a provider without tests, so the page says which.
  if (isError && !data)
    return (
      <section className="mb-8 rounded-xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="type-section-title text-[#081129]">
          Tests from {providerDisplayName}
        </h2>
        <p role="alert" className="mt-2 text-slate-700">
          We could not load these tests.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching ? "Loading" : "Try again"}
        </Button>
      </section>
    );

  if (!data || data.length === 0) return null;

  return (
    <section className="mb-8 md:mb-12">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h2 className="type-section-title text-[#081129]">
            Tests from {providerDisplayName}
          </h2>
          <p className="text-slate-600 text-sm mt-1">{listedWords(data)}</p>
        </div>
      </div>
      <div
        id={gridId}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 justify-items-center"
      >
        {data.slice(0, shown).flatMap((t) => {
          const card: ProviderTestCardData = {
            id: t.id,
            provider_id: dbId,
            test_name: t.test_name,
            description: t.description ?? null,
            price: t.price ?? null,
            category: t.category ?? null,
            sample_type: t.sample_type ?? null,
            collection_method: t.collection_method ?? null,
            measurement_type: t.measurement_type ?? null,
            who_should_test: t.who_should_test ?? null,
            home_kit_available: t.home_kit_available ?? null,
            clinic_visit_available: t.clinic_visit_available ?? null,
            biomarker_count: t.biomarker_count ?? null,
            count_label: t.count_label,
            url: t.url ?? null,
            url_verified: t.url_verified ?? null,
            image_url: t.image_url ?? null,
            biomarkers_list: t.biomarkers_list ?? null,
            turnaround_days_text: t.turnaround_days_text ?? null,
            collection_routes: t.collection_routes,
            categoryColor: branding?.primary || "#e70d69",
            is_addon: t.is_addon ?? false,
            purchase_notes: t.purchase_notes ?? null,
            what_is_tested: t.what_is_tested ?? null,
            preparation_notes: t.preparation_notes ?? null,
            test_limitations: t.test_limitations ?? null,
          };
          // One card for the kit and one for the blood draw, so their prices
          // are never mixed.
          return testListings(t.id, t.collection_routes).map((listing) => (
            <UnifiedTestCard
              key={listing.listingId}
              {...toUnifiedCardProps(card, {
                provider: providerDisplayName,
                ctaLabel: t.url ? "View test" : "Compare",
              })}
              routes={listing.routes}
            />
          ));
        })}
      </div>
      <ShowMoreTests
        shown={shown}
        total={data.length}
        controls={gridId}
        onMore={showMore}
      />
    </section>
  );
};
