import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { clinicalReviewNote } from "@/lib/clinical-review";
import { normaliseMedicalAcronyms } from "@/lib/medical-acronyms";
import { measurementNoun, namesHeading } from "@/lib/measured-label";
import { priceRows } from "@/lib/viewPricing";
import type { CollectionFeeType } from "@/lib/comparisonFormat";
import {
  describeBiomarkers,
  panelText,
  resolveTurnaround,
  statedBiomarkerCount,
} from "@/lib/resolve-test-fields";
import { describeSampleType } from "@/lib/sampleType";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import Footer from "@/components/layout/Footer";
import Header from "@/components/layout/Header";
import { Link, useNavigate } from "@/lib/router-compat";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  CheckCircle2,
  Clock,
  Home,
  Building2,
  ExternalLink,
  ArrowLeft,
  FlaskConical,
  Info,
  AlertTriangle,
  Stethoscope,
  HeartPulse,
  Shield,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import SimilarTestsSection from "@/components/tests/SimilarTestsSection";
import { SectionHeading } from "@/components/ui/section-heading";
import { ProviderConfig } from "@/constants/providerTestPageConfig";
import { supabase } from "@/integrations/supabase/client";
import {
  canBookDirect,
  getProviderFallbackUrl,
} from "@/lib/booking-link-state";
import { ProviderBookingLink } from "@/components/booking/ProviderBookingLink";
import { addonPurchaseLine, bookingWords } from "@/lib/booking-words";
import { layOutDescription } from "@/lib/provider-description";
import { sanitiseProviderProse } from "../../../supabase/functions/_shared/scrape/prose";
import {
  getRelatedTestLinks,
  getTestDisplayName,
} from "@/lib/test-display-name";
import { buildTestAboutCopy } from "@/lib/test-about-copy";
import { resolveGalleryImages } from "@/lib/test-gallery";
import { isTestAddon } from "@/lib/test-addon-status";
import { TestImageGallery } from "@/components/tests/TestImageGallery";
import { getProviderLogo, getProviderName } from "@/constants/providers";
import {
  TestProviderPriceTable,
  type ProviderTestOption,
} from "@/components/compare/TestProviderPriceTable";
import {
  AccreditationDetailList,
  useHasAccreditation,
} from "@/components/providers/AccreditationBadges";
import { useProviderAccreditations } from "@/hooks/queries/useProviderAccreditations";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { SOLD_OUT_LABEL } from "@/lib/stock";
import { getProviderContact } from "@/constants/providerContacts";
import RelatedLinks from "@/components/seo/RelatedLinks";
import { resolveCategorySlug } from "@/lib/internal-links";
import {
  otherRoutes,
  priceHeadline,
  routeDetail,
  routeNote,
  routePriceText,
  type RouteOffer,
} from "@/lib/collection-routes";
import { useQuery } from "@tanstack/react-query";
import {
  biomarkerLibraryHref,
  testBiomarkerChipsQuery,
  type TestBiomarkerChip,
} from "@/services/BiomarkerLibraryService";

export interface ProviderTestData {
  id: string;
  test_name: string;
  category: string;
  canonical_category?: string | null;
  category_ids?: string[] | null;
  description: string;
  url: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  price: number | null;
  provider_test_id?: string;
  biomarkers_list?: string[] | null;
  biomarker_count?: number | null;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  count_label?: string | null;
  /** What the count counts: biomarkers, cancers, allergens, conditions, foods. */
  measurement_type?: string | null;
  image_url?: string | null;
  gallery_image_urls?: string[] | null;
  is_addon?: boolean;
  original_price?: number | null;
  discount_percentage?: number | null;
  symptoms?: string[] | null;
  conditions?: string[] | null;
  who_should_test?: string | null;
  sample_type?: string | null;
  collection_method?: string | null;
  collection_fee_type?: CollectionFeeType | null;
  collection_fee_note?: string | null;
  price_checked_at?: string | null;
  collection_fee_amount?: number | null;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: readonly RouteOffer[];
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  turnaround_days_text?: string | null;
  clinical_review_type?: string | null;
  clinical_review_fee?: number | null;
  gp_review_included?: boolean | null;
  total_expected_cost?: number | null;
  /** Provider-verbatim sections captured from the provider's own test page. */
  what_is_tested?: string | null;
  preparation_notes?: string | null;
  test_limitations?: string | null;
}

/**
 * Renders a section exactly as the provider published it. Nothing here is
 * summarised or rewritten — the wording is the provider's own.
 */
function ProviderVerbatimSection({
  title,
  body,
}: {
  title: string;
  body?: string | null;
}) {
  const prose = sanitiseProviderProse(body);
  if (!prose) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
          {prose}
        </p>
        <p className="mt-4 text-xs text-muted-foreground/70">
          Published by the provider. Shown in their own words.
        </p>
      </CardContent>
    </Card>
  );
}

interface ProviderTestDetailTemplateProps {
  test: ProviderTestData | null;
  providerConfig: ProviderConfig;
  isLoading: boolean;
  /** Asks for the test again after a read that failed. Set only then. */
  onRetry?: () => void;
}

// Loading skeleton component
const LoadingSkeleton = () => (
  <div className="min-h-screen bg-white py-12">
    <div className="container mx-auto px-4 max-w-5xl">
      <Skeleton className="h-8 w-32 mb-8" />
      <Skeleton className="h-12 w-3/4 mb-4" />
      <Skeleton className="h-64 w-full mb-8" />
    </div>
  </div>
);

// A page with no test on it: the test is gone, or it could not be read.
const NoTestState = ({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children: ReactNode;
}) => {
  const navigate = useNavigate();

  return (
    <main className="min-h-screen bg-white py-12">
      <div className="container mx-auto px-4 max-w-5xl">
        <Button variant="ghost" onClick={() => navigate(-1)} className="mb-6">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Go Back
        </Button>
        <Card>
          <CardContent className="py-12 text-center">
            <h1 className="type-section-title mb-4">{title}</h1>
            <p className="text-muted-foreground mb-6" role="status">
              {message}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {children}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
};

// The booking card's button, or the provider's website when there is no link
const BookingButton = ({
  testId,
  testUrl,
  urlVerified,
  providerConfig,
  isAddon,
  testName,
}: {
  testId: string;
  testUrl: string;
  isAddon: boolean;
  testName: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  urlVerified?: boolean | null;
  providerConfig: ProviderConfig;
}) => {
  const fallbackUrl = getProviderFallbackUrl(providerConfig.id);

  // No usable address, or our last check of it failed: offer the provider's
  // own website rather than a known-broken link.
  if (!canBookDirect(testUrl, urlVerified)) {
    return (
      <div className="space-y-3">
        <p className="text-xs text-center text-muted-foreground">
          {isAddon
            ? "We do not have a working link to this add-on."
            : "We do not have a working booking link for this test."}
        </p>
        {fallbackUrl && (
          <Button
            variant="outline"
            size="lg"
            className="h-auto min-h-12 w-full whitespace-normal py-2 text-center"
            asChild
          >
            <a
              href={fallbackUrl}
              target="_blank"
              rel={providerUrlRel(fallbackUrl)}
              className="flex items-center justify-center"
            >
              Visit the {providerConfig.name} website
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>
        )}
      </div>
    );
  }

  const words = bookingWords(
    { is_addon: isAddon },
    {
      providerName: providerConfig.name,
      testName,
      standalone: {
        text: "Book",
        name: `Book ${testName} (opens in a new tab)`,
      },
    },
  );

  return (
    <div className="space-y-3">
      <Button
        size="lg"
        className="h-auto min-h-12 w-full whitespace-normal py-2 text-center"
        asChild
      >
        <ProviderBookingLink
          url={testUrl}
          providerId={providerConfig.id}
          testId={testId}
          placement="detail"
          className="flex items-center justify-center"
          aria-label={words.name}
        >
          {words.text}
          <ExternalLink className="ml-2 h-4 w-4 shrink-0" aria-hidden="true" />
        </ProviderBookingLink>
      </Button>

      <AffiliateCommissionNote className="text-center" />
      <p className="text-xs text-center text-muted-foreground">
        {isAddon
          ? addonPurchaseLine(testName, providerConfig.name)
          : `You book on the ${providerConfig.name} website.`}
      </p>

      {/* Fallback option */}
      {fallbackUrl && (
        <div className="pt-2 border-t border-border">
          <p className="text-xs text-center text-muted-foreground mb-2">
            Link not working?
          </p>
          <Button
            variant="outline"
            size="sm"
            className="h-auto min-h-8 w-full whitespace-normal py-1.5 text-center"
            asChild
          >
            <a
              href={fallbackUrl}
              target="_blank"
              rel={providerUrlRel(fallbackUrl)}
              className="flex items-center justify-center text-xs"
            >
              Visit the {providerConfig.name} website
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>
        </div>
      )}
    </div>
  );
};

const lettersOf = (name: string) =>
  name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Whether the library knows a marker by a name its label does not hold. A
 * search finds a test by either name, so the page shows both: a search for
 * "Free T4" finds a test that lists "Free thyroxine", and until 01/01/2027
 * only a mouse held over the name said that they are one marker.
 */
const otherName = (label: string, libraryName: string): boolean => {
  const [own, library] = [lettersOf(label), lettersOf(libraryName)];
  return !own.includes(library) && !library.includes(own);
};

// Biomarkers Section Component — chips come from provider_test_biomarkers
// (provider's raw label) joined to biomarker_library_public by biomarker_id.
const BiomarkersSection = ({
  providerTestId,
  fallbackLabels,
  biomarkerCount,
  countLabel,
  measurementType,
}: {
  providerTestId: string;
  fallbackLabels: string[] | null | undefined;
  biomarkerCount: number | null | undefined;
  countLabel: string | null | undefined;
  measurementType: string | null | undefined;
}) => {
  const [showAll, setShowAll] = useState(false);
  const chipsQ = useQuery(testBiomarkerChipsQuery(providerTestId));
  const linkedChips = chipsQ.data ?? [];
  const chips: TestBiomarkerChip[] =
    linkedChips.length > 0
      ? linkedChips
      : (fallbackLabels ?? []).map((label) => ({ label, entry: null }));

  // The route's loader reads the chips before the page renders. While they are
  // still to come, or when that read failed, the row's own list stands in. No
  // list at all shows no section, never a count of zero.
  if (chips.length === 0) return null;

  // The listing's words come before the names' own order, which can differ.
  const panel = panelText({
    count_label: countLabel,
    biomarker_count: biomarkerCount,
    biomarkers_list: chips.map((c) => c.label),
  });
  const noun = measurementNoun(measurementType).plural;
  const heading = panel
    ? `Biomarkers tested: ${panel}`
    : namesHeading({
        noun,
        named: chips.length,
        stated: biomarkerCount,
        countLabel,
      });
  const visibleChips = showAll ? chips : chips.slice(0, 5);
  const hiddenCount = chips.length - 5;
  const chipClass =
    "flex items-center gap-2 p-2 rounded-md border bg-muted/30 hover:bg-muted/50 transition-colors";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-primary" />
          {heading}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground mb-4">
          The names the provider lists. Linked names open in our biomarker
          library.
        </p>
        <TooltipProvider>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {visibleChips.map((chip, index) => {
              if (!chip.entry) {
                return (
                  <div key={index} className={chipClass}>
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                    <span className="min-w-0 break-words text-sm">
                      {chip.label}
                    </span>
                  </div>
                );
              }
              const entry = chip.entry;
              return (
                <Tooltip key={index}>
                  <TooltipTrigger asChild>
                    <a
                      href={biomarkerLibraryHref(entry.slug)}
                      className={`${chipClass} hover:border-primary`}
                    >
                      <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                      <span className="min-w-0 break-words text-sm">
                        {chip.label}
                        {otherName(chip.label, entry.name) && (
                          <span className="block text-xs text-muted-foreground">
                            In our library: {entry.name}
                          </span>
                        )}
                      </span>
                      <Info className="h-3 w-3 text-muted-foreground shrink-0 ml-auto" />
                    </a>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    <p className="font-semibold">{entry.name}</p>
                    {entry.category && (
                      <p className="text-xs text-muted-foreground">
                        {entry.category}
                      </p>
                    )}
                    {entry.description && (
                      <p className="text-sm mt-1">{entry.description}</p>
                    )}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </TooltipProvider>
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            className="mt-3 inline-flex min-h-6 min-w-6 items-center py-1 text-xs font-semibold text-brand-turquoise-text underline underline-offset-2 hover:text-[#e70d69] transition-colors"
          >
            {showAll ? "Show less" : `Show ${hiddenCount} more`}
          </button>
        )}
      </CardContent>
    </Card>
  );
};

// Symptoms Section Component
const SymptomsSection = ({
  symptoms,
}: {
  symptoms: string[] | null | undefined;
}) => {
  if (!symptoms || symptoms.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-primary" />
          Symptoms the provider lists
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {symptoms.map((symptom, i) => (
            <li key={i} className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary mt-1 shrink-0" />
              <span className="text-sm">{symptom}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};

// Conditions Section Component
const ConditionsSection = ({
  conditions,
}: {
  conditions: string[] | null | undefined;
}) => {
  if (!conditions || conditions.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HeartPulse className="h-5 w-5 text-primary" />
          Conditions the provider lists
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {conditions.map((condition, i) => (
            <li key={i} className="flex items-start gap-2">
              <Shield className="h-4 w-4 text-primary mt-1 shrink-0" />
              <span className="text-sm">{condition}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};

// Add-on Warning Component
const AddonWarning = ({ providerName }: { providerName: string }) => (
  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
    <div className="flex items-start gap-3">
      <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
      <div>
        <p className="font-semibold text-amber-800">Add-on Only</p>
        <p className="text-sm text-amber-700">
          This test can only be purchased when bundled with one of{" "}
          {providerName}'s full test panels. It cannot be ordered on its own.
        </p>
      </div>
    </div>
  </div>
);

const ROUTE_ICONS = {
  home_kit: Home,
  clinic: Building2,
  home_visit: Home,
  self_arranged: Stethoscope,
} as const;

/** The words for a test that states no single number, as its own page has them. */
const panelWords = (row: Parameters<typeof describeBiomarkers>[0]) =>
  row.count_label ??
  (statedBiomarkerCount(row) === null ? describeBiomarkers(row).label : null);

function CollectionOptionsSection({ test }: { test: ProviderTestData }) {
  const { price } = test;
  if (price == null || test.collection_routes.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ways to give your sample</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {test.collection_routes.map((offer, index) => {
          const Icon = ROUTE_ICONS[offer.route];
          const note = routeNote(offer, price);
          return (
            <div key={offer.route}>
              {index > 0 && <Separator className="my-4" />}
              <div className="flex items-start space-x-4">
                <Icon
                  className="h-6 w-6 text-primary mt-1 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="type-card-title">{offer.label}</h3>
                    <span className="shrink-0 font-bold text-brand-navy">
                      {routePriceText(offer)}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    {routeDetail(offer)}.
                  </p>
                  {note && (
                    <p className="text-xs text-muted-foreground mt-1">{note}</p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function ClinicalReviewSection({
  test,
  providerName,
}: {
  test: ProviderTestData;
  providerName: string;
}) {
  // Shown only when the listed row states a review (src/lib/clinical-review.ts).
  const note = clinicalReviewNote(test, providerName);
  if (!note) return null;
  const { label, description } = note;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-primary" />
          Clinical review
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{label}</p>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ProviderTestDetailTemplate({
  test,
  providerConfig,
  isLoading,
  onRetry,
}: ProviderTestDetailTemplateProps) {
  const [otherProviders, setOtherProviders] = useState<ProviderTestOption[]>(
    [],
  );
  const providerWebsite = getProviderFallbackUrl(providerConfig.id);
  // Both come from one read each, made by the root route before the page
  // renders: the accreditation record and the list of sold-out tests.
  const hasAccreditation = useHasAccreditation(providerConfig.id);
  const { badgesFor } = useProviderAccreditations();
  const soldOut = useSoldOutTests().isSoldOut(test?.id);
  const contact = getProviderContact(providerConfig.id);

  useEffect(() => {
    if (!test?.id) return;
    let cancelled = false;

    const fetchComparisons = async () => {
      const { data: ownGroup } = await supabase
        .from("comparison_test_groups")
        .select("group_key")
        .eq("provider_test_id", test.id)
        .maybeSingle();

      const groupKey = ownGroup?.group_key;
      if (!groupKey) return;

      const { data: siblings } = await supabase
        .from("comparison_test_groups")
        .select("provider_test_id, provider_id")
        .eq("group_key", groupKey)
        .neq("provider_test_id", test.id);

      const siblingIds = (siblings ?? [])
        .map((row) => row.provider_test_id)
        .filter((id): id is string => Boolean(id));

      if (siblingIds.length === 0) return;

      const { data: siblingTests } = await supabase
        .from("provider_tests")
        .select(
          "id, provider_id, test_name, is_addon, turnaround_days_text, biomarkers_list, biomarker_count, url, url_verified",
        )
        .in("id", siblingIds)
        .eq("is_active", true);

      // Sibling prices come only from unified_provider_tests; a sibling the
      // view doesn't list is not an active comparable test, so it is dropped.
      const priced = await priceRows(siblingTests ?? []);
      if (cancelled) return;

      const options: ProviderTestOption[] = priced.map((t) => {
        return {
          id: t.id,
          providerId: t.provider_id,
          providerName: getProviderName(t.provider_id),
          listedName: t.test_name,
          price: t.price,
          is_addon: t.is_addon,
          collection_routes: t.collection_routes,
          turnaroundTime: resolveTurnaround(t),
          biomarkerCount: statedBiomarkerCount(t) ?? undefined,
          countLabel: panelWords(t),
          url: t.url || undefined,
          url_verified: t.url_verified ?? null,
        };
      });

      setOtherProviders(options);
    };

    fetchComparisons();
    return () => {
      cancelled = true;
    };
  }, [test?.id]);

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (!test) {
    return (
      <>
        <Header />
        {onRetry ? (
          <NoTestState
            title="We could not load this test"
            message="Our copy of the listing did not answer. Try again in a moment."
          >
            <Button onClick={onRetry}>Try again</Button>
            <Button variant="outline" asChild>
              <Link to={`/provider/${providerConfig.id}`}>
                {providerConfig.name} tests
              </Link>
            </Button>
          </NoTestState>
        ) : (
          <NoTestState
            title="Test not found"
            message={`We do not list this ${providerConfig.name} test. The provider may have removed it.`}
          >
            <Button asChild>
              <Link to="/compare">Browse all tests</Link>
            </Button>
          </NoTestState>
        )}
        <Footer />
      </>
    );
  }

  // Parse biomarkers from JSON if needed
  const biomarkers = Array.isArray(test.biomarkers_list)
    ? test.biomarkers_list.map(normaliseMedicalAcronyms)
    : null;

  // Title, description, og:*, canonical, robots and Product JSON-LD come from
  // the route's server-rendered head().
  const displayName = getTestDisplayName(test.test_name);
  const relatedTestLinks = getRelatedTestLinks(test.test_name);
  const aboutCopy = buildTestAboutCopy({
    testName: displayName,
    providerName: providerConfig.name,
    biomarkers,
    biomarkerCount: test.biomarker_count ?? null,
    measurementType: test.measurement_type,
  });

  // A was price shows only beside a price it is above.
  const wasPrice =
    test.price != null &&
    test.price > 0 &&
    test.original_price != null &&
    test.original_price > test.price
      ? { now: test.price, was: test.original_price }
      : null;
  const biomarkerCount = statedBiomarkerCount(test);
  const biomarkerLabel = describeBiomarkers(test).label;
  const measuredNoun = measurementNoun(test.measurement_type).plural;
  const description = layOutDescription(test.description);
  const bookable = canBookDirect(test.url, test.url_verified);
  const providerLogo =
    providerConfig.logo || getProviderLogo(providerConfig.id);
  const isAddon = isTestAddon({ ...test, provider_id: providerConfig.id });
  const priced = { ...test, is_addon: isAddon };
  const ctaWords = bookingWords(priced, {
    providerName: providerConfig.name,
    testName: displayName,
    standalone: {
      text: "Book this test",
      name: `Book this test: ${displayName} (opens in a new tab)`,
    },
  });
  const headline = priceHeadline(priced);
  const others = otherRoutes(priced);

  return (
    <>
      <Header />

      <main className="min-h-screen bg-white py-12">
        <div className="container mx-auto px-4 max-w-5xl">
          {/* Provider Badge */}
          <div className="mb-6">
            <img
              width={160}
              height={64}
              src={providerLogo}
              alt={providerConfig.name}
              loading="lazy"
              decoding="async"
              className="mb-4 h-12 w-auto max-w-[160px] object-contain"
              onError={(event) => {
                const fallback = getProviderLogo(providerConfig.id);
                if (event.currentTarget.src !== fallback)
                  event.currentTarget.src = fallback;
              }}
            />
            <div className="flex flex-wrap gap-2 mb-2">
              <Badge variant="secondary">{providerConfig.name}</Badge>
              {isAddon && (
                <Badge
                  variant="outline"
                  className="border-amber-500 text-amber-700"
                >
                  Add-on
                </Badge>
              )}
              {soldOut && (
                <Badge
                  variant="outline"
                  data-testid="sold-out-badge"
                  className="border-slate-400 text-slate-700"
                >
                  {SOLD_OUT_LABEL}
                </Badge>
              )}
            </div>
          </div>

          {/* Test Header */}
          <h1 className="type-page-title mb-2">{displayName}</h1>
          {displayName !== test.test_name && (
            <p className="text-sm text-muted-foreground mb-4">
              Provider's test name: {test.test_name}
            </p>
          )}
          {/* The provider's own words, laid out: see layOutDescription(). */}
          {description.lead && (
            <div className="mb-8 text-muted-foreground">
              <p className="text-xl">{description.lead}</p>
              {description.rest.length > 0 && (
                <details className="mt-3">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-2">
                    Read the rest of {providerConfig.name}'s description
                  </summary>
                  <div className="mt-2 space-y-3 leading-relaxed">
                    {description.rest.map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}

          {/* Add-on Warning */}
          {isAddon && <AddonWarning providerName={providerConfig.name} />}

          {/* grid-cols-1 gives the phone layout a 0 minimum, so one wide
              child cannot stretch the column past the screen edge. */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
            {/* Main Content */}
            <div className="md:col-span-2 space-y-8 min-w-0">
              <TestImageGallery
                displayWidth={720}
                sizes="(min-width: 768px) 62vw, calc(100vw - 32px)"
                images={resolveGalleryImages(test, {
                  providerId: providerConfig.id,
                  isAddon,
                  testName: test.test_name,
                })}
                testName={displayName}
                providerName={providerConfig.name}
              />
              {/* About This Test */}
              {/* Said only when the listed row names what the test
                  measures. Not every test is a blood test. */}
              {aboutCopy && (
                <Card>
                  <CardHeader>
                    <CardTitle>About this test</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-muted-foreground">{aboutCopy}</p>
                  </CardContent>
                </Card>
              )}

              {/* Biomarkers Section */}
              <BiomarkersSection
                providerTestId={test.id}
                fallbackLabels={biomarkers}
                biomarkerCount={biomarkerCount}
                countLabel={test.count_label}
                measurementType={test.measurement_type}
              />

              {/* Provider's own detail, verbatim */}
              <ProviderVerbatimSection
                title="What you can learn from this test"
                body={test.what_is_tested}
              />
              <ProviderVerbatimSection
                title="How to prepare"
                body={test.preparation_notes}
              />
              <ProviderVerbatimSection
                title="Test limitations"
                body={test.test_limitations}
              />

              {/* Symptoms Section */}
              <SymptomsSection symptoms={test.symptoms} />

              {/* Conditions Section */}
              <ConditionsSection conditions={test.conditions} />

              {/* Clinical review */}
              <ClinicalReviewSection
                test={test}
                providerName={providerConfig.name}
              />

              {/* Compare Across Providers */}
              {otherProviders.length > 0 && (
                <TestProviderPriceTable
                  testName={test.test_name}
                  providers={[
                    {
                      id: test.id,
                      providerId: providerConfig.id,
                      providerName: providerConfig.name,
                      listedName: test.test_name,
                      price: test.price,
                      is_addon: isAddon,
                      collection_routes: test.collection_routes,
                      turnaroundTime: resolveTurnaround(test),
                      biomarkerCount: biomarkerCount ?? undefined,
                      countLabel: panelWords(test),
                      url: test.url || undefined,
                      url_verified: test.url_verified ?? null,
                    },
                    ...otherProviders,
                  ]}
                />
              )}

              {/* Sample collection options */}
              <CollectionOptionsSection test={test} />

              {/* What the accreditation record shows for this provider.
                  Left out when it shows nothing. */}
              {hasAccreditation && (
                <Card>
                  <CardHeader>
                    <CardTitle>Accreditation and registration</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccreditationDetailList providerId={providerConfig.id} />
                  </CardContent>
                </Card>
              )}

              {/* The provider's range and sample options are counted from
                  its listed tests on its own page. Nothing about a provider
                  is typed here. */}
              <Card>
                <CardHeader>
                  <CardTitle>About {providerConfig.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground">
                    See how many tests we list from {providerConfig.name} and
                    how you can give a sample.
                  </p>
                  <Link
                    to={`/provider/${providerConfig.id}`}
                    className="mt-3 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2"
                  >
                    {providerConfig.name} tests and prices
                  </Link>
                </CardContent>
              </Card>
            </div>

            {/* Sidebar */}
            <div className="space-y-6 min-w-0">
              {/* Booking Card */}
              <Card className="sticky top-6">
                <CardHeader>
                  <CardTitle>
                    {isAddon ? "This add-on" : "Book this test"}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {test.category}
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="text-center py-2">
                    <span className="text-3xl font-bold text-brand-turquoise-text">
                      {headline.text}
                    </span>
                    {headline.amount !== null && (
                      <p className="mt-1 font-semibold">{headline.label}</p>
                    )}
                    {headline.note && (
                      <p className="text-sm text-muted-foreground mt-1">
                        {headline.note}
                      </p>
                    )}
                    {others.length > 0 && (
                      <ul
                        aria-label="Other ways to give your sample"
                        className="mt-2 space-y-1 text-sm"
                      >
                        {others.map((offer) => (
                          <li key={offer.route}>
                            <strong>{routePriceText(offer)}</strong>{" "}
                            {offer.label}
                          </li>
                        ))}
                      </ul>
                    )}
                    {wasPrice && (
                      <p className="mt-2 text-sm text-muted-foreground">
                        Test price £{wasPrice.now.toFixed(2)}, was{" "}
                        <s>£{wasPrice.was.toFixed(2)}</s>
                        {(test.discount_percentage ?? 0) > 0 && (
                          <Badge className="ml-2 bg-green-600 text-white hover:bg-green-700">
                            {test.discount_percentage}% OFF
                          </Badge>
                        )}
                      </p>
                    )}
                  </div>
                  <Separator />

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">
                      Turnaround Time
                    </span>
                    <div className="flex items-center">
                      <Clock className="mr-2 h-4 w-4 shrink-0 text-primary" />
                      <span className="font-semibold">
                        {resolveTurnaround(test)}
                      </span>
                    </div>
                  </div>

                  <Separator />

                  {soldOut ? (
                    <div className="space-y-2 text-center">
                      <SoldOutNotice className="w-full py-2 text-sm" />
                      <p className="text-xs text-muted-foreground">
                        {providerConfig.name} lists this test as sold out.
                      </p>
                    </div>
                  ) : (
                    <BookingButton
                      testId={test.id}
                      testUrl={test.url}
                      urlVerified={test.url_verified}
                      providerConfig={providerConfig}
                      isAddon={isAddon}
                      testName={displayName}
                    />
                  )}
                </CardContent>
              </Card>

              {/* Quick Info Card */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Quick information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div>
                    <p className="font-semibold mb-1">Sample Type</p>
                    <p className="text-muted-foreground">
                      {describeSampleType(test.sample_type).label ??
                        "Not stated"}
                    </p>
                  </div>
                  <Separator />
                  <div>
                    <p className="font-semibold mb-1">
                      {measuredNoun.charAt(0).toUpperCase() +
                        measuredNoun.slice(1)}
                    </p>
                    <p className="text-muted-foreground">{biomarkerLabel}</p>
                  </div>
                  {hasAccreditation && (
                    <>
                      <Separator />
                      <div>
                        <p className="font-semibold mb-1">
                          Accreditation and registration
                        </p>
                        {badgesFor(providerConfig.id).map((badge) => (
                          <p key={badge.key} className="text-muted-foreground">
                            {badge.label}
                          </p>
                        ))}
                      </div>
                    </>
                  )}
                  {(contact.phone || contact.email) && (
                    <>
                      <Separator />
                      <div>
                        <p className="font-semibold mb-1">Support</p>
                        {contact.phone && (
                          <p className="text-muted-foreground">
                            Phone: {contact.phone}
                          </p>
                        )}
                        {contact.email && (
                          <p className="text-muted-foreground">
                            Email: {contact.email}
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Similar Tests Section */}
          <div className="mb-12">
            <SimilarTestsSection
              category={test.canonical_category ?? null}
              categoryIds={test.category_ids}
              currentTestName={test.test_name}
              currentProvider={providerConfig.id}
            />
          </div>

          {/* CTA Card */}
          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="py-8 text-center">
              <SectionHeading
                title={
                  soldOut
                    ? SOLD_OUT_LABEL
                    : isAddon
                      ? "See this add-on"
                      : "Book this test"
                }
                gradientText={
                  soldOut
                    ? ""
                    : ` ${isAddon ? "at" : "with"} ${providerConfig.name}`
                }
                className="mb-4"
              />
              <p className="text-muted-foreground mb-6 max-w-2xl mx-auto">
                {soldOut
                  ? `${providerConfig.name} lists ${test.test_name} as sold out.`
                  : isAddon
                    ? addonPurchaseLine(test.test_name, providerConfig.name)
                    : `Book your ${test.test_name} on the ${providerConfig.name} website. We check prices and availability against its own pages.`}
              </p>
              {soldOut ? (
                <SoldOutNotice className="px-6 py-3 text-sm" />
              ) : bookable ? (
                <Button
                  size="lg"
                  className="h-auto min-h-12 whitespace-normal py-2 text-center"
                  asChild
                >
                  <ProviderBookingLink
                    url={test.url}
                    providerId={providerConfig.id}
                    testId={test.id}
                    placement="detail"
                    aria-label={ctaWords.name}
                  >
                    {ctaWords.text}
                  </ProviderBookingLink>
                </Button>
              ) : providerWebsite ? (
                <Button variant="outline" size="lg" asChild>
                  <a
                    href={providerWebsite}
                    target="_blank"
                    rel={providerUrlRel(providerWebsite)}
                  >
                    Visit the {providerConfig.name} website
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </Button>
              ) : null}
              {!soldOut && bookable && (
                <AffiliateCommissionNote className="mt-3 text-center" />
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      {relatedTestLinks.length > 0 && (
        <nav
          aria-label="Related tests and biomarkers"
          className="container mx-auto px-4 max-w-5xl pb-8"
        >
          <h2 className="type-section-title text-navy mb-3">
            Related tests and biomarkers
          </h2>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {relatedTestLinks.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="text-primary underline underline-offset-4"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <RelatedLinks
        categorySlug={resolveCategorySlug(test.category)}
        providerId={providerConfig.id}
      />

      {/* The footer carries the visible medical disclaimer and the legal,
          complaints and company links. The 765 test pages, which hold the
          booking link, rendered without it until 30/12/2026. */}
      <Footer />
    </>
  );
}
