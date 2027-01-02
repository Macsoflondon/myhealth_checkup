import {
  ArrowLeft,
  AlertTriangle,
  ExternalLink,
  Stethoscope,
} from "lucide-react";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { useQuery } from "@tanstack/react-query";
import type { GapDetectorResult } from "@/api/supabase/gapDetector.api";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { priceHeadline } from "@/lib/collection-routes";
import { viewPricingQueryOptions, type ViewPricing } from "@/lib/viewPricing";

type Area = GapDetectorResult["first"][number];

const NHS_SCREENING_URL =
  "https://www.nhs.uk/tests-and-treatments/nhs-screening/";

const STATUS: Record<Area["status"], { label: string; className: string }> = {
  due: {
    label: "Part of a usual health check",
    className: "bg-brand-turquoise/15 text-brand-navy",
  },
  extra: {
    label: "Often left out of a usual check",
    className: "bg-amber-100 text-amber-900",
  },
  recent: {
    label: "Probably covered by your last check",
    className: "bg-green-100 text-green-900",
  },
};

const StatusBadge = ({ status }: { status: Area["status"] }) => (
  <Badge className={`text-xs font-medium ${STATUS[status].className}`}>
    {STATUS[status].label}
  </Badge>
);

/** Live prices by test id. Null while they load. */
type Prices = ReadonlyMap<string, ViewPricing> | null;

/** A test's cheapest price, always with the way of giving a sample it buys. */
function TestPrice({ id, prices }: { id: string; prices: Prices }) {
  const soldOut = useSoldOutTests().isSoldOut(id);
  const pricing = prices?.get(id);
  if (!pricing)
    return (
      <>
        <span className="block max-w-32 text-xs text-brand-navy/70">
          {prices ? "See the test page for the price" : "Loading the price"}
        </span>
        {soldOut && <SoldOutNotice className="mt-1" />}
      </>
    );
  const { text, label, note } = priceHeadline(pricing);
  return (
    <>
      <span className="block text-sm font-bold text-brand-navy">{text}</span>
      <span className="block max-w-36 text-xs text-brand-navy">{label}</span>
      {note && (
        <span className="block max-w-36 text-xs text-brand-navy/70">
          {note}
        </span>
      )}
      {soldOut && <SoldOutNotice className="mt-1" />}
    </>
  );
}

function AreaTests({ area, prices }: { area: Area; prices: Prices }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-brand-navy" data-no-translate="true">
        {area.explanation}
      </p>
      {area.tests.length === 0 ? (
        <p className="text-sm text-brand-navy/70">
          No listed test covers this area right now.
        </p>
      ) : (
        <ul className="space-y-2">
          {area.tests.map((test) => (
            <li key={test.id}>
              <a
                href={`/provider/${encodeURIComponent(test.providerId)}/tests/${encodeURIComponent(test.id)}`}
                className="flex items-start justify-between gap-3 rounded-lg border border-brand-navy/15 bg-white p-3 hover:border-brand-turquoise"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-brand-navy">
                    {test.name}
                  </span>
                  <span className="block text-xs text-brand-navy/70">
                    {test.provider}
                  </span>
                  <span className="mt-1 block text-xs text-brand-navy/80">
                    {test.measures}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <TestPrice id={test.id} prices={prices} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What the hidden gap detector found, with urgent advice before all else. */
export function GapResults({
  result,
  onRestart,
}: {
  result: GapDetectorResult;
  onRestart: () => void;
}) {
  const hasAreas = result.first.length > 0;
  const testIds = [...result.first, ...result.others].flatMap(({ tests }) =>
    tests.map(({ id }) => id),
  );
  const { data: priced, isPending } = useQuery({
    ...viewPricingQueryOptions(testIds),
    enabled: testIds.length > 0,
  });
  const prices = isPending
    ? null
    : new Map((priced ?? []).map((row) => [row.id, row]));
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-bold text-brand-navy">
          Your health check gaps
        </h1>
        <Button variant="outline" size="sm" onClick={onRestart}>
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
          Change my answers
        </Button>
      </div>

      {result.urgentAdvice && (
        <Alert className="border-red-200 bg-red-50">
          <AlertTriangle className="h-4 w-4 text-red-600" aria-hidden="true" />
          <AlertDescription className="text-red-800">
            <strong>Please read this first.</strong> {result.urgentAdvice}
          </AlertDescription>
        </Alert>
      )}

      <Card className="space-y-4 p-5">
        <p className="text-sm text-brand-navy" data-no-translate="true">
          {result.summary}
        </p>
        {result.covered > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-brand-navy">
              Your last check probably covered {result.covered} of these{" "}
              {result.total} areas.
            </p>
            <Progress
              value={(result.covered / result.total) * 100}
              className="h-2"
              aria-label={`${result.covered} of ${result.total} areas`}
            />
          </div>
        )}
        {hasAreas && (
          <p className="text-xs text-brand-navy/70">
            {result.source === "ai"
              ? "AI (Claude, made by Anthropic) chose which areas come first. Our own rules set what a usual check covers and which tests match. AI can make mistakes, so check each test before you book."
              : "Our own rules chose these areas and tests, without AI."}{" "}
            A usual check here means what an NHS Health Check looks at. Private
            checks differ, so look at your last report. Commission never affects
            the choice.
          </p>
        )}
      </Card>

      {result.nhsChecks.length > 0 && (
        <Card className="space-y-4 p-5">
          <h2 className="font-heading text-lg font-semibold text-brand-navy">
            Free NHS checks at your age
          </h2>
          <dl className="space-y-3">
            {result.nhsChecks.map((check) => (
              <div key={check.name}>
                <dt className="text-sm font-semibold text-brand-navy">
                  {check.name}
                </dt>
                <dd className="text-sm text-brand-navy/80">{check.detail}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-brand-navy/70">
            Ages are for England, from GOV.UK (January 2026). Scotland, Wales
            and Northern Ireland can differ. If you think you have missed one,
            ask your GP surgery.{" "}
            <a
              href={NHS_SCREENING_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              NHS screening
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </p>
        </Card>
      )}

      {hasAreas && (
        <section aria-labelledby="gap-first" className="space-y-3">
          <h2
            id="gap-first"
            className="font-heading text-lg font-semibold text-brand-navy"
          >
            Areas to look at first
          </h2>
          {result.first.map((area) => (
            <Card key={area.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-heading text-base font-semibold text-brand-navy">
                  {area.name}
                </h3>
                <StatusBadge status={area.status} />
              </div>
              <AreaTests area={area} prices={prices} />
            </Card>
          ))}
        </section>
      )}

      {result.others.length > 0 && (
        <section aria-labelledby="gap-others">
          <h2
            id="gap-others"
            className="font-heading text-lg font-semibold text-brand-navy"
          >
            Other areas
          </h2>
          <Accordion type="multiple">
            {result.others.map((area) => (
              <AccordionItem key={area.id} value={area.id}>
                <AccordionTrigger className="text-left text-sm text-brand-navy">
                  <span className="flex flex-wrap items-center gap-2">
                    {area.name}
                    <StatusBadge status={area.status} />
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <AreaTests area={area} prices={prices} />
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      )}

      {hasAreas && (
        <p className="text-xs text-brand-navy/70">
          Each price is the lowest one, with the way of giving your sample that
          it covers. Open a test to see its other prices, and check the current
          price with the provider before you book.
        </p>
      )}

      <div className="flex items-start gap-3 rounded-lg border border-brand-navy/15 bg-brand-navy/5 p-4">
        <Stethoscope
          className="mt-0.5 h-5 w-5 shrink-0 text-brand-navy"
          aria-hidden="true"
        />
        <div className="space-y-2 text-sm text-brand-navy">
          <p>{result.doctorAdvice}</p>
          <p className="text-xs text-brand-navy/70">
            {result.medicalDisclaimer}
          </p>
        </div>
      </div>
    </div>
  );
}
