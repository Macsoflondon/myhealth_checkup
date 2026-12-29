import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { ProviderRatingBadge } from "@/components/providers/ProviderRatingBadge";
import React from "react";
import { Link } from "@/lib/router-compat";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Clock, ExternalLink, Home, Building2, TestTube } from "lucide-react";
import {
  buildProviderBookingUrl,
  externalLinkProps,
} from "@/utils/urlTracking";
import { getProviderLogo } from "@/constants/providers";
import { canBookDirect } from "@/lib/booking-link-state";
import {
  otherRoutes,
  priceHeadline,
  routePriceText,
  wholePrice,
  type PricedTest,
} from "@/lib/collection-routes";

export interface ProviderTestOption extends PricedTest {
  id: string;
  providerId: string;
  providerName: string;
  turnaroundTime: string;
  biomarkerCount?: number;
  url?: string;
  url_verified?: boolean | null;
}

interface TestProviderPriceTableProps {
  testName: string;
  providers: ProviderTestOption[];
  className?: string;
}

/** The cheapest route with its whole price, then every other route. */
const RoutePrices = ({ provider }: { provider: ProviderTestOption }) => {
  const headline = priceHeadline(provider);
  return (
    <>
      <span className="text-lg font-bold text-primary">{headline.text}</span>
      <span className="block text-xs font-medium">{headline.label}</span>
      {headline.note && (
        <span className="block text-xs text-muted-foreground">
          {headline.note}
        </span>
      )}
      {otherRoutes(provider).map((offer) => (
        <span key={offer.route} className="mt-1 block text-xs">
          <strong>{routePriceText(offer)}</strong> {offer.label}
        </span>
      ))}
    </>
  );
};

const HeadlineRoute = ({ provider }: { provider: ProviderTestOption }) => {
  const Icon =
    provider.collection_routes?.[0]?.route === "home_kit" ? Home : Building2;
  return (
    <>
      <Icon className="mr-1 inline h-3 w-3" aria-hidden="true" />
      {priceHeadline(provider).shortLabel}
    </>
  );
};

export const TestProviderPriceTable: React.FC<TestProviderPriceTableProps> = ({
  testName,
  providers,
  className = "",
}) => {
  if (providers.length === 0) {
    return null;
  }

  const shown = (provider: ProviderTestOption) =>
    priceHeadline(provider).amount ?? Infinity;
  const sortedProviders = [...providers].sort((a, b) => shown(a) - shown(b));
  // A price that leaves out the blood draw never counts as the lowest.
  const lowestPrice = Math.min(
    ...providers.map((provider) => wholePrice(provider) ?? Infinity),
  );
  const isLowest = (provider: ProviderTestOption) =>
    wholePrice(provider) === lowestPrice;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <TestTube className="h-5 w-5 text-primary" />
          Compare prices for {testName}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Compare this test across {providers.length} trusted UK providers
        </p>
      </CardHeader>
      <CardContent>
        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-3 font-medium text-muted-foreground">
                  Provider
                </th>
                <th className="pb-3 font-medium text-muted-foreground text-center">
                  Price
                </th>
                <th className="pb-3 font-medium text-muted-foreground text-center">
                  Turnaround
                </th>
                <th className="pb-3 font-medium text-muted-foreground text-center">
                  Collection
                </th>
                <th className="pb-3 font-medium text-muted-foreground text-center">
                  Biomarkers
                </th>
                <th className="pb-3 font-medium text-muted-foreground text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sortedProviders.map((provider) => (
                <tr
                  key={provider.id}
                  className="hover:bg-muted/50 transition-colors"
                >
                  <td className="py-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarImage
                          src={getProviderLogo(provider.providerId)}
                          alt={provider.providerName}
                        />
                        <AvatarFallback>
                          {provider.providerName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <Link
                          to={`/provider/${provider.providerId}`}
                          className="font-medium hover:text-primary transition-colors"
                        >
                          {provider.providerName}
                        </Link>
                        <ProviderRatingBadge
                          provider={provider.providerId}
                          className="block text-xs text-muted-foreground"
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-4 text-center">
                    <RoutePrices provider={provider} />
                    {isLowest(provider) && (
                      <Badge className="mt-1 bg-green-100 text-green-800 text-xs">
                        Lowest price with collection
                      </Badge>
                    )}
                  </td>
                  <td className="py-4 text-center">
                    <div className="flex items-center justify-center gap-1 text-sm">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{provider.turnaroundTime}</span>
                    </div>
                  </td>
                  <td className="py-4 text-center">
                    <Badge variant="outline" className="text-xs">
                      <HeadlineRoute provider={provider} />
                    </Badge>
                  </td>
                  <td className="py-4 text-center">
                    <span className="text-sm font-medium">
                      {provider.biomarkerCount || "-"}
                    </span>
                  </td>
                  <td className="py-4 text-right">
                    {canBookDirect(provider.url, provider.url_verified) ? (
                      <Button
                        asChild
                        size="sm"
                        className="bg-primary hover:bg-primary/90"
                      >
                        <a
                          href={buildProviderBookingUrl(
                            provider.url,
                            provider.providerId,
                            testName,
                          )}
                          {...externalLinkProps}
                          data-affiliate-placement="comparison"
                        >
                          Book Now
                          <ExternalLink className="h-3.5 w-3.5 ml-1" />
                        </a>
                      </Button>
                    ) : null}
                    {canBookDirect(provider.url, provider.url_verified) && (
                      <AffiliateCommissionNote className="mt-1 max-w-[200px]" />
                    )}
                    {canBookDirect(
                      provider.url,
                      provider.url_verified,
                    ) ? null : (
                      <Button asChild variant="outline" size="sm">
                        <Link to={`/provider/${provider.providerId}`}>
                          View provider
                        </Link>
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden space-y-4">
          {sortedProviders.map((provider) => (
            <Card key={provider.id} className="relative overflow-hidden">
              {isLowest(provider) && (
                <div className="bg-green-700 px-2 py-0.5 text-right text-xs text-white">
                  Lowest price with collection
                </div>
              )}
              <CardContent className="p-4">
                <div className="flex items-center gap-3 mb-3">
                  <Avatar className="h-10 w-10">
                    <AvatarImage
                      src={getProviderLogo(provider.providerId)}
                      alt={provider.providerName}
                    />
                    <AvatarFallback>
                      {provider.providerName.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <Link
                      to={`/provider/${provider.providerId}`}
                      className="font-medium hover:text-primary transition-colors"
                    >
                      {provider.providerName}
                    </Link>
                    <ProviderRatingBadge
                      provider={provider.providerId}
                      className="block text-xs text-muted-foreground"
                    />
                  </div>
                  <div className="ml-auto min-w-0 text-right">
                    <RoutePrices provider={provider} />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-sm mb-3">
                  <div className="text-center p-2 bg-muted/50 rounded">
                    <Clock className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
                    <span className="text-xs">{provider.turnaroundTime}</span>
                  </div>
                  <div className="text-center p-2 bg-muted/50 rounded">
                    <span className="text-xs">
                      <HeadlineRoute provider={provider} />
                    </span>
                  </div>
                  <div className="text-center p-2 bg-muted/50 rounded">
                    <TestTube className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
                    <span className="text-xs">
                      {provider.biomarkerCount || "-"} markers
                    </span>
                  </div>
                </div>

                {canBookDirect(provider.url, provider.url_verified) ? (
                  <Button
                    asChild
                    className="w-full bg-primary hover:bg-primary/90"
                  >
                    <a
                      href={buildProviderBookingUrl(
                        provider.url,
                        provider.providerId,
                        testName,
                      )}
                      {...externalLinkProps}
                      data-affiliate-placement="comparison"
                    >
                      Book
                      <ExternalLink className="h-4 w-4 ml-2" />
                    </a>
                  </Button>
                ) : null}
                {canBookDirect(provider.url, provider.url_verified) && (
                  <AffiliateCommissionNote className="mt-2 text-center" />
                )}
                {canBookDirect(provider.url, provider.url_verified) ? null : (
                  <Button asChild variant="outline" className="w-full">
                    <Link to={`/provider/${provider.providerId}`}>
                      View {provider.providerName}
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default TestProviderPriceTable;
