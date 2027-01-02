import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { measuredLabel, measuredNoun } from "@/lib/measured-label";
import { normaliseMedicalAcronyms } from "@/lib/medical-acronyms";
import { isExcludedListing } from "@/lib/excluded-listings";
import { isTestAddon } from "@/lib/test-addon-status";
import {
  otherRoutes,
  priceHeadline,
  routeDetail,
  routePriceText,
  routeSummary,
  type RouteOffer,
} from "@/lib/collection-routes";
import { openAffiliateUrl } from "@/lib/affiliate/affiliate-tracking";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { canBookDirect } from "@/lib/booking-link-state";
import { bookingWords } from "@/lib/booking-words";
import React, { useEffect, useId, useRef, useState } from "react";
import { DetailDialog } from "@/components/common/DetailDialog";
import { DialogTitle } from "@/components/ui/dialog";
import {
  Clock,
  Home,
  FlaskConical,
  CheckCircle,
  X,
  Syringe,
  Scale,
  Building2,
} from "lucide-react";
import { getProviderMeta } from "@/constants/providerMeta";
import { getTestDetailUrl } from "@/utils/providerRoutes";
import { getProviderLogo } from "@/constants/providers";
import { ProviderRatingBadge } from "@/components/providers/ProviderRatingBadge";
import {
  AccreditationChips,
  AccreditationDetailList,
  useHasAccreditation,
} from "@/components/providers/AccreditationBadges";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { compareStore, useCompareItems } from "@/stores/compareStore";
import { MAX_COMPARE_IDS } from "@/lib/compareUrl";
import type { CompareTestData } from "@/types";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";
import { stripCollectionFeeText } from "@/lib/resolve-test-fields";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
import { cardDescription } from "@/lib/test-summary";
import { displayTurnaround } from "@/lib/resolve-test-fields";
import { baseTestId } from "@/lib/collectionVariants";
import { formatTestCardHeadline } from "@/utils/format-test-card-headline";
import { TestCardImage } from "@/components/tests/test-card-image";
import { resolveTestCardImage } from "@/lib/resolve-test-card-image";
import { describeSampleType } from "@/lib/sampleType";
import { providerDescriptionExcerpt } from "@/lib/provider-description-excerpt";

/** The words of a Compare button that can take no more tests. */
const COMPARE_FULL_TEXT = "Compare full";
const COMPARE_FULL_REASON = `Compare full: you can compare ${MAX_COMPARE_IDS} tests. Remove one to add this one.`;

/** Largest rendered width of the card's product image, in CSS pixels. */
const CARD_IMAGE_DISPLAY_WIDTH = 325;
const CARD_IMAGE_SIZES =
  "(min-width: 1024px) 300px, (min-width: 640px) 40vw, calc(100vw - 90px)";
import { trackFunnelEvent } from "@/lib/funnelTracking";
import {
  categoryMenuIconFor,
  textSafeAccent,
} from "@/components/header/menuIcons";
import { readableOnOwnTint } from "@/lib/contrast";
import { categoryLabel } from "@/lib/category-label";

// ─── Design tokens (kept inline to mirror AtHomeTestsPage exactly) ───────────
const UTC_NAVY = "#081129";
const UTC_TURQUOISE = "#22c0d4";
const UTC_PINK = "#e70d69";
/** Pink for small text on a pink tint, where UTC_PINK is 4.22:1. */
const UTC_PINK_ON_TINT = "#c40a5a";
/** How much of its colour a category label has behind it. */
const CATEGORY_TINT = 0.1;
const UTC_TINT = "#f0f4fa";

// ─── Universal test data ─────────────────────────────────────────────────────
export interface UniversalTestData {
  id: string;
  provider_id: string;
  test_name: string;
  category?: string | null;
  category_color?: string | null;
  /** The provider's words: undefined until they are read, null when none. */
  description?: string | null;
  /** The provider's price for the test alone. Shown through priceHeadline(). */
  price?: number | null;
  /**
   * The routes this card covers, cheapest first, each with its own whole
   * price. Required, so no surface can show a price and drop its collection
   * fee. Null means the routes are not known, and the card says so.
   */
  collection_routes: readonly RouteOffer[] | null;
  turnaround_days_text?: string | null;
  sample_type?: string | null;
  /** Human-readable collection detail, e.g. "Venous blood draw at a Goodbody clinic" */
  collection_method?: string | null;
  /** What the count actually measures: biomarkers | cancers | allergens | conditions */
  measurement_type?: string | null;
  biomarker_count?: number | null;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  count_label?: string | null;
  biomarkers_list?: { value: string }[] | string[] | null;

  symptoms?: string[] | null;
  who_should_test?: string | null;
  url?: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  /** Provider product image shown as the card's resting state. */
  image_url?: string | null;
  /** True when image_url is an on-brand generic stock photo, not a provider product photo */
  image_is_stock?: boolean | null;

  is_popular?: boolean;
  /** Null when the listing does not say. */
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  is_addon?: boolean;
  purchase_notes?: string | null;
}

/** The provider's words for the card, or a sentence from the listing's data. */
const summaryFor = (test: UniversalTestData, providerName?: string) =>
  cardDescription(test.description, {
    testName: test.test_name,
    providerName: providerName ?? null,
    measurementCount: test.biomarker_count ?? null,
    measurementType: test.measurement_type ?? null,
    // The words beside it on the card, so a panel is no "1 biomarker" here.
    measurementLabel: test.biomarker_count
      ? measuredLabel(test)
      : (test.count_label ?? null),
    sampleType:
      describeCardSample(test).token === "capillary"
        ? describeCardSample(test).label
        : (test.sample_type ?? null),
    collectionMethod: test.collection_method ?? null,
    turnaroundText: displayTurnaround(test.turnaround_days_text),
    category: categoryLabel(test.category),
    homeKitAvailable: test.home_kit_available ?? null,
    clinicVisitAvailable: test.clinic_visit_available ?? null,
  });

// ─── Helpers ─────────────────────────────────────────────────────────────────
// normalizeBiomarkers now lives in @/utils/normalize-biomarkers (shared).

/**
 * The view gives every capillary sample one token. The device is named only
 * when the listing's own words name it.
 */
function describeCardSample(t: UniversalTestData) {
  const info = describeSampleType(t.sample_type);
  if (info.token !== "capillary") return info;
  return describeSampleType(
    [t.sample_type, t.collection_method].find((text) =>
      /quick\s?draw/i.test(text ?? ""),
    ) ?? "Capillary blood",
  );
}

/** Short, honest sample/collection descriptor for the compact card. */
function collectionLabel(t: UniversalTestData): string {
  if (t.is_addon) return "Same sample as the main test";
  const summary = routeSummary(t.collection_routes);
  if (summary) return summary;
  const info = describeCardSample(t);
  if (info.token === "venous") return "Venous draw";
  if (info.token && info.label) return info.label;
  if (t.home_kit_available && t.clinic_visit_available) return "Home or clinic";
  if (t.home_kit_available) return "At-home kit";
  if (t.clinic_visit_available) return "Clinic visit";
  return "Collection not stated";
}

/** Full collection detail for the detail modal — never guesses. */
function collectionDetail(t: UniversalTestData): string {
  if (t.is_addon) return "Same sample as the main test";
  if (t.collection_routes?.length === 1)
    return routeDetail(t.collection_routes[0]);
  const summary = routeSummary(t.collection_routes);
  if (summary) return summary;
  const method = stripCollectionFeeText(t.collection_method);
  if (method) return method;

  const info = describeCardSample(t);
  const sample =
    info.token === "finger_prick"
      ? "Finger-prick blood sample"
      : info.label || null;
  const setting =
    t.home_kit_available && t.clinic_visit_available
      ? "home kit or clinic appointment"
      : t.home_kit_available
        ? "home kit"
        : t.clinic_visit_available
          ? "in-clinic appointment"
          : null;
  if (sample && setting) return `${sample}, ${setting}`;
  if (sample) return sample;
  if (setting) return setting.charAt(0).toUpperCase() + setting.slice(1);
  return "Collection method not stated by this provider";
}

function toCompareData(t: UniversalTestData): CompareTestData {
  const meta = getProviderMeta(t.provider_id);
  const logo = getProviderLogo(t.provider_id) || meta.logo || "";
  return {
    // Never persist a synthetic `id::route` variant id: compare links are shared
    // and re-resolved against the catalogue by real row id.
    id: baseTestId(t.id),
    name: t.test_name,
    provider: meta.displayName,
    price: t.price ?? null,
    collection_routes: t.collection_routes,
    is_addon: t.is_addon,
    category: t.category || "",
    description: t.description || "",
    available: true,
    features: {
      turnaround: displayTurnaround(t.turnaround_days_text) ?? "",
      collection: collectionLabel(t),
    },
    providerLogo: logo,
    biomarkerCount: t.biomarker_count ?? undefined,
    countLabel: t.count_label ?? null,
    url: t.url || undefined,
  };
}

// ─── Detail Modal ────────────────────────────────────────────────────────────
export const UniversalTestDetailModal: React.FC<{
  test: UniversalTestData;
  onClose: () => void;
  /** Gets the focus back when the element that opened the details cannot. */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}> = ({ test, onClose, returnFocusTo }) => {
  const providerDescription = test.description?.trim() ?? "";
  const aboutExcerpt = providerDescriptionExcerpt(providerDescription);
  const meta = getProviderMeta(test.provider_id);
  const logo = getProviderLogo(test.provider_id) || meta.logo;
  const biomarkers = normalizeBiomarkers(test.biomarkers_list);
  const compareItems = useCompareItems();
  const inCompare = compareItems.some((c) => c.id === baseTestId(test.id));
  const compareFull = !inCompare && compareItems.length >= MAX_COMPARE_IDS;
  const handleCompareToggle = () => compareStore.toggle(toCompareData(test));
  const noun = measuredNoun(test);
  const headline = priceHeadline(test);
  const others = otherRoutes(test);
  const hasAccreditation = useHasAccreditation(test.provider_id);
  const soldOut = useSoldOutTests().isSoldOut(test.id);
  const words = bookingWords(test, {
    providerName: meta.displayName,
    testName: test.test_name,
    standalone: {
      text: "Book",
      name: `Book ${test.test_name} on the provider's website (opens in a new tab)`,
    },
  });

  return (
    <DetailDialog
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      className="max-w-2xl"
    >
      <div
        style={{
          background: UTC_NAVY,
          borderRadius: "16px 16px 0 0",
          padding: "24px",
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {logo && (
              <div
                className="rounded-lg flex-shrink-0"
                style={{
                  background: "#fff",
                  width: 44,
                  height: 44,
                  padding: 6,
                }}
              >
                <img
                  width={160}
                  height={64}
                  src={logo}
                  alt={meta.displayName}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = "none";
                  }}
                />
              </div>
            )}
            <div>
              <div
                style={{
                  fontFamily: "'Montserrat',sans-serif",
                  fontWeight: 600,
                  fontSize: 13,
                  color: UTC_TURQUOISE,
                }}
              >
                {meta.displayName}
              </div>
              <DialogTitle
                style={{
                  fontFamily: "'Montserrat',sans-serif",
                  fontWeight: 700,
                  letterSpacing: "normal",
                  fontSize: 20,
                  color: "#fff",
                  lineHeight: 1.2,
                }}
              >
                {normaliseMedicalAcronyms(test.test_name)}
              </DialogTitle>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex-shrink-0 rounded-full p-1.5 hover:bg-white/10 transition-colors"
          >
            <X size={20} color="#fff" />
          </button>
        </div>
        <div className="flex flex-wrap gap-4 mt-4">
          <div>
            <div
              style={{
                color: UTC_PINK,
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 700,
                fontSize: 28,
              }}
            >
              {headline.text}
            </div>
            <div
              style={{
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                fontFamily: "Montserrat,sans-serif",
              }}
            >
              {headline.label}
            </div>
            {headline.note && (
              <div
                style={{
                  color: "#fbbf24",
                  fontSize: 12,
                  fontFamily: "Montserrat,sans-serif",
                  marginTop: 2,
                }}
              >
                {headline.note}
              </div>
            )}
            {others.length > 0 && (
              <ul
                aria-label="Other ways to give your sample"
                style={{
                  marginTop: 8,
                  color: "#fff",
                  fontSize: 13,
                  fontFamily: "Montserrat,sans-serif",
                }}
              >
                {others.map((offer) => (
                  <li key={offer.route} style={{ marginTop: 2 }}>
                    <strong>{routePriceText(offer)}</strong> {offer.label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {displayTurnaround(test.turnaround_days_text) && (
            <div className="flex items-center gap-1.5">
              <Clock size={14} color={UTC_TURQUOISE} />
              <div>
                <div
                  style={{
                    color: "#fff",
                    fontSize: 13,
                    fontFamily: "Montserrat,sans-serif",
                  }}
                >
                  {displayTurnaround(test.turnaround_days_text)}
                </div>
                <div style={{ color: "rgba(255,255,255,0.5)", fontSize: 12 }}>
                  Turnaround
                </div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <FlaskConical size={14} color={UTC_TURQUOISE} />
            <div>
              <div
                style={{
                  color: "#fff",
                  fontSize: 13,
                  fontFamily: "Montserrat,sans-serif",
                }}
              >
                {measuredLabel(test) ??
                  `${noun.plural.charAt(0).toUpperCase()}${noun.plural.slice(1)} not stated`}
              </div>
              <div style={{ color: "rgba(255,255,255,0.5)", fontSize: 12 }}>
                {test.count_label ||
                (test.biomarker_count != null && test.biomarker_count > 0)
                  ? noun.caption
                  : "By this provider"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Syringe size={14} color={UTC_TURQUOISE} />
            <div>
              <div
                style={{
                  color: "#fff",
                  fontSize: 13,
                  fontFamily: "Montserrat,sans-serif",
                }}
              >
                {collectionDetail(test)}
              </div>
              <div style={{ color: "rgba(255,255,255,0.5)", fontSize: 12 }}>
                Collection
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <section>
          <h4 className="text-xs font-semibold text-brand-navy uppercase tracking-wider mb-2">
            About this test
          </h4>
          <p className="text-sm text-brand-navy/80 leading-relaxed whitespace-pre-line break-words">
            {aboutExcerpt || "Provider description unavailable."}
          </p>
          {providerDescription !== aboutExcerpt && (
            <details key={test.id} className="mt-3 text-brand-navy">
              <summary className="cursor-pointer text-sm font-semibold underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
                Read full description
              </summary>
              <p className="mt-2 text-sm text-brand-navy/80 leading-relaxed whitespace-pre-line break-words">
                {providerDescription}
              </p>
            </details>
          )}
        </section>

        {test.who_should_test && (
          <div>
            <div
              style={{
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 600,
                fontSize: 13,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: UTC_NAVY,
                marginBottom: 8,
              }}
            >
              Who the provider says it is for
            </div>
            <p
              style={{
                fontFamily: "Montserrat,sans-serif",
                fontSize: 14,
                color: "#475569",
                lineHeight: 1.6,
              }}
            >
              {test.who_should_test}
            </p>
          </div>
        )}

        <BiomarkerChipList
          biomarkers={biomarkers}
          publishedCount={test.biomarker_count}
          countLabel={test.count_label}
          noun={noun.plural}
        />

        {(test.symptoms || []).length > 0 && (
          <div>
            <div
              style={{
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 600,
                fontSize: 13,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: UTC_NAVY,
                marginBottom: 8,
              }}
            >
              Related Symptoms
            </div>
            <div className="flex flex-wrap gap-2">
              {(test.symptoms || []).map((s, i) => (
                <span
                  key={i}
                  style={{
                    background: "#fff5f9",
                    color: UTC_PINK_ON_TINT,
                    border: `1px solid ${UTC_PINK}30`,
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    padding: "4px 10px",
                    borderRadius: 20,
                  }}
                >
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* From the accreditation record only. A provider the record does
              not show has no section here. */}
        {hasAccreditation && (
          <div>
            <div
              style={{
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 600,
                fontSize: 13,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: UTC_NAVY,
                marginBottom: 8,
              }}
            >
              Accreditation and registration
            </div>
            <AccreditationDetailList
              providerId={test.provider_id}
              showLinks={false}
              className="font-[Montserrat,sans-serif] text-[13px] text-slate-600"
            />
          </div>
        )}

        <div
          style={{
            background: UTC_TINT,
            borderLeft: `3px solid ${UTC_TURQUOISE}`,
            borderRadius: 6,
            padding: "12px 14px",
          }}
        >
          <p
            style={{
              fontFamily: "Montserrat,sans-serif",
              fontSize: 12,
              color: "#475569",
              margin: 0,
            }}
          >
            YourHealth Checkup is an independent comparison platform. We do not
            provide medical advice. Always confirm test details, pricing, and
            availability directly with the provider before booking.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            onClick={handleCompareToggle}
            aria-disabled={compareFull || undefined}
            aria-label={compareFull ? COMPARE_FULL_REASON : undefined}
            title={compareFull ? COMPARE_FULL_REASON : undefined}
            className="flex items-center justify-center gap-2 rounded-full"
            style={{
              background: inCompare ? UTC_TURQUOISE : "#fff",
              color: UTC_NAVY,
              border: `2px solid ${UTC_TURQUOISE}`,
              fontFamily: "'Montserrat',sans-serif",
              fontWeight: 700,
              fontSize: 15,
              padding: "14px 24px",
              flex: 1,
              cursor: "pointer",
              transition: "all 150ms",
            }}
          >
            {inCompare
              ? "\u2713 In Compare"
              : compareFull
                ? COMPARE_FULL_TEXT
                : "+ Compare"}
          </button>
          {soldOut ? (
            <SoldOutNotice className="flex-1 px-6 py-3.5 text-[15px]" />
          ) : canBookDirect(test.url, test.url_verified) ? (
            <a
              href={test.url}
              target="_blank"
              rel={providerUrlRel(test.url)}
              aria-label={words.name}
              data-affiliate-test-id={baseTestId(test.id)}
              onClick={() => {
                void trackFunnelEvent("provider_click", {
                  provider_id: test.provider_id,
                  test_id: baseTestId(test.id),
                });
              }}
              className="flex items-center justify-center gap-2 rounded-full text-center"
              style={{
                background: UTC_PINK,
                color: "#fff",
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 700,
                fontSize: 15,
                padding: "14px 24px",
                textDecoration: "none",
                flex: 1,
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = "#c40a5a")
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = UTC_PINK)
              }
            >
              {words.text}
            </a>
          ) : (
            <a
              href={`/contact?test=${encodeURIComponent(baseTestId(test.id))}`}
              aria-label={`Enquire about ${test.test_name}`}
              className="flex items-center justify-center gap-2 rounded-full"
              style={{
                background: UTC_PINK,
                color: "#fff",
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 700,
                fontSize: 15,
                padding: "14px 24px",
                textDecoration: "none",
                flex: 1,
              }}
            >
              Enquire
            </a>
          )}
        </div>
        {!soldOut && canBookDirect(test.url, test.url_verified) && (
          <AffiliateCommissionNote className="mt-2 text-center" />
        )}
        <p className="mt-3 text-center">
          <a
            href={getTestDetailUrl(test.provider_id, baseTestId(test.id))}
            className="text-sm font-semibold underline underline-offset-2"
            style={{ color: UTC_NAVY }}
          >
            Open the full page for this test
          </a>
        </p>
      </div>
    </DetailDialog>
  );
};

// ─── Card ────────────────────────────────────────────────────────────────────
export interface UniversalTestCardProps {
  test: UniversalTestData;
  priority?: boolean | "eager";
  imageSizes?: string;
  /** Display-only title override. The underlying catalogue name remains unchanged. */
  headline?: string;
  /** Optional override for the click handler. If omitted, opens the detail modal. */
  onOpenDetail?: () => void;
  className?: string;
}

export const UniversalTestCard: React.FC<UniversalTestCardProps> = (props) =>
  isExcludedListing(props.test.provider_id, props.test.test_name) ? null : (
    <UniversalTestCardInner
      {...props}
      test={{ ...props.test, is_addon: isTestAddon(props.test) }}
    />
  );

const UniversalTestCardInner: React.FC<UniversalTestCardProps> = ({
  test,
  headline,
  priority = false,
  imageSizes = CARD_IMAGE_SIZES,
  onOpenDetail,
  className,
}) => {
  const cardHeadline = formatTestCardHeadline(headline ?? test.test_name);
  const titleId = useId();
  const detailsLink = useRef<HTMLAnchorElement | null>(null);
  const bookable = canBookDirect(test.url, test.url_verified);
  const [internalOpen, setInternalOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const hoverIntentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meta = getProviderMeta(test.provider_id);
  const logo = getProviderLogo(test.provider_id) || meta.logo;
  const biomarkers = normalizeBiomarkers(test.biomarkers_list);
  const compareItems = useCompareItems();
  const inCompare = compareItems.some((c) => c.id === baseTestId(test.id));
  const compareFull = !inCompare && compareItems.length >= MAX_COMPARE_IDS;
  // The database's label for the test, so one test reads the same everywhere.
  // The menu gives the colour and the icon only.
  const categoryName = categoryLabel(test.category);
  const categoryMeta = categoryMenuIconFor(test.category);
  const categoryColor = test.category_color || categoryMeta.color;
  const categoryLabelColor = readableOnOwnTint(
    textSafeAccent(categoryColor),
    CATEGORY_TINT,
  );
  const CategoryIcon = categoryMeta.Icon;
  const noun = measuredNoun(test);
  const summary = summaryFor(test, meta.displayName);
  const shownPrice = priceHeadline(test);
  const others = otherRoutes(test);
  const soldOut = useSoldOutTests().isSoldOut(test.id);
  const words = bookingWords(test, {
    providerName: meta.displayName,
    testName: test.test_name,
    standalone: { text: "Book", name: `Book ${test.test_name}` },
  });
  // The longer words take a line of their own.
  const wideAction = words.isAddon && bookable && !soldOut;

  useEffect(
    () => () => {
      if (hoverIntentTimer.current) clearTimeout(hoverIntentTimer.current);
    },
    [],
  );

  const beginHoverIntent = () => {
    if (hoverIntentTimer.current) clearTimeout(hoverIntentTimer.current);
    hoverIntentTimer.current = setTimeout(() => setShowDetails(true), 350);
  };

  const endHoverIntent = () => {
    if (hoverIntentTimer.current) clearTimeout(hoverIntentTimer.current);
    hoverIntentTimer.current = null;
    setShowDetails(false);
  };

  const handleOpen = () => {
    if (onOpenDetail) onOpenDetail();
    else setInternalOpen(true);
  };
  /** The test's own page: /provider/<provider>/tests/<id>. */
  const detailUrl = getTestDetailUrl(test.provider_id, baseTestId(test.id));

  const handleCompare = (e: React.MouseEvent) => {
    e.stopPropagation();
    compareStore.toggle(toCompareData(test));
  };

  const handleBook = (e: React.MouseEvent) => {
    e.stopPropagation();
    void trackFunnelEvent("provider_click", {
      provider_id: test.provider_id,
      test_id: baseTestId(test.id),
    });
    // url_verified is explicitly false only after a failed scraper_alerts URL health check —
    // undefined/null (not selected by this caller's query, or never checked) still opens the URL
    // as before, so this only ever tightens behaviour where the data is actually known-bad.
    if (canBookDirect(test.url, test.url_verified)) {
      openAffiliateUrl(test.url, {
        placement: "card",
        // The listing id of a split card, "<id>::home_kit", names no test: the
        // click endpoint refuses it and the click is lost.
        testId: baseTestId(test.id),
      });
    } else {
      window.location.href = `/contact?test=${encodeURIComponent(baseTestId(test.id))}`;
    }
  };

  return (
    <>
      {/* Not a control itself: a press anywhere on the card opens the details as
          a shortcut for the "View details" link, which a keyboard and a screen
          reader use. The buttons inside it stay buttons. */}
      <article
        data-testid="universal-test-card"
        aria-labelledby={titleId}
        onClick={handleOpen}
        className={`group cursor-pointer rounded-2xl bg-white w-full h-full flex flex-col overflow-hidden ${className || ""}`}
        style={{
          border: `1px solid ${inCompare ? UTC_NAVY : "rgba(34,192,212,0.35)"}`,
          boxShadow: inCompare
            ? `inset 4px 0 0 ${UTC_NAVY}, 0 0 0 1px rgba(8,17,41,0.10), 0 6px 20px rgba(8,17,41,0.14)`
            : "0 0 0 1px rgba(34,192,212,0.18), 0 6px 20px rgba(34,192,212,0.14)",
          transition: "border-color 200ms, box-shadow 200ms, transform 200ms",
        }}
        onMouseEnter={(e) => {
          beginHoverIntent();
          (e.currentTarget as HTMLElement).style.borderColor = inCompare
            ? UTC_NAVY
            : UTC_TURQUOISE;
          (e.currentTarget as HTMLElement).style.boxShadow = inCompare
            ? `inset 4px 0 0 ${UTC_NAVY}, 0 0 0 1px rgba(8,17,41,0.16), 0 12px 30px rgba(8,17,41,0.20)`
            : "0 0 0 1px rgba(34,192,212,0.32), 0 12px 32px rgba(34,192,212,0.28)";
          (e.currentTarget as HTMLElement).style.transform = "translateY(-2px)";
        }}
        onMouseLeave={(e) => {
          endHoverIntent();
          (e.currentTarget as HTMLElement).style.borderColor = inCompare
            ? UTC_NAVY
            : "rgba(34,192,212,0.35)";
          (e.currentTarget as HTMLElement).style.boxShadow = inCompare
            ? `inset 4px 0 0 ${UTC_NAVY}, 0 0 0 1px rgba(8,17,41,0.10), 0 6px 20px rgba(8,17,41,0.14)`
            : "0 0 0 1px rgba(34,192,212,0.18), 0 6px 20px rgba(34,192,212,0.14)";
          (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
        }}
        onFocus={() => setShowDetails(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setShowDetails(false);
        }}
      >
        {/* Accent stripe */}
        <div
          style={{
            height: 4,
            background: meta.color || UTC_TURQUOISE,
            flexShrink: 0,
          }}
        />

        {/* Two-state stack: product image at rest, detail card on hover/focus */}
        <div className="relative flex flex-1 flex-col">
          {/* Product image layer. It repeats the name, provider and price of the
              body below, so assistive technology reads the body only. */}
          <div
            aria-hidden="true"
            className={`absolute inset-0 z-10 flex flex-col bg-white transition-opacity duration-[1500ms] ease-in-out motion-reduce:transition-none ${showDetails ? "opacity-0 pointer-events-none" : "opacity-100"}`}
          >
            {test.is_addon && (
              <span
                className="absolute left-3 top-3 z-20"
                style={{
                  background: "#fffbeb",
                  color: "var(--color-addon-foreground)",
                  border: "1px solid #fbbf2480",
                  fontFamily: "'Montserrat',sans-serif",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 20,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Add-on
              </span>
            )}
            <div className="flex flex-1 items-center justify-center overflow-hidden px-4 py-2">
              <TestCardImage
                imageUrl={resolveTestCardImage({
                  providerId: test.provider_id,
                  isAddon: test.is_addon,
                  imageUrl: test.image_is_stock ? null : test.image_url,
                  testName: test.test_name,
                })}
                testName={test.test_name}
                providerName={meta.displayName}
                priority={priority}
                displayWidth={CARD_IMAGE_DISPLAY_WIDTH}
                sizes={imageSizes}
              />
            </div>

            {/* Caption strip */}
            <div className="flex items-end justify-between gap-3 border-t border-brand-navy px-4 py-3">
              <div className="min-w-0">
                <div
                  className="line-clamp-2 min-h-[2.6em]"
                  style={{
                    fontFamily: "'Montserrat',sans-serif",
                    fontWeight: 700,
                    fontSize: 14,
                    lineHeight: 1.3,
                    color: UTC_NAVY,
                  }}
                >
                  {cardHeadline}
                </div>
                <div
                  className="truncate"
                  style={{
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    color: UTC_NAVY,
                    marginTop: 2,
                  }}
                >
                  {meta.displayName}
                </div>
              </div>
              <div className="max-w-[46%] flex-shrink-0 text-right">
                <div
                  style={{
                    fontFamily: "'Montserrat',sans-serif",
                    fontWeight: 800,
                    fontSize: shownPrice.amount == null ? 13 : 18,
                    lineHeight: 1.2,
                    color: UTC_PINK,
                  }}
                >
                  {shownPrice.text}
                </div>
                <div
                  data-testid="price-route"
                  style={{
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    lineHeight: 1.25,
                    color: UTC_NAVY,
                    marginTop: 2,
                  }}
                >
                  {shownPrice.shortLabel}
                </div>
              </div>
            </div>
          </div>

          {/* "View details": the accessible route on touch devices, and a
              real link to the test's own page. A plain click opens the
              details here; a new-tab click, a search engine and a browser
              without scripts follow the address. Until 30/12/2026 no card
              held a link to any of the test pages. */}
          <a
            ref={detailsLink}
            href={detailUrl}
            aria-label={`View details of ${test.test_name}`}
            onClick={(e) => {
              e.stopPropagation();
              if (
                e.defaultPrevented ||
                e.button !== 0 ||
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey ||
                e.altKey
              )
                return;
              e.preventDefault();
              handleOpen();
            }}
            // Transparent 44px hit area around the small visual pill.
            className={`absolute right-1 top-1 z-20 flex min-h-11 min-w-11 items-center justify-center p-2 transition-opacity duration-[1500ms] ease-in-out motion-reduce:transition-none focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:duration-0 ${showDetails ? "opacity-0 pointer-events-none" : "opacity-100"}`}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              textDecoration: "none",
            }}
          >
            <span
              style={{
                background: "rgba(8,17,41,0.86)",
                color: "#ffffff",
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 700,
                fontSize: 12,
                padding: "5px 10px",
                borderRadius: 20,
              }}
            >
              View details
            </span>
          </a>

          {/* Body */}
          <div
            className={`relative z-0 flex flex-1 flex-col p-4 transition-[opacity,transform] duration-[1500ms] ease-in-out motion-reduce:transition-none ${showDetails ? "opacity-100 translate-y-0 pointer-events-auto" : "opacity-0 translate-y-1 pointer-events-none"}`}
          >
            {/* Provider row */}
            <div className="flex items-center justify-between mb-2 min-h-[40px] flex-shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  style={{
                    width: 40,
                    height: 44,
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 8,
                    padding: 4,
                    flexShrink: 0,
                  }}
                  className="flex items-center justify-center"
                >
                  {logo ? (
                    <img
                      width={160}
                      height={64}
                      src={logo}
                      alt={meta.displayName}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.visibility =
                          "hidden";
                      }}
                    />
                  ) : null}
                </div>
                <span
                  className="truncate"
                  style={{
                    fontFamily: "'Montserrat',sans-serif",
                    fontWeight: 700,
                    fontSize: 14,
                    lineHeight: 1.2,
                    letterSpacing: "-0.01em",
                    color: UTC_NAVY,
                  }}
                >
                  {meta.displayName}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                {test.is_addon && (
                  <span
                    style={{
                      background: "#fffbeb",
                      color: "var(--color-addon-foreground)",
                      border: "1px solid #fbbf2480",
                      fontFamily: "'Montserrat',sans-serif",
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 20,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    Add-on
                  </span>
                )}
                <span
                  aria-hidden={!test.is_popular}
                  style={{
                    background: "#fff5f9",
                    color: UTC_PINK_ON_TINT,
                    border: `1px solid ${UTC_PINK}30`,
                    fontFamily: "'Montserrat',sans-serif",
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 20,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    visibility: test.is_popular ? "visible" : "hidden",
                  }}
                >
                  Popular
                </span>
              </div>
            </div>

            {/* Provider trust row */}
            {(() => {
              const isHome =
                !!test.home_kit_available && !test.clinic_visit_available;
              const isClinic =
                !!test.clinic_visit_available && !test.home_kit_available;
              return (
                <div
                  className="flex items-center gap-2 mb-2 flex-wrap"
                  style={{
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    color: UTC_NAVY,
                    minHeight: 18,
                  }}
                >
                  <ProviderRatingBadge provider={test.provider_id} />
                  <AccreditationChips providerId={test.provider_id} />
                  <span
                    className="flex items-center gap-0.5 ml-auto"
                    aria-hidden="true"
                  >
                    {isHome ? (
                      <Home size={12} />
                    ) : isClinic ? (
                      <Building2 size={12} />
                    ) : (
                      <Syringe size={12} />
                    )}
                  </span>
                </div>
              );
            })()}

            {/* Title */}
            <h3
              id={titleId}
              className="line-clamp-2 mt-0 mb-1"
              style={{
                fontFamily: "'Montserrat',sans-serif",
                fontWeight: 700,
                fontSize: 15,
                color: UTC_NAVY,
                lineHeight: 1.3,
                minHeight: "calc(15px * 1.3 * 2)",
              }}
            >
              {cardHeadline}
            </h3>

            {/* Add-on purchase requirement (provider wording, verbatim) */}
            {test.is_addon && test.purchase_notes && (
              <p
                className="line-clamp-2 mb-1"
                style={{
                  fontFamily: "Montserrat,sans-serif",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#b45309",
                  lineHeight: 1.4,
                }}
              >
                {test.purchase_notes}
              </p>
            )}

            {/* Category */}
            <div className="mb-2 min-h-[18px] overflow-hidden">
              {categoryName && (
                <span
                  data-testid="category-accent-pill"
                  data-category={categoryName}
                  className="inline-flex max-w-full items-center gap-1 truncate"
                  style={{
                    background: `${categoryColor}1a`,
                    color: categoryLabelColor,
                    fontFamily: "'Montserrat',sans-serif",
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "2px 10px",
                    borderRadius: 20,
                  }}
                >
                  <CategoryIcon
                    aria-hidden="true"
                    size={12}
                    strokeWidth={2.25}
                    color={categoryColor}
                  />
                  <span className="truncate">{categoryName}</span>
                </span>
              )}
            </div>

            {/* Description */}
            <p
              className="line-clamp-2 mb-3"
              style={{
                fontFamily: "Montserrat,sans-serif",
                fontSize: 13,
                color: UTC_NAVY,
                lineHeight: 1.5,
                minHeight: "calc(13px * 1.5 * 2)",
              }}
            >
              {summary?.fromListing && (
                <span style={{ fontWeight: 600 }}>From the listing: </span>
              )}
              {summary?.text}
            </p>

            {/* Biomarker chips */}
            <div
              className="flex flex-wrap gap-1.5 mb-3"
              style={{ minHeight: 22 }}
            >
              {biomarkers.slice(0, 3).map((b, i) => (
                <span
                  key={i}
                  className="truncate"
                  style={{
                    background: UTC_TINT,
                    color: UTC_NAVY,
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    padding: "2px 8px",
                    borderRadius: 12,
                    maxWidth: "100%",
                  }}
                >
                  {normaliseMedicalAcronyms(b)}
                </span>
              ))}
              {biomarkers.length > 3 && (
                <span
                  className="flex-shrink-0"
                  style={{
                    background: UTC_TINT,
                    color: UTC_NAVY,
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    padding: "2px 8px",
                    borderRadius: 12,
                  }}
                >
                  +{biomarkers.length - 3}
                </span>
              )}
            </div>

            {/* Stats row */}
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3"
              style={{
                fontFamily: "Montserrat,sans-serif",
                fontSize: 12,
                color: UTC_NAVY,
                minHeight: 20,
              }}
            >
              <span className="inline-flex min-w-0 max-w-full items-center gap-1 break-words [&_svg]:shrink-0">
                <FlaskConical size={12} color={UTC_TURQUOISE} />
                {measuredLabel(test) ??
                  `${noun.plural.charAt(0).toUpperCase()}${noun.plural.slice(1)} not stated`}
              </span>
              <span className="inline-flex min-w-0 max-w-full items-center gap-1 break-words [&_svg]:shrink-0">
                <Clock size={12} color={UTC_TURQUOISE} />
                {displayTurnaround(test.turnaround_days_text) ??
                  "Result time not stated"}
              </span>
              <span className="inline-flex min-w-0 max-w-full items-center gap-1 break-words [&_svg]:shrink-0">
                <Home size={12} color={UTC_TURQUOISE} />
                {collectionLabel(test)}
              </span>
            </div>

            {/* Spacer */}
            <div className="flex-1" />

            {/* Price of the cheapest route, then every other route */}
            <div
              data-testid="card-prices"
              className="mb-3 pt-3"
              style={{
                borderTop: `1px solid ${UTC_NAVY}`,
                fontFamily: "Montserrat,sans-serif",
                fontSize: 12,
                color: UTC_NAVY,
              }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className="flex-shrink-0"
                  style={{
                    fontFamily: "'Montserrat',sans-serif",
                    fontWeight: 800,
                    fontSize: shownPrice.amount == null ? 14 : 22,
                    lineHeight: 1.2,
                    color: UTC_PINK,
                  }}
                >
                  {shownPrice.text}
                </span>
                <span
                  className="min-w-0 text-right"
                  style={{ fontWeight: 600 }}
                >
                  {shownPrice.label}
                </span>
              </div>
              {others.map((offer) => (
                <div
                  key={offer.route}
                  className="mt-1 flex items-baseline justify-between gap-3"
                >
                  <span className="flex-shrink-0" style={{ fontWeight: 700 }}>
                    {routePriceText(offer)}
                  </span>
                  <span className="min-w-0 text-right">{offer.label}</span>
                </div>
              ))}
              {shownPrice.note && (
                <span
                  className="mt-1.5 inline-block"
                  style={{
                    background: "#fef3c7",
                    color: "var(--color-addon-foreground)",
                    padding: "1px 6px",
                    borderRadius: 8,
                    fontWeight: 600,
                  }}
                >
                  {shownPrice.note}
                </span>
              )}
            </div>

            {/* Purchase notes warning for add-ons */}
            {test.is_addon && test.purchase_notes && (
              <div
                className="mb-3 flex items-start gap-2"
                style={{
                  background: "#fffbeb",
                  border: "1px solid #fbbf2480",
                  borderRadius: 8,
                  padding: "8px 10px",
                }}
              >
                <span
                  style={{
                    color: "var(--color-addon-foreground)",
                    fontSize: 14,
                    flexShrink: 0,
                    lineHeight: 1.3,
                  }}
                >
                  ⚠️
                </span>
                <span
                  style={{
                    fontFamily: "Montserrat,sans-serif",
                    fontSize: 12,
                    color: "#92400e",
                    lineHeight: 1.4,
                  }}
                >
                  {test.purchase_notes}
                </span>
              </div>
            )}

            {/* Buttons */}
            <div
              className={`grid gap-2 ${wideAction ? "grid-cols-1" : "grid-cols-2"}`}
            >
              <button
                onClick={handleCompare}
                aria-pressed={inCompare}
                aria-disabled={compareFull || undefined}
                // "Added" with aria-pressed says the state. The words here are
                // the ones the site holds translations for.
                aria-label={
                  inCompare
                    ? undefined
                    : compareFull
                      ? COMPARE_FULL_REASON
                      : "Add to compare"
                }
                title={compareFull ? COMPARE_FULL_REASON : undefined}
                className="hover-scale aria-disabled:opacity-60"
                style={{
                  background: inCompare ? UTC_NAVY : "rgba(8,17,41,0.06)",
                  color: inCompare ? "#fff" : UTC_NAVY,
                  fontFamily: "'Montserrat',sans-serif",
                  fontWeight: 700,
                  fontSize: 12,
                  height: 44,
                  padding: "0 12px",
                  borderRadius: 20,
                  border: `1.5px solid ${UTC_NAVY}`,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  transition: "all 150ms",
                }}
              >
                {inCompare ? <CheckCircle size={14} /> : <Scale size={14} />}
                {inCompare
                  ? "Added"
                  : compareFull
                    ? COMPARE_FULL_TEXT
                    : "Compare"}
              </button>
              {soldOut ? (
                <SoldOutNotice className="h-11" />
              ) : (
                <button
                  onClick={handleBook}
                  aria-label={
                    bookable ? words.name : `Enquire about ${test.test_name}`
                  }
                  style={{
                    background: UTC_PINK,
                    color: "#fff",
                    fontFamily: "'Montserrat',sans-serif",
                    fontWeight: 700,
                    fontSize: 12,
                    height: 44,
                    padding: "0 12px",
                    borderRadius: 20,
                    border: "none",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = "#c40a5a")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = UTC_PINK)
                  }
                >
                  {bookable ? words.text : "Enquire"}
                </button>
              )}
            </div>
          </div>
        </div>
      </article>

      {internalOpen && !onOpenDetail && (
        <UniversalTestDetailModal
          test={test}
          onClose={() => setInternalOpen(false)}
          returnFocusTo={detailsLink}
        />
      )}
    </>
  );
};
