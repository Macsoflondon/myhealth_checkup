import { countLabel } from "@/lib/count-label";
import { cn } from "@/lib/utils";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { ProviderRatingBadge } from "@/components/providers/ProviderRatingBadge";
import React from "react";
import { Link } from "@/lib/router-compat";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Clock, ExternalLink, Home, Building2, TestTube } from "lucide-react";
import { ProviderBookingLink } from "@/components/booking/ProviderBookingLink";
import { getProviderLogo } from "@/constants/providers";
import { canBookDirect } from "@/lib/booking-link-state";
import { bookingWords } from "@/lib/booking-words";
import {
  priceHeadline,
  wholePrice,
  type PricedTest,
} from "@/lib/collection-routes";
import { RoutePrices } from "./route-prices";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";

export interface ProviderTestOption extends PricedTest {
  id: string;
  providerId: string;
  providerName: string;
  /** The provider's own name for its test. */
  listedName?: string;
  turnaroundTime: string;
  biomarkerCount?: number;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  countLabel?: string | null;
  url?: string;
  url_verified?: boolean | null;
}

interface TestProviderPriceTableProps {
  testName: string;
  providers: ProviderTestOption[];
  className?: string;
}

const HeadlineRoute = ({ provider }: { provider: ProviderTestOption }) => {
  // No route stated, no picture of one: a building would say "clinic".
  const route = provider.collection_routes?.[0]?.route;
  const Icon = route === "clinic" ? Building2 : route ? Home : null;
  return (
    <>
      {Icon && <Icon className="mr-1 inline h-3 w-3" aria-hidden="true" />}
      {priceHeadline(provider).shortLabel}
    </>
  );
};

/**
 * Which test the row is. A group can hold two tests of one provider, and tests
 * whose names differ, so the provider's name alone does not say.
 */
const ListedName = ({ provider }: { provider: ProviderTestOption }) =>
  provider.listedName ? (
    <Link
      to={`/provider/${provider.providerId}/tests/${provider.id}`}
      className="block break-words text-sm text-muted-foreground underline underline-offset-2 hover:text-primary"
    >
      {provider.listedName}
    </Link>
  ) : null;

/** The row's booking control, in the words its kind of test takes. */
const BookLink = ({
  provider,
  testName,
  label,
  className,
  iconClassName,
  size,
}: {
  provider: ProviderTestOption & { url: string };
  testName: string;
  label: string;
  className: string;
  iconClassName: string;
  size?: "sm";
}) => {
  const words = bookingWords(
    { is_addon: provider.is_addon, provider_id: provider.providerId },
    {
      providerName: provider.providerName,
      testName: provider.listedName ?? testName,
      standalone: {
        text: label,
        name: `${label}: ${provider.listedName ?? testName} with ${provider.providerName} (opens in a new tab)`,
      },
    },
  );
  return (
    <Button
      asChild
      size={size}
      className={cn(
        "bg-primary hover:bg-primary/90",
        className,
        words.isAddon && "h-auto min-h-9 whitespace-normal py-2 text-center",
      )}
    >
      <ProviderBookingLink
        url={provider.url}
        providerId={provider.providerId}
        testId={provider.id}
        testName={provider.listedName ?? testName}
        placement="comparison"
        aria-label={words.name}
      >
        {words.text}
        <ExternalLink className={iconClassName} aria-hidden="true" />
      </ProviderBookingLink>
    </Button>
  );
};

export const TestProviderPriceTable: React.FC<TestProviderPriceTableProps> = ({
  testName,
  providers,
  className = "",
}) => {
  const { isSoldOut } = useSoldOutTests();
  if (providers.length === 0) {
    return null;
  }

  const shown = (provider: ProviderTestOption) =>
    priceHeadline(provider).amount ?? Infinity;
  // Cheapest first. A sold-out test goes last: it is not a price anyone can
  // pay today.
  const sortedProviders = [...providers].sort(
    (a, b) =>
      Number(isSoldOut(a.id)) - Number(isSoldOut(b.id)) || shown(a) - shown(b),
  );
  // A price that leaves out the blood draw never counts as the lowest, and
  // neither does the price of a sold-out test.
  const lowestPrice = Math.min(
    ...providers
      .filter((provider) => !isSoldOut(provider.id))
      .map((provider) => wholePrice(provider) ?? Infinity),
  );
  const isLowest = (provider: ProviderTestOption) =>
    !isSoldOut(provider.id) && wholePrice(provider) === lowestPrice;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <TestTube className="h-5 w-5 text-primary" />
          Compare prices for {testName}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {countLabel(providers.length, "test")} from{" "}
          {countLabel(
            new Set(providers.map((provider) => provider.providerId)).size,
            "UK provider",
          )}
        </p>
      </CardHeader>
      {/* The table needs 768px of its own. On the test page the card is about
          650px wide on every desktop, where the table's Book column was cut
          off, so the width of this card decides, not that of the screen. */}
      <CardContent className="@container">
        {/* Wide card: a table */}
        <div className="hidden @3xl:block overflow-x-auto">
          <table className="w-full">
            <caption className="sr-only">
              Prices for {testName} and similar tests, lowest first
            </caption>
            <thead>
              <tr className="border-b text-left">
                <th
                  scope="col"
                  className="pb-3 font-medium text-muted-foreground"
                >
                  Provider
                </th>
                <th
                  scope="col"
                  className="pb-3 font-medium text-muted-foreground text-center"
                >
                  Price
                </th>
                <th
                  scope="col"
                  className="pb-3 font-medium text-muted-foreground text-center"
                >
                  Turnaround
                </th>
                <th
                  scope="col"
                  className="pb-3 font-medium text-muted-foreground text-center"
                >
                  Collection
                </th>
                <th
                  scope="col"
                  className="pb-3 font-medium text-muted-foreground text-center"
                >
                  Biomarkers
                </th>
                <th
                  scope="col"
                  className="pb-3 font-medium text-muted-foreground text-right"
                >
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
                          className="object-contain"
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
                        <ListedName provider={provider} />
                        <ProviderRatingBadge
                          provider={provider.providerId}
                          className="text-xs text-muted-foreground"
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-4 text-center">
                    <RoutePrices
                      test={provider}
                      priceClassName="text-lg text-primary"
                    />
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
                      {provider.countLabel ||
                        provider.biomarkerCount ||
                        "Not stated"}
                    </span>
                  </td>
                  <td className="py-4 text-right">
                    {isSoldOut(provider.id) ? (
                      <SoldOutNotice />
                    ) : canBookDirect(provider.url, provider.url_verified) ? (
                      <>
                        <BookLink
                          provider={{ ...provider, url: provider.url }}
                          testName={testName}
                          label="Book Now"
                          size="sm"
                          className=""
                          iconClassName="h-3.5 w-3.5 ml-1"
                        />
                        <AffiliateCommissionNote className="mt-1 max-w-[200px]" />
                      </>
                    ) : (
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

        {/* Narrower: one card for each provider */}
        <div className="@3xl:hidden space-y-4">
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
                      className="object-contain"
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
                    <ListedName provider={provider} />
                    <ProviderRatingBadge
                      provider={provider.providerId}
                      className="text-xs text-muted-foreground"
                    />
                  </div>
                  <div className="ml-auto min-w-0 text-right">
                    <RoutePrices
                      test={provider}
                      priceClassName="text-lg text-primary"
                    />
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
                      {provider.countLabel
                        ? provider.countLabel
                        : provider.biomarkerCount
                          ? countLabel(provider.biomarkerCount, "biomarker")
                          : "Biomarkers not stated"}
                    </span>
                  </div>
                </div>

                {isSoldOut(provider.id) ? (
                  <SoldOutNotice className="w-full py-2" />
                ) : canBookDirect(provider.url, provider.url_verified) ? (
                  <>
                    <BookLink
                      provider={{ ...provider, url: provider.url }}
                      testName={testName}
                      label="Book"
                      className="w-full"
                      iconClassName="h-4 w-4 ml-2"
                    />
                    <AffiliateCommissionNote className="mt-2 text-center" />
                  </>
                ) : (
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
