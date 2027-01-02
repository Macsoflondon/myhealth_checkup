import { Reveal } from "@/components/primitives/Reveal";
import { HERO_CAPTION } from "@/components/sections/hero-slides";
import { useProviderAccreditations } from "@/hooks/queries/useProviderAccreditations";
import { accreditationCountLines } from "@/lib/provider-accreditation";

interface TrustItem {
  label: string;
  markerClassName: string;
}

const fixedItems: TrustItem[] = [
  { label: "No paid rankings", markerClassName: "bg-brand-turquoise" },
  { label: "Transparent pricing", markerClassName: "bg-brand-pink" },
  { label: "No GP referral needed", markerClassName: "bg-brand-navy" },
];

const RECORD_MARKERS = ["bg-brand-turquoise", "bg-brand-pink"];

// Tailwind needs each class written out whole.
const COLUMNS: Record<number, string> = {
  3: "xl:grid-cols-3",
  4: "xl:grid-cols-4",
  5: "xl:grid-cols-5",
};

/**
 * Standards row. The first items count the providers the accreditation
 * record shows with a UKAS-accredited laboratory and with a CQC
 * registration. They are counted when the page renders, never typed: the row
 * used to say "UKAS-accredited labs", "CQC-regulated clinics" and "ISO 15189
 * certification" about every provider. A count of none, or a record that has
 * not loaded, adds no item.
 */
const AccreditedProvidersBar = () => {
  const { counts } = useProviderAccreditations();
  const trustItems: TrustItem[] = [
    ...accreditationCountLines(counts).map((label, index) => ({
      label,
      markerClassName: RECORD_MARKERS[index % RECORD_MARKERS.length],
    })),
    ...fixedItems,
  ];
  return (
    <section aria-label="Provider standards" className="bg-white">
      <div
        aria-hidden="true"
        className="h-[3px] bg-gradient-to-r from-brand-turquoise via-brand-pink to-brand-turquoise"
      />
      <div className="homepage-section-inner py-6 sm:py-8">
        <Reveal variant="fade">
          <p className="hidden md:block text-center font-heading font-semibold text-brand-navy text-xl lg:text-2xl leading-relaxed mb-8">
            {HERO_CAPTION}
          </p>
        </Reveal>

        {/* Editorial standards header — shared eyebrow pattern */}
        <div className="mt-0 mb-6 sm:mb-8 flex items-center justify-center gap-3">
          <span className="h-px w-6 sm:w-12 bg-brand-pink" aria-hidden="true" />
          {/* h2 so the standards below (h3) sit under a section heading. */}
          <h2 className="min-w-0 text-center font-heading text-2xl sm:text-3xl md:text-4xl font-bold leading-[1.15] tracking-tight text-brand-navy">
            Our clinical standards
          </h2>
          <span className="h-px w-6 sm:w-12 bg-brand-pink" aria-hidden="true" />
        </div>

        {/* Equal-width points with markers aligned beside the labels. */}
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 ${COLUMNS[trustItems.length] ?? "xl:grid-cols-3"} items-center gap-x-4 gap-y-5`}
          data-testid="accreditors-mobile-grid"
        >
          {trustItems.map((item) => (
            <div
              key={item.label}
              className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2"
            >
              <div
                aria-hidden="true"
                className={`w-5 h-1.5 rounded-full shrink-0 ${item.markerClassName}`}
              />
              <h3 className="min-w-0 text-sm sm:text-base font-semibold text-brand-navy leading-snug">
                {item.label}
              </h3>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default AccreditedProvidersBar;
