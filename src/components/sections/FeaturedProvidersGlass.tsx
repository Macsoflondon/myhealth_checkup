import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { Link } from "@/lib/router-compat";
import { ProviderLogo } from "@/components/providers/ProviderLogo";
import { SaveProviderButton } from "@/components/common/SaveProviderButton";
import { useSavedProviders } from "@/hooks/useSavedProviders";
import { getProviderProfileRoute } from "@/utils/providerRoutes";
import {
  buildProviderWebsiteUrl,
  externalLinkProps,
  toHttpsUrl,
} from "@/utils/urlTracking";
import { getProviderWebsite } from "@/constants/providers";
import { ProviderRatingBadge } from "@/components/providers/ProviderRatingBadge";
import { AccreditationChips } from "@/components/providers/AccreditationBadges";

interface ProviderEntry {
  id: string;
  name: string;
  displayName: string;
  glow?: string; // Provider-specific palette; absent uses platform tokens.
  glowRgb?: string;
}

/**
 * The providers we compare, with the colour each card is drawn in. Nothing
 * here describes a provider: until 31/12/2026 each entry carried a tagline, a
 * description and three tags that we had written ("Excellence in
 * diagnostics", "FDA approved", "UKAS accredited"), with no source for any.
 * The card now shows the rating and the accreditation record, both read from
 * the database.
 */
export const PROVIDERS: ProviderEntry[] = [
  {
    id: "medichecks",
    name: "Medichecks",
    displayName: "Medichecks",
    glow: "#e70d69",
    glowRgb: "231,13,105",
  },
  {
    id: "goodbody",
    name: "Goodbody Clinic",
    displayName: "Goodbody Clinic",
    glow: "#009B8D",
    glowRgb: "0,155,141",
  },
  {
    id: "randox",
    name: "Randox Health",
    displayName: "Randox Health",
    glow: "#2D4BA0",
    glowRgb: "45,75,160",
  },
  {
    id: "london-medical-laboratory",
    name: "London Medical Laboratory",
    displayName: "London Medical Laboratory",
    glow: "#1565C0",
    glowRgb: "21,101,192",
  },
  {
    id: "lola-health",
    name: "Lola Health",
    displayName: "Lola Health",
    glow: "#E8604C",
    glowRgb: "232,96,76",
  },
  {
    id: "clinilabs",
    name: "Clinilabs",
    displayName: "Clinilabs",
    glow: "#2E7D32",
    glowRgb: "46,125,50",
  },
  {
    id: "london-health-company",
    name: "London Health Company",
    displayName: "London Health Company",
    glow: "#3b82f6",
    glowRgb: "59,130,246",
  },
  {
    id: "medical-diagnosis",
    name: "Medical Diagnosis",
    displayName: "Medical Diagnosis",
    glow: "#E53935",
    glowRgb: "229,57,53",
  },
  {
    id: "sports-blood-tests",
    name: "EDGE",
    displayName: "EDGE",
  },
];

const FeaturedProvidersGlass = () => {
  const { canSave, isProviderSaved, toggleSaveProvider } = useSavedProviders();

  return (
    <section className="relative w-full px-4 pt-4 pb-16 md:pt-6 md:pb-24 overflow-hidden bg-[#fafbfc]">
      <div className="relative max-w-7xl mx-auto space-y-16">
        {/* Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
          {PROVIDERS.map((p) => {
            return (
              <article key={p.id} className="group relative">
                {/* Always-visible coloured border layer */}
                <div
                  className="absolute -inset-[2px] rounded-[2.25rem] transition-all duration-500 group-hover:blur-[3px] bg-brand-turquoise"
                  style={
                    p.glowRgb
                      ? {
                          backgroundImage: `linear-gradient(135deg, rgba(${p.glowRgb},0.9), rgba(${p.glowRgb},0.45))`,
                          opacity: 1,
                        }
                      : undefined
                  }
                />

                <div
                  className="relative overflow-hidden bg-white rounded-[2.15rem] p-7 md:p-8 h-full flex flex-col transition-all duration-700 hover:shadow-lg hover:-translate-y-0.5"
                  style={{
                    boxShadow: `0 0 0 0 rgba(${p.glowRgb},0)`,
                  }}
                >
                  {/* Decorative orb */}
                  <div
                    className="absolute -top-12 -right-12 w-32 h-32 rounded-full blur-[40px] transition-all duration-700"
                    style={{ backgroundColor: `rgba(${p.glowRgb}, 0.06)` }}
                  />

                  <div className="relative z-10 flex-1 space-y-6">
                    {/* Top row: logo + rating + save */}
                    <div className="flex justify-between items-start gap-3">
                      <div className="h-16 w-32 bg-[#f8fafc] rounded-2xl flex items-center justify-center p-2.5 transition-all duration-500 ring-1 ring-[#e2e8f0] group-hover:ring-[#22c0d4]/30">
                        <ProviderLogo
                          provider={p.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        {canSave && (
                          <SaveProviderButton
                            isSaved={isProviderSaved(p.id)}
                            onToggle={() =>
                              toggleSaveProvider(p.id, p.displayName)
                            }
                            className="!bg-transparent hover:!bg-transparent !border-0 !shadow-none !ring-0 !p-0 !h-auto !w-auto text-[#e70d69] hover:text-[#e70d69] [&_svg]:h-5 [&_svg]:w-5"
                          />
                        )}
                      </div>
                    </div>

                    <h2 className="font-heading text-2xl font-bold text-[#081129] transition-colors">
                      {p.displayName}
                    </h2>

                    <ProviderRatingBadge
                      provider={p.id}
                      className="text-xs text-brand-navy"
                    />

                    {/* From the accreditation record. A provider the record
                        does not show has nothing here. */}
                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                      <AccreditationChips providerId={p.id} full />
                    </div>
                  </div>

                  {/* CTAs */}
                  <div className="relative z-10 space-y-3 pt-8">
                    <Link
                      to={getProviderProfileRoute(p.id)}
                      className="block w-full py-4 px-6 rounded-2xl text-white font-bold text-sm text-center shadow-lg transition-all duration-300 active:scale-95 hover:brightness-110 bg-brand-pink"
                      style={
                        p.glowRgb
                          ? {
                              background: `linear-gradient(135deg, ${p.glow}, rgba(${p.glowRgb}, 0.78))`,
                              boxShadow: `0 10px 30px -10px rgba(${p.glowRgb}, 0.5)`,
                            }
                          : undefined
                      }
                    >
                      View profile
                    </Link>
                    <a
                      href={buildProviderWebsiteUrl(
                        toHttpsUrl(getProviderWebsite(p.id)),
                        p.id,
                      )}
                      {...externalLinkProps}
                      className="block w-full py-3 px-4 rounded-xl border border-brand-navy text-brand-navy text-xs font-semibold text-center hover:bg-brand-navy hover:text-on-dark transition-all"
                    >
                      Visit site
                    </a>
                    <AffiliateCommissionNote className="text-center" />
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Trust footer */}
        <div className="border-t border-white/10 pt-10 flex flex-col md:flex-row justify-between items-center gap-4 text-[#081129] text-sm">
          <p>{"\n"}</p>
          <div className="flex gap-6 uppercase tracking-[0.2em] font-bold text-xs">
            <span className="flex items-center gap-2 text-[#081129]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            </span>
            <span className="flex items-center gap-2 text-[#081129]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c0d4]" />
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};

export default FeaturedProvidersGlass;
