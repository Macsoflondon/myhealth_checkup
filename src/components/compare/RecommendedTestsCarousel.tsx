import React from "react";
import { toSentenceCase, withoutTestsSuffix } from "@/lib/display-label";
import { Sparkles } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import type { CompareTestData } from "@/services/CompareService";
import { getCategoryDisplayName } from "@/utils/categoryTaglines";
import { getCategoryPinColor } from "@/data/categoryColors";
import { getBranding } from "@/data/providerBranding";

interface RecommendedTestsCarouselProps {
  tests: CompareTestData[];
  category?: string;
  onSelectTest?: (test: CompareTestData) => void;
  selectedTestIds?: string[];
  isLoading?: boolean;
}

/** Map a DB category string to the categoryColors ID format */
function resolveCategoryColor(category: string): string {
  const pinColor = getCategoryPinColor(
    category
      .toLowerCase()
      .replace(/['\s]+/g, "-")
      .replace(/&/g, ""),
  );
  if (pinColor !== "#6b7280") return pinColor;

  // Fallback: use provider branding primary colour
  const brand = getBranding(category);
  return brand?.primary || "#e70d69";
}

const CAROUSEL_SELECTION_NOTE =
  "Providers' own best sellers first, then lower prices. No provider pays for a place.";

export const RecommendedTestsCarousel: React.FC<
  RecommendedTestsCarouselProps
> = ({
  tests,
  category,
  onSelectTest,
  selectedTestIds = [],
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="mb-10">
        <div className="flex items-center gap-2 mb-6">
          <Sparkles className="h-5 w-5 text-primary animate-pulse" />
          <h2 className="text-xl font-bold text-foreground">
            Loading recommended tests...
          </h2>
        </div>
        <div className="flex gap-4 overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="min-w-[280px] h-[420px] bg-muted animate-pulse rounded-2xl"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!tests.length) {
    return null;
  }

  const displayName = category
    ? getCategoryDisplayName(category)
    : "Recommended";

  return (
    <div className="mb-10">
      {/* Section Header */}
      <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-bold text-foreground">
            {category
              ? toSentenceCase(
                  `${withoutTestsSuffix(displayName)} tests to compare`,
                )
              : "Tests to compare"}
          </h2>
        </div>
        {/* The tests come from providers' own best-seller pages, then the
            lowest prices (useRecommendedTests). Nobody rates them. */}
        <p className="text-sm text-muted-foreground">
          {CAROUSEL_SELECTION_NOTE}
        </p>
      </div>

      {/* Carousel */}
      <Carousel
        opts={{
          align: "start",
          loop: false,
        }}
        className="w-full"
      >
        <CarouselContent className="-ml-4">
          {tests.map((test) => {
            const catColor = resolveCategoryColor(
              test.category || category || "general-health",
            );
            const brandColor = getBranding(test.provider)?.primary;
            const accentColor = brandColor || catColor;

            return (
              <CarouselItem
                key={test.id}
                // A set width: with "auto" the size of the provider's picture
                // set it, and on a phone the price was off the screen.
                className="basis-[85%] pl-4 sm:basis-1/2 lg:basis-1/3"
              >
                <UnifiedTestCard
                  category={test.category || category || null}
                  categoryColor={accentColor}
                  name={test.name}
                  description={test.description || null}
                  biomarkers={test.biomarkerCount || null}
                  results={test.features?.turnaround || null}
                  collection={test.features?.collection || null}
                  price={test.price}
                  routes={test.collection_routes}
                  provider={test.provider}
                  url={test.url}
                  ctaLabel={
                    selectedTestIds.includes(test.id) ? "Selected" : "Compare"
                  }
                  onCtaClick={
                    onSelectTest ? () => onSelectTest(test) : undefined
                  }
                  testDetails={{
                    id: test.id,
                    provider_id: test.provider,
                    test_name: test.name,
                    description: test.description ?? null,
                    price: test.price ?? null,
                    collection_routes: test.collection_routes,
                    is_addon: test.is_addon,
                    category: test.category ?? null,
                    sample_type: test.features?.collection ?? null,
                    biomarker_count: test.biomarkerCount ?? null,
                    count_label: test.countLabel ?? null,
                    url: test.url ?? null,
                    url_verified: test.url_verified ?? null,
                    image_url: test.image_is_stock ? null : test.image_url,
                    biomarkers_list: (test.biomarkersList ?? []).map(
                      (value) => ({ value }),
                    ),
                    turnaround_days_text: test.features?.turnaround ?? null,
                  }}
                />
              </CarouselItem>
            );
          })}
        </CarouselContent>

        {/* Navigation buttons - visible on larger screens */}
        <div className="hidden md:block">
          <CarouselPrevious className="left-0 -translate-x-1/2 bg-background border-border shadow-lg" />
          <CarouselNext className="right-0 translate-x-1/2 bg-background border-border shadow-lg" />
        </div>
      </Carousel>

      {/* Mobile scroll hint */}
      <p className="text-xs text-muted-foreground text-center mt-4 md:hidden">
        Swipe to see more →
      </p>
    </div>
  );
};
