import { Link } from "@/lib/router-compat";
import { ArrowRight } from "lucide-react";
import { MainLayout } from "@/layouts/MainLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GuidePrices, useGuidePrices } from "@/components/compare/guide-prices";
import { ferritinGuideFaqs } from "@/data/priceGuideContent";
import { ferritinPricesQueryOptions } from "@/services/blood-tests-hub";
import QuizCTABanner from "@/components/sections/QuizCTABanner";

/** Shown on the page. The route's head gives the same day to search engines. */
const UPDATED = "31 December 2026";

const comparisonRows = [
  {
    trait: "What it measures",
    ferritin: "Stored iron inside cells (mainly liver, spleen, bone marrow).",
    iron: "Iron currently circulating in blood, bound to transferrin.",
  },
  {
    trait: "Best for detecting",
    ferritin: "Low iron stores.",
    iron: "Iron in the blood on the day, read beside transferrin.",
  },
  {
    trait: "Reference range",
    ferritin: "Set by each laboratory and printed on your report.",
    iron: "Set by each laboratory and printed on your report.",
  },
  {
    trait: "Affected by inflammation",
    ferritin: "Yes. Infection can raise it.",
    iron: "Less so, but drops during acute illness.",
  },
  {
    trait: "Time-of-day sensitivity",
    ferritin: "Little change through the day.",
    iron: "Changes through the day. Follow your provider's instructions.",
  },
  {
    trait: "Sample type",
    ferritin: "See each test. The tables below name it.",
    iron: "See each test. The tables below name it.",
  },
];

const whenToTest = [
  {
    label: "You want to know your iron stores",
    detail:
      "Ferritin shows your stores. They fall before the iron in your blood does.",
  },
  {
    label: "You had a low or a borderline ferritin result",
    detail:
      "An iron panel adds serum iron and transferrin saturation, which help a clinician read the result.",
  },
  {
    label: "Your family has a history of iron overload",
    detail:
      "Speak to your GP. The NHS tests for haemochromatosis, a condition that builds up iron.",
  },
  {
    label: "You take iron tablets",
    detail:
      "Ask your GP or pharmacist when to test again. Do not start or stop iron on the strength of one result.",
  },
];

export default function FerritinVsIronComparisonGuidePage() {
  const prices = useGuidePrices(ferritinPricesQueryOptions);
  const faqs = ferritinGuideFaqs(prices);

  return (
    <MainLayout>
      <article className="bg-white">
        <header className="pt-8 mb-10 text-brand-navy">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <Badge className="mb-4 bg-brand-turquoise/10 text-brand-navy border-brand-turquoise/30">
              Iron Health Guide
            </Badge>
            <h1 className="type-page-title mb-4">
              Ferritin vs Iron: What's the Difference and Which Test Do You
              Need?
            </h1>
            <p className="text-brand-navy/80 text-base sm:text-lg leading-relaxed">
              Ferritin and serum iron measure two different things. This guide
              explains what each result shows, when each test helps, and what
              the tests cost.
            </p>
            <p className="text-brand-navy/70 text-sm mt-4">
              Last updated {UPDATED}
            </p>
          </div>
        </header>

        <section className="py-12 sm:py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129]"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              The short answer
            </h2>
            <p className="text-[#081129]/80 leading-relaxed">
              Ferritin measures your <strong>stored iron</strong>. Serum iron
              measures the <strong>iron in your blood</strong> at the time of
              the test. Stores fall first, so ferritin shows a shortage sooner.
              An iron panel measures both.
            </p>
          </div>
        </section>

        <section className="py-8 sm:py-12 bg-[#F5F5F5]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129] mb-8"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              Ferritin vs iron at a glance
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-[#081129]/10 bg-white">
              <table className="w-full text-sm sm:text-base">
                <thead className="bg-[#081129] text-white">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Trait</th>
                    <th className="text-left px-4 py-3 font-semibold">
                      Ferritin
                    </th>
                    <th className="text-left px-4 py-3 font-semibold">
                      Serum iron
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr
                      key={row.trait}
                      className="border-t border-[#081129]/10 align-top"
                    >
                      <td className="px-4 py-3 font-semibold text-[#081129]">
                        {row.trait}
                      </td>
                      <td className="px-4 py-3 text-[#081129]/80">
                        {row.ferritin}
                      </td>
                      <td className="px-4 py-3 text-[#081129]/80">
                        {row.iron}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="py-12 sm:py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129] mb-8"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              When each test is the right choice
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {whenToTest.map((item) => (
                <Card key={item.label} className="border-[#081129]/10">
                  <CardHeader className="pb-2">
                    <CardTitle
                      className="text-lg text-[#081129]"
                      style={{ fontFamily: "'Montserrat', sans-serif" }}
                    >
                      {item.label}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-[#081129]/80 leading-relaxed">
                    {item.detail}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="py-8 sm:py-12 bg-[#F5F5F5]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129] mb-8"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              What each provider charges
            </h2>
            <GuidePrices tables={prices} />
          </div>
        </section>

        <section className="py-12 sm:py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129]"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              How to interpret your results
            </h2>
            <p className="text-[#081129]/80 leading-relaxed">
              Inflammation, infection, alcohol and liver disease can raise
              ferritin, so a normal result can hide low stores. Serum iron
              changes through the day and after iron tablets. A clinician can
              read ferritin beside transferrin saturation, a full blood count
              and CRP, a marker of inflammation.
            </p>
            <p className="text-[#081129]/80 leading-relaxed">
              Compare your result with the range printed on your report. See
              your GP if it is outside that range or if you have symptoms.
            </p>
            <p className="text-[#081129]/70 text-sm leading-relaxed border-l-4 border-[#22c0d4] pl-4">
              This guide is for information. It does not replace advice from
              your GP. Talk to a clinician before you start or stop treatment.
            </p>
          </div>
        </section>

        <section className="py-12 sm:py-16 bg-[#F5F5F5]">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129] mb-8"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              Frequently asked questions
            </h2>
            <div className="space-y-4">
              {faqs.map((f) => (
                <Card key={f.q} className="border-[#081129]/10">
                  <CardHeader className="pb-2">
                    <CardTitle
                      className="text-lg text-[#081129]"
                      style={{ fontFamily: "'Montserrat', sans-serif" }}
                    >
                      {f.q}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-[#081129]/80 leading-relaxed">
                    {f.a}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="py-12 sm:py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6">
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#081129]"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              Compare ferritin and iron tests side by side
            </h2>
            <p className="text-[#081129]/80 max-w-2xl mx-auto">
              See each test's price, biomarkers, sample and result time. No
              provider pays for a place in the order.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="bg-gradient-to-r from-[#22c0d4] to-[#e70d69] text-white"
              >
                <Link to="/biomarker-database?search=ferritin">
                  Compare ferritin tests <ArrowRight className="ml-2 w-4 h-4" />
                </Link>
              </Button>
            </div>
            <QuizCTABanner className="text-left" />
          </div>
        </section>
      </article>
    </MainLayout>
  );
}
