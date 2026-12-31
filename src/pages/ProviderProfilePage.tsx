import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { useParams, Link } from "@/lib/router-compat";
import { Helmet } from "react-helmet-async";
import { useQuery } from "@tanstack/react-query";
import MainLayout from "@/layouts/MainLayout";
import PageHeading from "@/components/ui/page-heading";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Phone, Shield, Users } from "lucide-react";
import { ProviderLogo } from "@/components/providers/ProviderLogo";
import {
  buildProviderWebsiteUrl,
  externalLinkProps,
} from "@/utils/urlTracking";
import { getBranding } from "@/data/providerBranding";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { ProviderRatingBadge } from "@/components/providers/ProviderRatingBadge";
import { useProviderRatings } from "@/hooks/queries/useProviderRatings";
import {
  providerPageDescription,
  providerPageTitle,
} from "@/lib/seo/provider-page-description";
import { withBrand } from "@/lib/seo/route-head";
import { ProviderTestsGrid } from "@/components/providers/ProviderTestsGrid";
import { getProviderDetails, normalizeProviderId } from "@/constants/providers";
import { getProviderContact } from "@/constants/providerContacts";
import {
  AccreditationChips,
  AccreditationDetailList,
  useHasAccreditation,
} from "@/components/providers/AccreditationBadges";
import {
  providerListingFactsQuery,
  providerListingLines,
} from "@/services/provider-listing-facts";

/**
 * A provider's page. Everything on it comes from one of four places: who the
 * provider is (name, logo, website), the accreditation record, its rating and
 * its listed tests. Nothing about what it offers or holds is typed here.
 */
const ProviderProfilePage = () => {
  const { providerId } = useParams();
  const { getRating } = useProviderRatings();

  const canonicalProviderId = normalizeProviderId(providerId ?? "");
  const provider = getProviderDetails(canonicalProviderId);
  const hasAccreditation = useHasAccreditation(canonicalProviderId);
  const { data: listingFacts } = useQuery({
    ...providerListingFactsQuery(canonicalProviderId),
    enabled: Boolean(provider),
  });

  if (!provider) {
    return (
      <MainLayout>
        <main className="container mx-auto px-4 py-16">
          <div className="text-center">
            <PageHeading title="Provider" accent="Not Found" />
            <p className="text-muted-foreground mb-6 mt-4">
              The provider you're looking for doesn't exist.
            </p>
            <Button asChild variant="skeuomorphic">
              <Link to="/compare">Browse all tests</Link>
            </Button>
          </div>
        </main>
      </MainLayout>
    );
  }

  const brand = getBranding(provider.name);
  const contact = getProviderContact(provider.id);
  const listing = providerListingLines(listingFacts);

  const providerRatingData = getRating(provider.id) ?? getRating(provider.name);
  const websiteUrl = provider.website
    ? buildProviderWebsiteUrl(provider.website, provider.id)
    : null;
  const title = withBrand(providerPageTitle(provider.name));
  const description = providerPageDescription(
    provider.name,
    providerRatingData,
  );
  const iconColour = brand
    ? { color: brand.primary }
    : { color: "hsl(var(--primary))" };

  return (
    <MainLayout>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link
          rel="canonical"
          href={`https://myhealthcheckup.co.uk/provider/${provider.id}`}
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="YourHealth Checkup" />
        <meta property="og:title" content={title} />
        <meta
          property="og:description"
          content={providerPageDescription(provider.name, null)}
        />
        <meta
          property="og:url"
          content={`https://myhealthcheckup.co.uk/provider/${provider.id}`}
        />
        <meta property="og:locale" content="en_GB" />
      </Helmet>

      <main className="container mx-auto px-4 py-4 md:py-8">
        {/* Hero Section — branded gradient when available */}
        <div
          className="rounded-xl shadow-xs p-4 md:p-8 mb-6 md:mb-8 border"
          style={
            brand
              ? {
                  background: `linear-gradient(135deg, ${brand.accent}, ${brand.primary})`,
                }
              : undefined
          }
        >
          <div className="flex flex-col md:flex-row items-start gap-4 md:gap-6">
            <div
              className="w-20 h-20 md:w-24 md:h-24 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{
                backgroundColor: brand
                  ? "rgba(255,255,255,0.95)"
                  : "hsl(var(--primary) / 0.1)",
              }}
            >
              <ProviderLogo
                provider={provider.name}
                className="w-[4.5rem] h-[4.5rem] md:w-20 md:h-20 object-contain"
              />
            </div>

            <div className="flex-1 w-full">
              <h1
                className="text-2xl md:text-3xl lg:text-4xl font-bold mb-2"
                style={{ color: brand ? "#ffffff" : "hsl(var(--foreground))" }}
              >
                {provider.name}
              </h1>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-2 sm:gap-4">
                <ProviderRatingBadge
                  provider={provider.id}
                  className={
                    brand
                      ? "text-sm text-white/90 [&_a]:text-white"
                      : "text-sm text-foreground"
                  }
                />
                {/* From the accreditation record. Nothing shows for a
                    provider the record does not show. */}
                <span className="inline-flex flex-wrap gap-2 text-xs">
                  <AccreditationChips
                    providerId={provider.id}
                    full
                    className="rounded-full bg-green-100 px-2.5 py-1 text-green-800"
                  />
                </span>
              </div>
            </div>
          </div>
        </div>

        {hasAccreditation && (
          <Card className="mb-6 md:mb-8">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Shield className="w-5 h-5" style={iconColour} />
                Accreditation and registration
              </CardTitle>
            </CardHeader>
            <CardContent>
              <AccreditationDetailList providerId={provider.id} />
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-8">
          <div className="lg:col-span-1 flex flex-col gap-4">
            <Card className="flex flex-col flex-1">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Phone className="w-5 h-5" style={iconColour} />
                  Contact Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 flex-1">
                {provider.website && (
                  <div className="min-h-[44px] flex flex-col justify-center">
                    <p className="font-medium text-foreground text-sm md:text-base mb-1">
                      Website
                    </p>
                    <AffiliateCommissionNote className="mb-1" />
                    <a
                      href={websiteUrl || provider.website}
                      {...externalLinkProps}
                      data-affiliate-placement="provider_page"
                      className="inline-flex min-h-11 items-center hover:underline text-sm md:text-base break-all touch-manipulation text-green-800"
                    >
                      {provider.website
                        .replace("https://", "")
                        .replace("http://", "")}
                    </a>
                  </div>
                )}
                {contact.phone && (
                  <div className="min-h-[44px] flex flex-col justify-center">
                    <p className="font-medium text-foreground text-sm md:text-base mb-1">
                      Phone
                    </p>
                    <a
                      href={`tel:${contact.phone.replace(/\s+/g, "")}`}
                      className="inline-flex min-h-11 items-center text-muted-foreground text-sm md:text-base hover:text-primary touch-manipulation"
                    >
                      {contact.phone}
                    </a>
                  </div>
                )}
                {contact.email && (
                  <div className="min-h-[44px] flex flex-col justify-center">
                    <p className="font-medium text-foreground text-sm md:text-base mb-1">
                      Email
                    </p>
                    <a
                      href={`mailto:${contact.email}`}
                      className="inline-flex min-h-11 items-center text-muted-foreground text-sm md:text-base break-all hover:text-primary touch-manipulation"
                    >
                      {contact.email}
                    </a>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
          <div className="lg:col-span-2 flex flex-col gap-4">
            <Card className="flex flex-col flex-1">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-5 h-5" style={iconColour} />
                  Tests we list
                </CardTitle>
              </CardHeader>
              <CardContent
                className="space-y-4 flex-1"
                data-testid="provider-listing-facts"
              >
                {/* Counted from this provider's listed tests. */}
                {listing && (
                  <div>
                    <p className="font-medium text-foreground">Listed here</p>
                    <p className="text-muted-foreground">{listing.range}</p>
                  </div>
                )}
                {listing && listing.collection.length > 0 && (
                  <div>
                    <p className="font-medium text-foreground">
                      Where you give a sample
                    </p>
                    {listing.collection.map((line) => (
                      <p key={line} className="text-muted-foreground">
                        {line}
                      </p>
                    ))}
                  </div>
                )}
                <div>
                  <p className="font-medium text-foreground">Result times</p>
                  <p className="text-muted-foreground">
                    Each test shows its own result time.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="mt-8">
          <ProviderTestsGrid
            providerSlug={provider.id}
            providerDisplayName={provider.name}
          />
        </div>
      </main>

      <div className="mt-8 mb-12 px-4 sm:px-10">
        <QuizCTABanner />
      </div>
    </MainLayout>
  );
};
export default ProviderProfilePage;
