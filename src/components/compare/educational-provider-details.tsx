import { measuredLabel, measuredNoun } from "@/lib/measured-label";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
import {
  COLLECTION_NOT_STATED,
  TURNAROUND_NOT_STATED,
} from "@/lib/resolve-test-fields";
import { routePriceText } from "@/lib/collection-routes";
import {
  formatCatalogueMoney,
  type EducationalProvider,
} from "@/services/educational-test-catalogue";

/** The cheapest route with its whole price, then every other route. */
export function EducationalProviderPrice({
  provider,
}: {
  provider: EducationalProvider;
}) {
  const { headline } = provider;
  return (
    <div className="text-on-dark">
      <p className="text-lg font-bold text-brand-turquoise">{headline.text}</p>
      <p className="text-xs font-semibold">{headline.label}</p>
      {headline.note && (
        <p className="text-xs text-on-dark-muted">{headline.note}</p>
      )}
      {provider.otherRoutes.map((offer) => (
        <p key={offer.route} className="mt-1 text-xs">
          <strong>{routePriceText(offer)}</strong> {offer.label}
        </p>
      ))}
    </div>
  );
}

export function EducationalProviderDetails({
  provider,
}: {
  provider: EducationalProvider;
}) {
  const noun = measuredNoun({ count_label: provider.countLabel }).plural;
  return (
    <div className="min-w-0 space-y-2 text-xs text-on-dark-muted break-words">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          {measuredLabel({
            count_label: provider.countLabel,
            biomarker_count: provider.biomarkers,
            biomarkers_list: provider.biomarkerNames,
          }) ?? "Biomarkers not stated"}
        </span>
        <span className="min-w-0 break-words">
          {provider.turnaround === TURNAROUND_NOT_STATED
            ? "Result time not stated"
            : provider.turnaround}
        </span>
        <span className="min-w-0 break-words">
          {provider.collection === COLLECTION_NOT_STATED
            ? "Collection not stated"
            : provider.collection}
        </span>
      </div>
      <p>
        Test price: {formatCatalogueMoney(provider.testPrice)}
        {provider.review && ` · ${provider.review}`}
      </p>
      <details className="[&_h4]:text-on-dark [&_button]:text-brand-turquoise [&_span]:text-brand-navy">
        <summary className="inline-flex min-h-6 cursor-pointer items-center underline">
          {noun.charAt(0).toUpperCase() + noun.slice(1)} included
        </summary>
        <BiomarkerChipList
          biomarkers={provider.biomarkerNames}
          publishedCount={provider.biomarkers}
          countLabel={provider.countLabel}
          noun={noun}
        />
      </details>
      <p>
        Source: {provider.name} · Last updated{" "}
        {provider.checkedAt
          ? new Date(provider.checkedAt).toLocaleDateString("en-GB", {
              // The same day on the server and in every browser.
              timeZone: "Europe/London",
            })
          : "Not stated"}
      </p>
    </div>
  );
}
