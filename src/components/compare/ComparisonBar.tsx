import React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CompareTestData } from "@/services/CompareService";
import {
  X,
  ArrowRight,
  GitCompare,
  GripVertical,
  ChevronDown,
  ChevronUp,
  Scale,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { priceHeadline } from "@/lib/collection-routes";
import { MAX_COMPARE_IDS } from "@/lib/compareUrl";
import { viewPricingQueryOptions, type ViewPricing } from "@/lib/viewPricing";
import { useDraggable } from "@/hooks";
import { useLocation } from "@/lib/router-compat";

interface ComparisonBarProps {
  selectedTests: CompareTestData[];
  onRemoveTest: (testId: string) => void;
  /** The new order. The owner of the selection keeps it, so Compare follows it. */
  onReorder: (tests: CompareTestData[]) => void;
  onCompare: () => void;
  onClearAll: () => void;
}

/** The price read now, or words that say why there is none. Never the kept one. */
const TrayPrice = ({
  test,
  rows,
  failed,
  settled,
}: {
  test: CompareTestData;
  rows: ViewPricing[] | undefined;
  failed: boolean;
  /** True once the read covers this selection. */
  settled: boolean;
}) => {
  const row = rows?.find((entry) => entry.id === test.id);
  const headline = row
    ? priceHeadline({
        price: row.price,
        is_addon: test.is_addon,
        collection_routes: row.collection_routes,
      })
    : null;
  return (
    <>
      <span
        aria-hidden="true"
        className="text-muted-foreground hidden sm:inline"
      >
        •
      </span>
      {headline ? (
        <>
          <span className="text-brand-pink font-semibold hidden sm:inline">
            {headline.text}
          </span>
          <span className="text-muted-foreground hidden sm:inline">
            {headline.shortLabel}
          </span>
        </>
      ) : (
        <span className="text-muted-foreground hidden sm:inline">
          {failed
            ? "Price not loaded"
            : settled
              ? "No longer listed"
              : "Checking price"}
        </span>
      )}
    </>
  );
};

export const ComparisonBar = ({
  selectedTests,
  onRemoveTest,
  onReorder,
  onCompare,
  onClearAll,
}: ComparisonBarProps) => {
  const [mobileCollapsed, setMobileCollapsed] = React.useState(true);
  const [hasReached, setHasReached] = React.useState(false);

  React.useEffect(() => {
    // Auto-expand when first test added
    if (selectedTests.length === 1) setMobileCollapsed(false);
  }, [selectedTests]);

  // Scroll-gated visibility: on pages with a #comparison-anchor sentinel
  // (currently the homepage), keep the bar hidden until the comparison
  // section is in view, and hide it again once scrolled past #comparison-end.
  // The tray is mounted once at app root, so this must re-run on every route
  // change — otherwise the homepage's gate would persist on other pages.
  const { pathname } = useLocation();
  React.useEffect(() => {
    const anchor = document.getElementById("comparison-anchor");
    const end = document.getElementById("comparison-end");
    if (!anchor) {
      setHasReached(true);
      return;
    }
    setHasReached(false);

    let anchorReached = false;
    let endPassed = false;
    const update = () => setHasReached(anchorReached && !endPassed);

    const anchorObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            anchorReached = true;
          } else if (entry.boundingClientRect.top > 0) {
            // anchor scrolled back below viewport (user scrolled up past it)
            anchorReached = false;
          }
        }
        update();
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    anchorObs.observe(anchor);

    let endObs: IntersectionObserver | undefined;
    if (end) {
      endObs = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            endPassed =
              !entry.isIntersecting && entry.boundingClientRect.top < 0;
          }
          update();
        },
        { rootMargin: "0px 0px 0px 0px" },
      );
      endObs.observe(end);
    }

    return () => {
      anchorObs.disconnect();
      endObs?.disconnect();
    };
  }, [pathname]);

  const revealClass = hasReached
    ? "opacity-100 translate-y-0"
    : "opacity-0 translate-y-full pointer-events-none";

  const { onDragStart, onDragEnd, onDragOver, onDrop, draggedOverIndex } =
    useDraggable({
      items: selectedTests,
      onReorder,
    });
  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= selectedTests.length) return;
    const next = [...selectedTests];
    next.splice(to, 0, ...next.splice(index, 1));
    onReorder(next);
  };

  // The selection is kept in the browser for as long as the visitor likes, so
  // the price in it can be weeks old. The tray prints the price it reads now.
  const pricing = useQuery({
    ...viewPricingQueryOptions(selectedTests.map((test) => test.id)),
    enabled: selectedTests.length > 0,
    placeholderData: keepPreviousData,
  });

  const isEmpty = selectedTests.length === 0;

  // Reserve page space equal to the tray's height while it is on screen,
  // so the fixed tray never covers content (e.g. the quiz button).
  const trayRef = React.useRef<HTMLDivElement | null>(null);
  const trayShown = !isEmpty && hasReached;
  React.useEffect(() => {
    const root = document.documentElement;
    const el = trayRef.current;
    if (!trayShown || !el) {
      root.style.removeProperty("--compare-tray-h");
      return;
    }
    const sync = () =>
      root.style.setProperty("--compare-tray-h", `${el.offsetHeight}px`);
    sync();
    const obs = new ResizeObserver(sync);
    obs.observe(el);
    return () => {
      obs.disconnect();
      root.style.removeProperty("--compare-tray-h");
    };
  }, [trayShown]);

  // Empty tray stays hidden: there is nothing to compare until a test is selected.
  if (isEmpty) return null;

  // === ACTIVE TRAY ================================================
  return (
    <div
      ref={trayRef}
      className={cn(
        "fixed bottom-0 left-0 right-0 z-40 compare-tray-active animate-slideUp transition-all duration-500 ease-out",
        revealClass,
      )}
      // Out of the tab order while it cannot be seen.
      inert={!hasReached}

      role="region"
      aria-label="Comparison tray"
      aria-live="polite"
    >
      {/* Mobile collapsed pill */}
      <div className={cn("sm:hidden", !mobileCollapsed && "hidden")}>
        <button
          onClick={() => setMobileCollapsed(false)}
          className="w-full flex items-center justify-between px-4 py-3 text-brand-navy"
          aria-expanded="false"
          aria-label={`Expand comparison tray, ${selectedTests.length} of ${MAX_COMPARE_IDS} selected`}
        >
          <span className="flex items-center gap-2 font-bold text-sm">
            <Scale className="h-4 w-4" />
            Comparing
            <Badge className="bg-brand-navy text-white">
              {selectedTests.length}/{MAX_COMPARE_IDS}
            </Badge>
          </span>
          <ChevronUp className="h-5 w-5" />
        </button>
      </div>

      <div
        className={cn(
          "page-inset-x py-3 sm:py-4",
          mobileCollapsed && "hidden sm:block",
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Left: Selected Tests */}
          <div className="flex items-center gap-3 flex-1 overflow-hidden min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <GitCompare className="h-5 w-5 text-brand-navy" />
              <span className="font-heading font-bold text-sm whitespace-nowrap text-brand-navy hidden sm:inline">
                Comparing
              </span>
              <Badge className="bg-brand-navy text-white">
                {selectedTests.length}/{MAX_COMPARE_IDS}
              </Badge>
              <button
                onClick={() => setMobileCollapsed(true)}
                className="sm:hidden ml-1 p-1 rounded hover:bg-muted"
                aria-label="Collapse comparison tray"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>

            <div className="compare-tray-pills flex gap-2 overflow-x-auto flex-1 scrollbar-hide -mx-1 px-1">
              {selectedTests.map((test, index) => (
                <div
                  key={test.id}
                  draggable
                  data-index={index}
                  onDragStart={(e) => onDragStart(e, { id: test.id, index })}
                  onDragEnd={onDragEnd}
                  onDragOver={onDragOver}
                  onDrop={(e) => onDrop(e, index)}
                  className={cn(
                    "draggable-element flex items-center gap-1.5 bg-muted rounded-full pl-2 pr-1 py-1 whitespace-nowrap text-xs shrink-0",
                    draggedOverIndex === index && "drag-over",
                  )}
                >
                  <button
                    type="button"
                    aria-label={`Move ${test.name}. Use the left and right arrow keys.`}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
                        return;
                      e.preventDefault();
                      move(index, e.key === "ArrowLeft" ? -1 : 1);
                    }}
                    onClick={() =>
                      move(index, index === selectedTests.length - 1 ? -1 : 1)
                    }
                    className="inline-flex h-6 w-6 shrink-0 cursor-grab items-center justify-center rounded-full"
                  >
                    <GripVertical
                      aria-hidden="true"
                      className="h-3 w-3 text-muted-foreground"
                    />
                  </button>
                  <span className="font-medium truncate max-w-[110px] sm:max-w-[150px]">
                    {test.name}
                  </span>
                  <TrayPrice
                    test={test}
                    rows={pricing.data}
                    failed={pricing.isError}
                    settled={pricing.isSuccess && !pricing.isPlaceholderData}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemoveTest(test.id)}
                    aria-label={`Remove ${test.name}`}
                    className="h-5 w-5 rounded-full hover:bg-destructive/10 hover:text-destructive ml-0.5 shrink-0"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 shrink-0 justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearAll}
              className="text-muted-foreground hover:text-foreground"
            >
              Clear
            </Button>
            <Button
              onClick={onCompare}
              disabled={selectedTests.length < 2}
              className={cn(
                "gap-2 bg-brand-navy hover:bg-brand-navy/90 text-white font-heading font-bold whitespace-nowrap",
                selectedTests.length < 2 && "opacity-50 cursor-not-allowed",
              )}
            >
              Compare Now
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Button>
          </div>
        </div>

        {selectedTests.length >= MAX_COMPARE_IDS && (
          <p className="text-xs text-muted-foreground mt-2 text-center">
            You can compare {MAX_COMPARE_IDS} tests. Remove one to add another.
          </p>
        )}
        {selectedTests.length === 1 && (
          <p className="text-xs text-muted-foreground mt-2 text-center">
            Tip: add at least one more test to compare side-by-side.
          </p>
        )}
      </div>
    </div>
  );
};
