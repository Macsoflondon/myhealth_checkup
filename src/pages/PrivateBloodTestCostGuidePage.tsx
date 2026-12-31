import { Link } from "@/lib/router-compat";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Helmet } from "react-helmet-async";
import { ArrowRight, PoundSterling, ShieldCheck, Beaker } from "lucide-react";
import { MainLayout } from "@/layouts/MainLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BASE_URL } from "@/lib/seo";

const SLUG = "private-blood-test-cost-guide";
const TITLE = "Private blood test cost in the UK";
const DESCRIPTION =
  "What a private blood test price covers in the UK, what it can leave out, and where to compare what each provider charges.";
const CANONICAL = `${BASE_URL}/blog/${SLUG}`;
const PUBLISHED = "2026-07-19";
const UPDATED = "2026-12-31";

/** Where the prices are, read from the catalogue. None is typed here. */
const PRICE_PAGES = [
  {
    to: "/tests/blood-tests",
    label: "The lowest prices for seven kinds of blood test",
  },
  { to: "/tests/general-health", label: "General health panels" },
  { to: "/tests/hormones", label: "Hormone tests" },
  { to: "/tests/thyroid", label: "Thyroid tests" },
  { to: "/tests/vitamins", label: "Vitamin and mineral tests" },
];

const hiddenCosts = [
  {
    label: "Taking the blood sample",
    detail:
      "Some prices cover a home kit or a clinic visit. Others leave the blood draw out. Our prices name the way of giving your sample that they cover.",
  },
  {
    label: "A clinician's review",
    detail:
      "Some providers include a written review of your results. Others charge for one, or offer none. A test's page says so when the provider states it.",
  },
  {
    label: "Postage",
    detail:
      "Check whether the provider pays for the return of your sample, and whether the parcel is tracked.",
  },
  {
    label: "A second test",
    detail:
      "Testosterone and thyroid results can need a second sample. Ask your GP before you pay for a repeat.",
  },
];

const faqs = [
  {
    q: "How much does a private blood test cost in the UK?",
    a: "It depends on the number of biomarkers, how your sample is taken and whether a clinician reviews the results. Prices change, so this guide types none. Our blood tests page shows the lowest prices for seven kinds of test, read from each provider's own website.",
  },
  {
    q: "How much is a private blood test in the UK for hormones?",
    a: "A test of one hormone costs less than a panel. Our hormone and thyroid pages list the price of each test, with the way of giving your sample that it covers.",
  },
  {
    q: "Why do private blood test prices vary so much?",
    a: "Prices reflect the number of biomarkers, the assay method (LC-MS/MS versus immunoassay), whether a phlebotomist or clinic visit is included, and whether a doctor reviews the results. Larger panels use more reagents and clinician time, which is where most of the cost sits.",
  },
  {
    q: "Are cheaper private blood tests less accurate?",
    a: "Not necessarily. Cheaper tests usually cover fewer markers. To judge the laboratory, look for a UKAS badge on the test: it shows where we hold the register reference for the laboratory that analyses it.",
  },
  {
    q: "Can I claim a private blood test on health insurance?",
    a: "Most UK private medical insurance policies only cover diagnostic tests requested by a specialist as part of active treatment. Self-referred wellness testing is generally paid out of pocket. Check your policy wording before assuming reimbursement.",
  },
  {
    q: "Is a home finger-prick test the same as a clinic blood draw?",
    a: "For common markers such as cholesterol, HbA1c, vitamin D, thyroid and ferritin, a finger-prick sample is analytically equivalent to venous blood when collected correctly. A small number of tests (for example insulin, some hormones and full haematology) require a venous draw.",
  },
];

const articleJsonLd = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: TITLE,
  description: DESCRIPTION,
  url: CANONICAL,
  inLanguage: "en-GB",
  datePublished: PUBLISHED,
  dateModified: UPDATED,
  isAccessibleForFree: true,
  author: { "@type": "Organization", name: "YourHealth Checkup" },
  publisher: {
    "@type": "Organization",
    name: "YOURHEALTH CHECKUP LTD",
    url: BASE_URL,
  },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: BASE_URL },
    {
      "@type": "ListItem",
      position: 2,
      name: "Health Resource Hub",
      item: `${BASE_URL}/blog`,
    },
    {
      "@type": "ListItem",
      position: 3,
      name: "Private Blood Test Cost Guide",
      item: CANONICAL,
    },
  ],
};

const PrivateBloodTestCostGuidePage = () => {
  return (
    <MainLayout>
      <Helmet>
        <title>{`${TITLE} | YourHealth Checkup`.slice(0, 60)}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href={CANONICAL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:url" content={CANONICAL} />
        <meta property="og:locale" content="en_GB" />
        <script type="application/ld+json">
          {JSON.stringify(articleJsonLd)}
        </script>
        <script type="application/ld+json">{JSON.stringify(faqJsonLd)}</script>
        <script type="application/ld+json">
          {JSON.stringify(breadcrumbJsonLd)}
        </script>
      </Helmet>

      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16 text-[#081129]">
        <nav className="text-sm text-slate-600 mb-6" aria-label="Breadcrumb">
          <Link
            to="/"
            className="inline-flex min-h-6 items-center hover:text-[#081129]"
          >
            Home
          </Link>
          <span className="mx-2">/</span>
          <Link
            to="/blog"
            className="inline-flex min-h-6 items-center hover:text-[#081129]"
          >
            Health Resource Hub
          </Link>
          <span className="mx-2">/</span>
          <span className="text-slate-700">Private blood test cost guide</span>
        </nav>

        <header className="mb-10">
          <Badge variant="secondary" className="mb-4">
            Pricing · UK guide
          </Badge>
          <h1 className="text-4xl lg:text-5xl font-semibold tracking-tight mb-4">
            How much does a private blood test cost in the UK?
          </h1>
          <p className="text-lg text-slate-700 leading-relaxed">
            The price of a private blood test depends on what it measures, how
            your sample is taken and who reads the results. This guide explains
            what a price covers, what it can leave out, and how to choose a test
            that answers your question.
          </p>
          <p className="text-sm text-slate-600 mt-4">
            Last updated: 31 December 2026
          </p>
        </header>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">
            Where to see what each provider charges
          </h2>
          <p>
            Providers change their prices, so this guide types none. We read
            each price from the provider's own website every six hours and show
            it with the way of giving your sample that it covers.
          </p>
          <ul className="list-disc space-y-2 pl-6">
            {PRICE_PAGES.map((page) => (
              <li key={page.to}>
                <Link to={page.to} className="underline underline-offset-4">
                  {page.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">
            Hidden costs to check before you buy
          </h2>
          <p>
            A price can leave part of the test out. Check these four before you
            book.
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            {hiddenCosts.map((h) => (
              <Card key={h.label}>
                <CardHeader>
                  <CardTitle className="text-base">{h.label}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-slate-700">
                  {h.detail}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">
            How to match panel depth to your goal
          </h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <Card>
              <CardHeader>
                <PoundSterling className="w-6 h-6 mb-2 text-[#22c0d4]" />
                <CardTitle className="text-base">
                  Checking a single concern
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">
                A test of one marker, such as vitamin D, TSH, ferritin or PSA,
                is enough when you know what you want to measure.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <Beaker className="w-6 h-6 mb-2 text-[#e70d69]" />
                <CardTitle className="text-base">
                  Baseline or annual review
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">
                A general health panel covers several areas, such as thyroid,
                liver, kidney, cholesterol, iron and vitamins.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <ShieldCheck className="w-6 h-6 mb-2 text-[#22c0d4]" />
                <CardTitle className="text-base">
                  Symptom investigation
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">
                See your GP first if you have symptoms. A larger panel can add
                hormones and inflammation markers.
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">
            Are private blood tests worth the cost?
          </h2>
          <p>
            It depends on what the result would change. Your GP can order many
            of the same markers free of charge on the NHS when you need them. A
            private test costs money and can bring the result sooner.
          </p>
          <p>
            Ask two questions before you buy. What will you do with the result?
            Can your GP order the same test? If the result would change nothing,
            you do not need the test.
          </p>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">
            What to look for beyond price
          </h2>
          <p>
            Three things to check beyond price: UKAS accreditation (ISO 15189)
            of the laboratory that analyses the sample, CQC registration of a
            clinic in England, and a stated turnaround time. A test on
            YourHealth Checkup shows a UKAS or CQC badge where we hold the
            register reference. The comparison table shows the number of
            biomarkers, the sample method, the typical turnaround and the total
            price.
          </p>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">Frequently asked questions</h2>
          <div className="space-y-4">
            {faqs.map((f) => (
              <Card key={f.q}>
                <CardHeader>
                  <CardTitle className="text-base">{f.q}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-slate-700">
                  {f.a}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-[#22c0d4]/15 to-[#e70d69]/15 p-6 lg:p-8 mb-10">
          <h2 className="text-2xl font-semibold mb-2">
            Compare prices across UK providers
          </h2>
          <p className="text-slate-700 mb-6">
            See the tests side by side. No provider pays for a place in the
            order.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/compare">
                Compare blood test prices{" "}
                <ArrowRight className="ml-2 w-4 h-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/test-categories">Browse test categories</Link>
            </Button>
          </div>
        </section>

        <p className="text-xs text-slate-600">
          This article is for information only and is not medical advice.
          YourHealth Checkup is an independent comparison platform and does not
          provide clinical care.
        </p>
      </article>
      <section className="bg-white py-12 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto">
          <QuizCTABanner />
        </div>
      </section>
    </MainLayout>
  );
};

export default PrivateBloodTestCostGuidePage;
