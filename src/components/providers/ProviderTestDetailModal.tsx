import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { isTestAddon } from "@/lib/test-addon-status";
import { sanitiseProviderProse } from "../../../supabase/functions/_shared/scrape/prose";
import { stripCollectionFeeText } from "@/lib/resolve-test-fields";
import { useNavigate } from "@/lib/router-compat";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  TestTube2,
  Home,
  Check,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { getBranding } from "@/data/providerBranding";
import { detailedProviders } from "@/data/compare/detailedProviders";
import { getGoodbodyTestByName } from "@/data/goodbodyTestDetails";
import type { ProviderTestCardData } from "./ProviderTestCard";
import { compareStore, useCompareItems } from "@/stores/compareStore";
import { compareResultsPath } from "@/lib/compareUrl";
import type { CompareTestData } from "@/types";
import { canBookDirect } from "@/lib/booking-link-state";
import { getProviderLogo } from "@/constants/providers";
import { resolveAccreditationsFromRow } from "@/lib/resolve-test-fields";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
import { providerDescriptionExcerpt } from "@/lib/provider-description-excerpt";
import { describeSampleType } from "@/lib/sampleType";
import {
  otherRoutes,
  priceHeadline,
  routePriceText,
  routeSummary,
} from "@/lib/collection-routes";

interface ProviderTestDetailModalProps {
  test: ProviderTestCardData | null;
  providerName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Accreditation badges, from the row's real flags only.
 *
 * Previously fell back to a hardcoded per-provider guess (e.g. claiming
 * "UKAS accredited lab" for every Medichecks test) whenever a row had none
 * of the three flags set. Removed 2026-10-20: real `lab_ukas_accredited` /
 * `lab_cqc_regulated` / `lab_iso15189` coverage is now ≥96% for every
 * provider, and the 5 remaining rows that still had none of the three set
 * (all `clinilabs`) weren't even covered by the old map — `clinilabs` had
 * no entry in it, so those 5 rows were silently getting a SECOND fabricated
 * guess ("CQC regulated", "GDPR compliant") from the map's own generic
 * fallback. An empty array here now means exactly what it says: no
 * accreditation claimed for this specific test, not "unknown, guess
 * something." The render site hides the whole section when this is empty
 * rather than show an honest-but-blank "Standards & Accreditation" heading.
 */
export const getAccreditations = (
  test: Pick<
    ProviderTestCardData,
    "provider_id" | "lab_ukas_accredited" | "lab_cqc_regulated" | "lab_iso15189"
  >,
): string[] => {
  const fromRow = resolveAccreditationsFromRow(test);
  if (!fromRow) return [];
  return fromRow.map((flag) =>
    flag === "UKAS"
      ? "UKAS accredited lab"
      : flag === "CQC"
        ? "CQC regulated"
        : flag,
  );
};

const getProviderTagline = (providerId: string): string => {
  const provider = detailedProviders.find(
    (p) =>
      p.id.toLowerCase() === providerId.toLowerCase() ||
      providerId.toLowerCase().startsWith(p.id.toLowerCase()),
  );
  if (provider?.keyDifferentiators) {
    return provider.keyDifferentiators.split(",")[0].trim();
  }
  return "Trusted UK health testing provider";
};

/**
 * Per-provider turnaround guess, used only when a test has no real
 * `turnaround_days_text` of its own. Returns null for a provider we've
 * decided not to guess for — currently Randox, where the fallback was a
 * blanket "24 hours" for every test regardless of what that specific test
 * actually measures, and real data backs only 28/65 (43%) of Randox's
 * active tests (2026-10-20 audit, finding #14 — the other providers below
 * still have real data on ≥79% of their rows, so weren't re-scoped here).
 */
export const formatTurnaround = (providerId: string): string | null => {
  const defaults: Record<string, string | null> = {
    medichecks: "2-3 working days",
    "goodbody-clinic": "3–5 working days",
    goodbody: "3–5 working days",
    "randox-health": null,
    randox: null,
    "lola-health": "3–5 working days",
    "london-medical-laboratory": "Next day (in-store)",
    "tuli-health": "Same day – 24 hrs",
    tuli: "Same day – 24 hrs",
  };
  const id = providerId.toLowerCase();
  return id in defaults ? defaults[id] : "2–5 working days";
};

const parseBiomarkersList = (biomarkersList: unknown): string[] => {
  if (!biomarkersList) return [];
  if (Array.isArray(biomarkersList)) {
    return biomarkersList.map((biomarker: unknown) => {
      if (typeof biomarker === "string") return biomarker;
      if (!biomarker || typeof biomarker !== "object") return String(biomarker);
      const record = biomarker as Record<string, unknown>;
      const name = record.name ?? record.biomarker_name ?? record.value;
      return typeof name === "string" ? name : String(biomarker);
    });
  }
  if (typeof biomarkersList === "object") {
    return Object.values(biomarkersList).map(String);
  }
  return [];
};

/** Every place the sample can be taken, or the provider's own wording. */
const getCollectionDetail = (
  test: ProviderTestCardData,
  isAddon: boolean,
): string => {
  if (isAddon) return "Same sample as the main test";
  return (
    routeSummary(test.collection_routes) ||
    stripCollectionFeeText(test.collection_method) ||
    describeSampleType(test.sample_type).label ||
    "Collection method not stated by this provider"
  );
};

/** What the headline count actually measures, per provider data. */
const measurementNoun = (
  measurementType?: string | null,
  category?: string | null,
): string => {
  const type = (measurementType || "").toLowerCase();
  if (type === "cancers") return "cancer types";
  if (type === "conditions") return "conditions";
  if (type === "allergens" || /allerg/i.test(category || ""))
    return "allergens";
  return "biomarkers";
};

const getProviderInitial = (name: string) => name.charAt(0).toUpperCase();

export default function ProviderTestDetailModal({
  test,
  providerName,
  open,
  onOpenChange,
}: ProviderTestDetailModalProps) {
  const navigate = useNavigate();
  const compareItems = useCompareItems();
  if (!test) return null;
  const providerDescription = test.description?.trim() ?? "";
  const aboutExcerpt = providerDescriptionExcerpt(providerDescription);
  const isAddon = isTestAddon(test);
  const inCompare = compareStore.has(test.id);

  const branding = getBranding(test.provider_id);
  const brandColor = branding?.primary || "#22c0d4";
  const accreditations = getAccreditations(test);
  const tagline = getProviderTagline(test.provider_id);

  const isGoodbody = test.provider_id.toLowerCase().includes("goodbody");
  const goodbodyStatic = isGoodbody
    ? getGoodbodyTestByName(test.test_name)
    : undefined;

  // The live row first. The hand-typed list only fills a gap.
  const liveBiomarkers = parseBiomarkersList(test.biomarkers_list);
  const biomarkers =
    liveBiomarkers.length > 0
      ? liveBiomarkers
      : (goodbodyStatic?.biomarkers ?? []);
  const turnaround =
    test.turnaround_days_text ||
    goodbodyStatic?.turnaround ||
    formatTurnaround(test.provider_id) ||
    "Not stated";
  const displayedBiomarkerCount =
    test.biomarker_count && test.biomarker_count > 0
      ? test.biomarker_count
      : biomarkers.length;

  const priced = { ...test, is_addon: isAddon };
  const headline = priceHeadline(priced);
  const others = otherRoutes(priced);
  const collectionDetail = getCollectionDetail(test, isAddon);
  const countNoun = measurementNoun(test.measurement_type, test.category);
  const providerLogo = getProviderLogo(test.provider_id);

  const handleCompare = () => {
    const compareTest: CompareTestData = {
      id: test.id,
      name: test.test_name,
      provider: providerName,
      price: test.price ?? 0,
      collection_routes: test.collection_routes,
      is_addon: isAddon,
      category: test.category || "General Health",
      description: test.description || "",
      available: true,
      features: {
        turnaround,
        collection: collectionDetail,
      },
      providerLogo: "",
      biomarkerCount: displayedBiomarkerCount,
      url: test.url || undefined,
      url_verified: test.url_verified ?? null,
    };
    if (inCompare) {
      compareStore.remove(test.id);
    } else {
      compareStore.add(compareTest);
    }
    onOpenChange(false);
    navigate(compareResultsPath(compareStore.getAll().map((t) => t.id)));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:w-full max-w-2xl p-0 rounded-2xl gap-0 max-h-[90vh] overflow-y-auto overflow-x-hidden bg-[#f6f7fb] [&>button.absolute]:text-white [&>button.absolute]:opacity-90 [&>button.absolute]:hover:opacity-100 [&>button.absolute]:focus:ring-white/60">
        {/* Navy header */}
        <div className="bg-[#081129] text-white p-6 pb-7 pr-14">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-md">
              <img
                width={160}
                height={64}
                src={providerLogo}
                alt={providerName}
                loading="lazy"
                decoding="async"
                className="max-h-10 max-w-12 object-contain"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                  event.currentTarget.nextElementSibling?.removeAttribute(
                    "hidden",
                  );
                }}
              />
              <span
                hidden
                className="text-xl font-bold"
                style={{ color: brandColor }}
              >
                {getProviderInitial(providerName)}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#22c0d4] mb-1 truncate">
                {providerName}
              </p>
              <DialogTitle className="text-xl sm:text-2xl font-bold text-white leading-tight break-words">
                {test.test_name}
              </DialogTitle>
            </div>
          </div>

          {/* Price + info chips row */}
          <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4">
            <div>
              <p className="text-3xl sm:text-4xl font-extrabold text-[#e70d69] leading-none">
                {headline.text}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-white">
                {headline.label}
              </p>
              {headline.note && (
                <p className="mt-0.5 text-xs text-white/90">{headline.note}</p>
              )}
            </div>

            {displayedBiomarkerCount > 0 && (
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full border border-[#22c0d4]/40 flex items-center justify-center text-[#22c0d4]">
                  <TestTube2 className="w-4 h-4" />
                </span>
                <div className="leading-tight">
                  <p className="text-sm font-semibold text-white">
                    {displayedBiomarkerCount} {countNoun}
                  </p>
                  <p className="text-xs text-white/78">
                    {countNoun === "biomarkers" ? "Measured" : "Screened for"}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full border border-[#22c0d4]/40 flex items-center justify-center text-[#22c0d4]">
                <Home className="w-4 h-4" />
              </span>
              <div className="leading-tight">
                <p className="text-sm font-semibold text-white">
                  {collectionDetail}
                </p>
                <p className="text-xs text-white/78">Collection</p>
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 bg-[#f6f7fb]">
          {isAddon && (
            <div className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              <strong className="block mb-0.5">Add-on only</strong>
              {test.purchase_notes
                ? test.purchase_notes
                : `This test can only be purchased when bundled with one of ${providerName}'s full test panels.`}
            </div>
          )}

          {/* About */}
          <section>
            <h4 className="text-xs font-bold text-[#081129] uppercase tracking-[0.15em] mb-2">
              About this test
            </h4>
            <p className="text-[15px] text-[#081129]/80 leading-relaxed whitespace-pre-line break-words">
              {aboutExcerpt || "Provider description unavailable."}
            </p>
            {providerDescription !== aboutExcerpt && (
              <details key={test.id} className="mt-3 text-brand-navy">
                <summary className="cursor-pointer text-sm font-semibold underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
                  Read full description
                </summary>
                <p className="mt-2 text-[15px] text-brand-navy/80 leading-relaxed whitespace-pre-line break-words">
                  {providerDescription}
                </p>
              </details>
            )}
            {test.who_should_test && (
              <>
                <h4 className="mt-5 text-xs font-bold text-[#081129] uppercase tracking-[0.15em] mb-2">
                  Who should test
                </h4>
                <p className="text-[15px] text-[#081129]/80 leading-relaxed whitespace-pre-line break-words">
                  {test.who_should_test}
                </p>
              </>
            )}
            {/* Provider's own wording, captured verbatim from their test page. */}
            {(
              [
                [
                  "What you can learn from this test",
                  sanitiseProviderProse(test.what_is_tested),
                ],
                [
                  "How to prepare",
                  sanitiseProviderProse(test.preparation_notes),
                ],
                [
                  "Test limitations",
                  sanitiseProviderProse(test.test_limitations),
                ],
              ] as const
            ).map(([heading, body]) =>
              body ? (
                <div key={heading}>
                  <h4 className="mt-5 text-xs font-bold text-[#081129] uppercase tracking-[0.15em] mb-2">
                    {heading}
                  </h4>
                  <p className="text-[15px] text-[#081129]/80 leading-relaxed whitespace-pre-line break-words">
                    {body}
                  </p>
                </div>
              ) : null,
            )}
          </section>

          {/* Standards & accreditation — hidden entirely when the row has
              no real accreditation flags, rather than show an honest-but-
              empty heading (affects ~5 clinilabs rows as of 2026-10-20). */}
          {accreditations.length > 0 && (
            <section>
              <h4 className="text-xs font-bold text-[#081129] uppercase tracking-[0.15em] mb-3">
                Standards &amp; accreditation
              </h4>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {accreditations.map((acc) => (
                  <span
                    key={acc}
                    className="inline-flex items-center gap-2 text-sm text-[#081129]/85"
                  >
                    <span className="w-5 h-5 rounded-full border border-[#22c0d4] flex items-center justify-center text-[#22c0d4]">
                      <Check className="w-3 h-3" strokeWidth={3} />
                    </span>
                    {acc}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Every route the headline price does not buy */}
          {others.length > 0 && (
            <section>
              <h4 className="text-xs font-bold text-[#081129] uppercase tracking-[0.15em] mb-2">
                Other ways to give your sample
              </h4>
              <ul className="space-y-1.5">
                {others.map((offer) => (
                  <li
                    key={offer.route}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-[#081129]/85 border border-[#081129]/10 bg-white rounded-lg px-3 py-2"
                  >
                    <span className="min-w-0 break-words">{offer.label}</span>
                    <span className="font-semibold whitespace-nowrap text-[#081129]">
                      {routePriceText(offer)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Biomarkers */}
          <section>
            <BiomarkerChipList
              biomarkers={biomarkers}
              publishedCount={test.biomarker_count}
              noun={countNoun}
            />
          </section>

          {/* Disclaimer */}
          <div className="border-l-4 border-[#22c0d4] bg-[#22c0d4]/10 rounded-r-lg px-4 py-3">
            <p className="text-sm text-[#081129]/80 leading-relaxed flex gap-2">
              <ShieldCheck className="w-4 h-4 text-[#22c0d4] shrink-0 mt-0.5" />
              <span>
                myhealth checkup is an independent comparison platform. We do
                not provide medical advice. Always confirm test details,
                pricing, and availability directly with the provider before
                booking.
              </span>
            </p>
          </div>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              variant="outline"
              onClick={handleCompare}
              className="flex-1 h-14 text-sm font-semibold rounded-full bg-white border-2 border-[#22c0d4] text-[#22c0d4] hover:bg-[#22c0d4] hover:text-white transition-colors"
            >
              {inCompare ? (
                <>
                  <Check className="w-4 h-4 mr-1.5" /> In compare — view list
                </>
              ) : (
                <>+ Compare this test</>
              )}
            </Button>

            {canBookDirect(test.url, test.url_verified) ? (
              <Button
                asChild
                className="flex-1 h-14 text-base font-semibold rounded-full bg-[#e70d69] hover:bg-[#22c0d4] text-white transition-colors duration-300 shadow-md"
              >
                <a
                  href={test.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-affiliate-placement="detail"
                  data-affiliate-test-id={test.id}
                >
                  Book
                  <ExternalLink className="w-4 h-4 ml-2" />
                </a>
              </Button>
            ) : null}
            {canBookDirect(test.url, test.url_verified) ? (
              <AffiliateCommissionNote className="basis-full text-center" />
            ) : (
              <Button
                disabled
                className="flex-1 h-14 text-base font-semibold rounded-full bg-[#e70d69] text-white opacity-60"
              >
                Book
              </Button>
            )}
          </div>

          {canBookDirect(test.url, test.url_verified) && (
            <p className="text-center text-xs text-[#081129]/50">
              You'll be taken to {providerName}'s website to complete your
              booking.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
