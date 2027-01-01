import { useMemo, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import { type PopularTest } from "@/hooks/usePopularTestsFromDatabase";
import { useHomepagePopularShowcase } from "@/hooks/queries/use-homepage-test-showcase";
import { FindTestFacts } from "@/components/sections/FindTestFacts";
import { ReadFailed } from "@/components/common/ReadFailed";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveTestCardImage } from "@/lib/resolve-test-card-image";
import { TestCardImage } from "@/components/tests/test-card-image";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
  type UniversalTestData,
} from "@/components/cards/UniversalTestCard";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";
import { useTestDetailsByIds } from "@/hooks/queries/useTestDetailsByIds";
import {
  useVisibleActivity,
  useCompositorMarquee,
} from "@/hooks/use-visible-activity";

/** Keep catalogue evidence unchanged while sharing the card presentation of the section above. */
const toUniversalTest = (t: PopularTest): UniversalTestData => ({
  id: t.id,
  provider_id: t.provider_id,
  test_name: t.test_name,
  // Undefined until the provider's words arrive: the card leaves the space
  // empty instead of showing one text and then another.
  description: t.description,
  category: t.category ?? null,
  price: t.price ?? null,
  collection_routes: t.collection_routes,
  collection_method: t.collection_method ?? null,
  sample_type: t.sample_type ?? null,
  measurement_type: t.measurement_type ?? null,
  biomarker_count: t.biomarker_count ?? null,
  count_label: t.count_label ?? null,
  biomarkers_list: t.markers ?? null,
  turnaround_days_text: t.turnaround_days_text ?? null,
  image_url: t.image_url ?? null,
  url: t.url ?? null,
  url_verified: t.url_verified ?? null,
  is_addon: t.is_addon ?? false,
  is_popular: t.is_popular ?? false,
});

const resolveImage = (t: PopularTest): string | null =>
  resolveTestCardImage({
    providerId: t.provider_id,
    testName: t.test_name,
    isAddon: t.is_addon,
    imageUrl: t.image_url,
  });

const DreamHealthShowcase = () => {
  const navigate = useNavigate();
  const {
    data: popularTests,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useHomepagePopularShowcase();
  const { ref: trackRef, active } = useVisibleActivity<HTMLDivElement>(false);
  const [selectedTest, setSelectedTest] = useState<PopularTest | null>(null);
  const orderedTests = useMemo(() => popularTests ?? [], [popularTests]);

  const visibleIds = useMemo(
    () => orderedTests.map((t) => t.id),
    [orderedTests],
  );
  const details = useTestDetailsByIds(visibleIds);

  const enrichedTests = useMemo(
    () =>
      orderedTests.map((t) => {
        const detail = details[t.id];
        if (!detail) return t;
        return {
          ...t,
          description: detail.description,
          markers: normalizeBiomarkers(detail.biomarkersList),
        };
      }),
    [orderedTests, details],
  );

  const filmstripTests = enrichedTests;
  const filmstripLoop = useMemo(
    () => [
      ...filmstripTests,
      ...filmstripTests,
      ...filmstripTests,
      ...filmstripTests,
    ],
    [filmstripTests],
  );

  useCompositorMarquee(trackRef, filmstripTests.length);

  // Grey boxes mean "on its way". After a failed read they stood for ever.
  const failed = isError && !popularTests;

  return (
    <section className="bg-white pt-8 pb-12 sm:pt-10 sm:pb-16 md:pt-12 md:pb-20 overflow-hidden">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <div className="flex items-center justify-center gap-3 mb-4">
          <div className="h-px w-8 sm:w-12 bg-brand-pink" />
          <span className="text-brand-turquoise-text text-base sm:text-lg font-semibold uppercase tracking-[0.25em]">
            Our nine-provider catalogue
          </span>
          <div className="h-px w-8 sm:w-12 bg-brand-pink" />
        </div>
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-heading font-bold leading-tight text-[#08122b]">
          Find your perfect test match
        </h2>
        <p className="mt-4 text-base lg:text-lg text-[#081129]/70 max-w-2xl mx-auto whitespace-pre-line">
          More tests from the same providers. None repeats a test shown above.
        </p>
        <div className="mt-6 flex justify-center">
          <button
            onClick={() => navigate("/find-test")}
            className="text-brand-navy hover:text-white font-semibold px-7 py-3.5 rounded-full text-sm sm:text-base shadow-lg transition-colors bg-brand-turquoise hover:bg-brand-pink focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-[#e70d69] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
          >
            Get my test match
          </button>
        </div>
        <FindTestFacts className="mt-3 text-[#081129]/80" />
      </div>

      {/* Carousel filmstrip — same mixed-provider set as the grid below */}
      {failed && (
        <ReadFailed
          message="We could not load these tests just now."
          busy={isFetching}
          onRetry={() => void refetch()}
        />
      )}
      <div
        className="relative mt-8 sm:mt-10"
        hidden={!isLoading && filmstripTests.length === 0}
      >
        <div
          className="relative overflow-hidden"
          style={{
            maskImage:
              "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
            WebkitMaskImage:
              "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
          }}
        >
          <div
            ref={trackRef}
            data-active={active}
            className="performance-marquee flex gap-3 sm:gap-4 px-4 sm:px-6 will-change-transform"
          >
            {isLoading
              ? Array.from({ length: 9 }).map((_, i) => (
                  <div
                    key={i}
                    className="relative flex-shrink-0 w-[42vw] sm:w-[26vw] md:w-[19vw] lg:w-[17vw] aspect-square rounded-2xl overflow-hidden shadow-lg"
                  >
                    <Skeleton className="w-full h-full bg-black/5" />
                  </div>
                ))
              : filmstripLoop.map((t, i) => {
                  // The strip repeats itself so it can loop. The first set is
                  // for everyone, the copies for the eye and the pointer.
                  const copy = i >= filmstripTests.length;
                  return (
                    <button
                      key={`${t.id}-${i}`}
                      type="button"
                      onClick={() => setSelectedTest(t)}
                      aria-label={`View details of ${t.test_name}`}
                      aria-hidden={copy || undefined}
                      tabIndex={copy ? -1 : undefined}
                      className="relative flex-shrink-0 w-[42vw] sm:w-[26vw] md:w-[19vw] lg:w-[17vw] aspect-square rounded-2xl overflow-hidden shadow-lg bg-white"
                    >
                      <TestCardImage
                        imageUrl={resolveImage(t)}
                        testName={t.test_name}
                        providerName={t.provider_name}
                        className="p-4"
                        displayWidth={326}
                        sizes="(min-width: 1024px) 17vw, (min-width: 768px) 19vw, (min-width: 640px) 26vw, 42vw"
                      />
                    </button>
                  );
                })}
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center mt-8 sm:mt-10">
        {/* 9 mixed-provider test cards — uniform sizing */}
        <div className="mt-9 sm:mt-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 text-left auto-rows-fr">
            {isLoading &&
              Array.from({ length: 9 }).map((_, i) => (
                <Skeleton
                  key={i}
                  className="h-[420px] rounded-2xl bg-black/5"
                />
              ))}

            {!isLoading &&
              enrichedTests.map((t) => (
                <UniversalTestCard key={t.id} test={toUniversalTest(t)} />
              ))}
          </div>
        </div>
      </div>

      {selectedTest && (
        <UniversalTestDetailModal
          test={toUniversalTest(selectedTest)}
          onClose={() => setSelectedTest(null)}
        />
      )}
    </section>
  );
};

export default DreamHealthShowcase;
