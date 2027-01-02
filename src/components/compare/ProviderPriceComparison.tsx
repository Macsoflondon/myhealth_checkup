import { providerLinkRel } from "@/lib/affiliate/commission-disclosure";
import { useId } from "react";
import {
  ShowMoreTests,
  useShownTests,
} from "@/components/common/ShowMoreTests";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Award, ExternalLink } from "lucide-react";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import {
  EducationalProviderDetails,
  EducationalProviderPrice,
} from "./educational-provider-details";
import type { EducationalProvider } from "@/services/educational-test-catalogue";
import { getTestDetailUrl } from "@/utils/providerRoutes";
import { TestLinksWithoutScript } from "@/components/common/TestLinksWithoutScript";
import { Link } from "@/lib/router-compat";

export function ProviderPriceComparison({
  providers,
  testName,
}: {
  providers: EducationalProvider[];
  testName: string;
}) {
  const listId = useId();
  const { shown, showMore } = useShownTests(testName);
  return (
    <Card className="mt-6 min-w-0 bg-brand-navy border-brand-navy">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-on-dark">
          <Award className="h-5 w-5 shrink-0 text-brand-turquoise" />
          Price comparison
        </CardTitle>
        <p className="text-xs text-on-dark-muted">
          Sorted by lowest price. Each price names the way of giving your sample
          that it covers.
        </p>
      </CardHeader>
      <CardContent className="min-w-0">
        {providers.length === 0 && (
          <p className="text-sm text-on-dark-muted">
            No matched catalogue tests available.
          </p>
        )}
        <div id={listId} className="space-y-3">
          {providers.slice(0, shown).map((provider) => (
            <div
              key={provider.id}
              className="grid min-w-0 gap-3 rounded-lg border border-on-dark/20 p-3 sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <div className="min-w-0">
                <h4 className="font-medium text-on-dark break-words">
                  {provider.name}
                </h4>
                <p className="mb-2 text-sm text-on-dark-muted break-words">
                  <Link
                    to={getTestDetailUrl(provider.providerId, provider.id)}
                    className="underline underline-offset-2 hover:text-on-dark"
                  >
                    {provider.testName}
                  </Link>
                </p>
                <EducationalProviderDetails provider={provider} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-start">
                <div className="sm:max-w-[12rem] sm:text-right">
                  <EducationalProviderPrice provider={provider} />
                </div>
                <Button
                  size="sm"
                  className="min-h-11 bg-brand-turquoise text-brand-navy hover:bg-brand-pink hover:text-on-dark"
                  asChild
                >
                  <a
                    href={provider.bookingUrl}
                    target="_blank"
                    rel={providerLinkRel(provider.providerId, "noopener")}
                  >
                    Book
                    <span className="sr-only">
                      {" "}
                      {provider.testName} with {provider.name} (opens in a new
                      tab)
                    </span>
                    <ExternalLink className="ml-1 h-3 w-3" />
                  </a>
                </Button>
              </div>
            </div>
          ))}
        </div>
        <ShowMoreTests
          shown={shown}
          total={providers.length}
          controls={listId}
          onMore={showMore}
          className="text-on-dark-muted"
        />
        <TestLinksWithoutScript
          tests={providers
            .slice(shown)
            .map((test) => ({ ...test, name: test.testName }))}
        />
        <AffiliateCommissionNote className="mt-4 text-on-dark-muted" />
      </CardContent>
    </Card>
  );
}
