import { countLabel } from "@/lib/count-label";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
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
  return (
    <div className="min-w-0 space-y-2 text-xs text-on-dark-muted break-words">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          {provider.countLabel ??
            (provider.biomarkers === null
              ? "Not stated"
              : countLabel(provider.biomarkers, "biomarker"))}
        </span>
        <span className="min-w-0 break-words">{provider.turnaround}</span>
        <span className="min-w-0 break-words">{provider.collection}</span>
      </div>
      <p>
        Test price: {formatCatalogueMoney(provider.testPrice)}
        {provider.review && ` · ${provider.review}`}
      </p>
      <details className="[&_h4]:text-on-dark [&_button]:text-brand-turquoise [&_span]:text-brand-navy">
        <summary className="inline-flex min-h-6 cursor-pointer items-center underline">
          Biomarkers included
        </summary>
        <BiomarkerChipList
          biomarkers={provider.biomarkerNames}
          publishedCount={provider.biomarkers}
          countLabel={provider.countLabel}
        />
      </details>
      <p>
        Source: {provider.name} · Last updated{" "}
        {provider.checkedAt
          ? new Date(provider.checkedAt).toLocaleDateString("en-GB")
          : "Not stated"}
      </p>
    </div>
  );
}
