import { useMemo, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import type { CompareTestData } from "@/types";
import { canBookDirect } from "@/lib/booking-link-state";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { PROVIDER_LOGOS } from "@/constants/providers";
import {
  COLLECTION_METHOD_LABELS,
  formatFeeAmount,
} from "@/lib/comparisonFormat";
import {
  otherRoutes,
  priceHeadline,
  routePriceText,
  routeSummary,
} from "@/lib/collection-routes";
import { describeBiomarkers, parseCollection } from "@/lib/resolve-test-fields";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  clinicalReviewCell,
  type ClinicalReviewFacts,
} from "@/lib/clinical-review";
import { useReviewFacts } from "@/hooks/queries/useReviewFacts";
import { cn } from "@/lib/utils";
import { externalLinkProps } from "@/utils/urlTracking";

const PROVIDER_NAME_TO_ID: Record<string, string> = {
  medichecks: "medichecks",
  randox: "randox",
  "randox health": "randox",
  "london medical laboratory": "london-medical-laboratory",
  "london health company": "london-health-company",
  "lola health": "lola-health",
  goodbody: "goodbody-clinic",
  "goodbody clinic": "goodbody-clinic",
  clinilabs: "clinilabs",
  "medical diagnosis": "medical-diagnosis",
};

const resolveLogo = (test: CompareTestData): string | undefined => {
  if (test.providerLogo) return test.providerLogo;
  const key = (test.provider || "").toLowerCase().trim();
  const id = PROVIDER_NAME_TO_ID[key];
  return id ? PROVIDER_LOGOS[id] : undefined;
};

interface ProviderComparisonTableProps {
  tests: CompareTestData[];
}

type SortKey = "cost" | "biomarkers" | "speed" | "sample";

const SORT_OPTIONS: ReadonlyArray<{
  key: SortKey;
  label: string;
  phrase: string;
}> = [
  { key: "cost", label: "Lowest price", phrase: "lowest price" },
  { key: "biomarkers", label: "Biomarkers", phrase: "biomarker count" },
  { key: "speed", label: "Fastest results", phrase: "fastest results" },
  { key: "sample", label: "Sample method", phrase: "sample method" },
];

const formatPrice = (price: number): string =>
  price == null || Number.isNaN(price) ? "—" : `£${price.toFixed(2)}`;

const Dash = () => <span className="text-[#94a3b8]">—</span>;

/** The price of the cheapest collection route, which is the one shown first. */
const lowestPrice = (t: CompareTestData): number =>
  priceHeadline(t).amount ?? Infinity;

const biomarkerInfo = (t: CompareTestData) =>
  describeBiomarkers({
    biomarker_count: t.biomarkerCount,
    biomarkers_list: t.biomarkersList,
    count_label: t.countLabel,
  });

const biomarkerCount = (t: CompareTestData): number | null =>
  biomarkerInfo(t).count ?? t.biomarkerCount ?? null;

const sampleLabel = (t: CompareTestData): string | null => {
  if (t.is_addon) return "Same sample as the main test";
  const routes = routeSummary(t.collection_routes);
  if (routes) return routes;
  if (t.collectionMethod) return COLLECTION_METHOD_LABELS[t.collectionMethod];
  const parsed = parseCollection(t.features?.collection || "");
  return parsed.label && parsed.label !== "—" ? parsed.label : null;
};

/** Typical turnaround in days, from the stored figure or the first number in the listing text. */
const turnaroundValue = (t: CompareTestData): number | null => {
  if (typeof t.turnaroundDays === "number" && Number.isFinite(t.turnaroundDays))
    return t.turnaroundDays;
  const text = t.features?.turnaround ?? "";
  const match = /\d+(?:\.\d+)?/.exec(text);
  if (!match) return null;
  const value = Number(match[0]);
  return /hour|hr/i.test(text) ? value / 24 : value;
};

const missingLast = (
  a: number | null,
  b: number | null,
  direction: 1 | -1,
): number => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return (a - b) * direction;
};

const compareBy = (
  key: SortKey,
  a: CompareTestData,
  b: CompareTestData,
): number => {
  switch (key) {
    case "biomarkers":
      return missingLast(biomarkerCount(a), biomarkerCount(b), -1);
    case "speed":
      return missingLast(turnaroundValue(a), turnaroundValue(b), 1);
    case "sample": {
      const la = sampleLabel(a);
      const lb = sampleLabel(b);
      if (la == null || lb == null)
        return la == null && lb == null ? 0 : la == null ? 1 : -1;
      return la.localeCompare(lb, "en-GB");
    }
    default:
      return 0;
  }
};

const HEAD_CELL =
  "bg-brand-navy px-2 py-2.5 text-left align-top font-heading text-xs font-semibold uppercase tracking-[0.08em] text-white sm:p-4";
const BODY_CELL =
  "border-b border-[#e2e8f0] px-2 py-2.5 text-left align-top font-lato text-[13px] font-normal text-brand-navy group-last:border-b-0 sm:p-4 sm:text-[15px]";
const FEE_PILL =
  "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

const NotedPill = ({
  label,
  note,
  className,
}: {
  label: string;
  note: string | null | undefined;
  className: string;
}) => {
  if (!note) return <span className={cn(FEE_PILL, className)}>{label}</span>;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className={cn(FEE_PILL, "cursor-help", className)}>
            {label}*
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-[280px] text-xs">
          {note}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

/** What the cheapest route adds to the test price. */
const collectionFeeLabel = (test: CompareTestData): string => {
  if (test.is_addon) return "No extra fee";
  const best = test.collection_routes?.[0];
  switch (best?.cost) {
    case "included":
      return "Included";
    case "added":
      return `+${formatFeeAmount(best.fee ?? 0)}`;
    case "from":
      return `From ${formatFeeAmount(best.fee ?? 0)}`;
    case "not_included":
      return "Not included";
    default:
      return "Not stated";
  }
};

const CollectionFeeCell = ({ test }: { test: CompareTestData }) => {
  const label = collectionFeeLabel(test);
  const isFree = label === "Included" || label === "No extra fee";
  if (isFree && !test.collectionFeeNote)
    return <span className="font-semibold text-[#15803d]">{label}</span>;
  return (
    <NotedPill
      label={label}
      note={test.collectionFeeNote}
      className={
        isFree ? "bg-[#dcfce7] text-[#15803d]" : "bg-[#fef3c7] text-[#92400e]"
      }
    />
  );
};

/** The cheapest route with its whole price, then every other route. */
const RoutePrices = ({ test }: { test: CompareTestData }) => {
  const headline = priceHeadline(test);
  return (
    <>
      <span className="font-data font-semibold text-brand-pink">
        {headline.text}
      </span>
      <span className="block text-[13px]">{headline.label}</span>
      {otherRoutes(test).map((offer) => (
        <span key={offer.route} className="mt-1 block text-[13px]">
          <span className="font-data font-medium">{routePriceText(offer)}</span>{" "}
          {offer.label}
        </span>
      ))}
    </>
  );
};

/** A line under the price, or nothing when the provider states no review. */
const ReviewLine = ({
  test,
  facts,
}: {
  test: CompareTestData;
  facts: ClinicalReviewFacts | null;
}) => {
  const review = clinicalReviewCell(facts);
  if (!review) return null;
  const label = `Clinical review: ${review.label}`;
  return label.includes("Optional") ? (
    <div className="mt-1.5">
      <NotedPill
        label={label}
        note={test.clinicalReviewNote}
        className="bg-[#fef3c7] text-[#92400e]"
      />
    </div>
  ) : (
    <span className="mt-1.5 block text-[13px]">{label}</span>
  );
};

const BookCell = ({ test }: { test: CompareTestData }) => {
  const soldOut = useSoldOutTests().isSoldOut(test.id);
  if (soldOut) return <SoldOutNotice className="whitespace-nowrap" />;
  return canBookDirect(test.url, test.url_verified) ? (
    <a
      href={test.url}
      {...externalLinkProps}
      className="inline-block whitespace-nowrap rounded-full bg-brand-pink px-4 py-2.5 text-center font-heading text-[13px] font-bold text-white transition-colors hover:bg-[#c40a5a]"
    >
      Book now
      <span className="sr-only">
        {" "}
        with {test.provider} (opens in a new tab)
      </span>
    </a>
  ) : (
    <button
      type="button"
      disabled
      className="cursor-not-allowed whitespace-nowrap rounded-full bg-[#cbd5e1] px-4 py-2.5 font-heading text-[13px] font-semibold text-white"
    >
      Unavailable
    </button>
  );
};

const ProviderCell = ({ test }: { test: CompareTestData }) => {
  const logo = resolveLogo(test);
  return (
    <div className="flex items-start gap-2 sm:gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#e2e8f0] bg-white p-0.5">
        {logo ? (
          <img
            src={logo}
            alt=""
            width={32}
            height={32}
            loading="lazy"
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span
            aria-hidden="true"
            className="font-heading text-xs font-bold text-brand-navy"
          >
            {test.provider.slice(0, 2).toUpperCase()}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 break-words">
        <div className="font-heading font-bold text-brand-navy">
          {test.provider}
        </div>
        <div className="mt-0.5 text-[13px] font-normal text-[#64748b]">
          {test.name.replace(/\s*\(\d+\s+Biomarkers?\)\s*$/i, "")}
        </div>
      </div>
    </div>
  );
};

export const ProviderComparisonTable = ({
  tests,
}: ProviderComparisonTableProps) => {
  const [sortKey, setSortKey] = useState<SortKey>("cost");
  const { isSoldOut } = useSoldOutTests();

  // One test per provider, first selected wins.
  const rows = useMemo(() => {
    const seen = new Set<string>();
    const picked: CompareTestData[] = [];
    for (const t of tests) {
      if (seen.has(t.provider)) continue;
      seen.add(t.provider);
      picked.push(t);
    }
    return picked;
  }, [tests]);
  const { reviewOf } = useReviewFacts(rows.map((test) => test.id));

  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => {
        // A test nobody can buy today, unavailable or sold out, comes last
        // whatever the order asked for.
        const aOff = a.available === false || isSoldOut(a.id);
        const bOff = b.available === false || isSoldOut(b.id);
        if (aOff !== bOff) return aOff ? 1 : -1;
        return compareBy(sortKey, a, b) || lowestPrice(a) - lowestPrice(b);
      }),
    [rows, sortKey, isSoldOut],
  );

  const activePhrase =
    SORT_OPTIONS.find((o) => o.key === sortKey)?.phrase ?? "lowest price";

  const cell = (test: CompareTestData, content: ReactNode, extra?: string) => (
    <td className={cn(BODY_CELL, extra)}>
      {test.available === false ? <Dash /> : content}
    </td>
  );

  return (
    <div className="w-full">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <p aria-live="polite" className="font-lato text-base text-[#475569]">
          Sorted by {activePhrase}. No provider can pay for placement on
          YourHealth Checkup.
        </p>
        <div
          role="group"
          aria-label="Sort tests"
          className="flex flex-wrap gap-2"
        >
          {SORT_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={sortKey === option.key}
              onClick={() => setSortKey(option.key)}
              className={cn(
                "h-11 rounded-full border-2 border-brand-turquoise px-5 font-heading text-sm font-semibold text-brand-navy transition-colors",
                sortKey === option.key ? "bg-brand-turquoise" : "bg-white",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-separate border-spacing-0 overflow-clip rounded-2xl border border-[#e2e8f0] bg-white">
          <thead>
            <tr>
              <th
                scope="col"
                className={cn(
                  HEAD_CELL,
                  "sticky left-0 z-20 w-40 min-w-40 max-w-40 rounded-tl-[15px] sm:w-[20%] sm:max-w-none",
                )}
              >
                Provider and test
              </th>
              <th scope="col" className={cn(HEAD_CELL, "sm:w-[10%]")}>
                Biomarkers
              </th>
              <th scope="col" className={cn(HEAD_CELL, "sm:w-[12%]")}>
                Sample
              </th>
              <th scope="col" className={cn(HEAD_CELL, "sm:w-[11%]")}>
                Test price
              </th>
              <th scope="col" className={cn(HEAD_CELL, "sm:w-[13%]")}>
                Collection fee
              </th>
              <th scope="col" className={cn(HEAD_CELL, "sm:w-[16%]")}>
                Price by collection route
              </th>
              <th scope="col" className={cn(HEAD_CELL, "sm:w-[9%]")}>
                Results
              </th>
              <th
                scope="col"
                className={cn(HEAD_CELL, "rounded-tr-[15px] sm:w-[9%]")}
              >
                <span className="sr-only">Book</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((test) => {
              const sample = sampleLabel(test);
              return (
                <tr key={test.id} className="group">
                  <th
                    scope="row"
                    className={cn(
                      BODY_CELL,
                      "sticky left-0 z-10 w-40 min-w-40 max-w-40 bg-white group-last:rounded-bl-[15px] sm:w-[20%] sm:max-w-none",
                    )}
                  >
                    <ProviderCell test={test} />
                  </th>
                  {cell(
                    test,
                    <span className="font-data font-medium">
                      {biomarkerInfo(test).label}
                    </span>,
                  )}
                  {cell(
                    test,
                    sample ? (
                      <span className="inline-flex items-start gap-1.5">
                        <Check
                          size={14}
                          aria-hidden="true"
                          className="mt-1 shrink-0 text-brand-turquoise"
                        />
                        <span>{sample}</span>
                      </span>
                    ) : (
                      <Dash />
                    ),
                  )}
                  {cell(
                    test,
                    <span className="font-data font-medium">
                      {test.price == null ? <Dash /> : formatPrice(test.price)}
                    </span>,
                  )}
                  {cell(test, <CollectionFeeCell test={test} />)}
                  <td className={BODY_CELL}>
                    {test.available === false ? (
                      <span className="text-[#64748b]">Not offered</span>
                    ) : (
                      <>
                        <RoutePrices test={test} />
                        <ReviewLine test={test} facts={reviewOf(test.id)} />
                      </>
                    )}
                  </td>
                  {cell(test, test.features?.turnaround || <Dash />)}
                  {cell(test, <BookCell test={test} />)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
