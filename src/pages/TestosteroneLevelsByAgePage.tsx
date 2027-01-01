import { Link } from "@/lib/router-compat";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Helmet } from "react-helmet-async";
import { ArrowRight, Beaker, ShieldCheck, Activity } from "lucide-react";
import { MainLayout } from "@/layouts/MainLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BASE_URL } from "@/lib/seo";

const SLUG = "testosterone-levels-by-age";
const TITLE = "Testosterone levels by age";
const DESCRIPTION =
  "An independent UK guide to how testosterone changes with age, what UK doctors call low, and how to compare private testosterone tests on YourHealth Checkup.";
const CANONICAL = `${BASE_URL}/blog/${SLUG}`;
const PUBLISHED = "2026-06-19";
const UPDATED = "2027-01-01";

const faqs = [
  {
    q: "What is considered a normal testosterone level in the UK?",
    a: "Each laboratory sets its own range and prints it on your report, so compare your result with that one. The British Society for Sexual Medicine treats a total testosterone below 12 nmol/L as low or borderline, and asks for a second test.",
  },
  {
    q: "What time of day should testosterone be tested?",
    a: "In the morning, when testosterone is highest. The British Society for Sexual Medicine advises a sample between 7am and 11am, after a fast where possible, and a second test when the first result is low or borderline.",
  },
  {
    q: "What is the difference between total and free testosterone?",
    a: "Total testosterone measures all circulating testosterone, most of which is bound to proteins such as SHBG. Free testosterone is the small, biologically active fraction. When total testosterone sits at the lower end of the range, calculating free testosterone (using SHBG and albumin) gives a clearer picture.",
  },
  {
    q: "Can I order a private testosterone test in the UK without a GP?",
    a: "Yes. Several UK providers offer self-pay testosterone testing, with either a finger-prick sample at home or a venous draw at a clinic. YourHealth Checkup lets you compare biomarkers, sample method, turnaround and price side by side.",
  },
  {
    q: "Does a low testosterone result mean I need treatment?",
    a: "Not by itself. The British Society for Sexual Medicine asks doctors for at least two morning samples, and they read the results beside your symptoms. Speak to a qualified clinician about your results. YourHealth Checkup does not provide diagnosis or treatment.",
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
      name: "Testosterone Levels by Age",
      item: CANONICAL,
    },
  ],
};

const TestosteroneLevelsByAgePage = () => {
  return (
    <MainLayout>
      <Helmet>
        {/* The route's head() owns the title, description, canonical address
            and share tags, so the server's HTML carries them once. */}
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
          <span className="text-slate-700">Testosterone Levels by Age</span>
        </nav>

        <header className="mb-10">
          <Badge variant="secondary" className="mb-4">
            Hormone health · UK guide
          </Badge>
          <h1 className="text-4xl lg:text-5xl font-semibold tracking-tight mb-4">
            Testosterone levels by age: a UK guide
          </h1>
          <p className="text-lg text-slate-700 leading-relaxed">
            Testosterone falls slowly as men get older, and each laboratory sets
            its own range. This independent guide explains how the level
            changes, what UK doctors call low, and how to choose a private test
            if you want to see your own level.
          </p>
          <p className="text-sm text-slate-600 mt-4">
            Last updated: 1 January 2027 · Editorially independent · Not medical
            advice
          </p>
        </header>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">Why testosterone matters</h2>
          <p>
            Testosterone is the primary male sex hormone, produced mainly in the
            testes and, in smaller amounts, by the adrenal glands. Women make
            testosterone too, in smaller amounts.
          </p>
          <p>
            From around age 30 to 40, testosterone in men falls by about 1% a
            year. The NHS says this fall is unlikely to cause problems by
            itself. Some men develop a testosterone deficiency later in life,
            called late-onset hypogonadism. The NHS describes it as uncommon and
            not a normal part of ageing.
          </p>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">What range is normal?</h2>
          <p>
            Each laboratory sets its own range, and your report shows the one it
            used. Compare your result with that range, and ask your GP about a
            result outside it.
          </p>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">
            What counts as "low" in the UK?
          </h2>
          <p>
            The British Society for Sexual Medicine treats a total testosterone
            below 12 nmol/L as low or borderline, and asks for at least two
            morning samples. Between 8 and 12 nmol/L, it advises doctors to
            measure SHBG and work out free testosterone. Doctors read the
            results beside your symptoms.
          </p>
          <p>
            A single result outside the reference range is not a diagnosis.
            Illness and some medicines can lower testosterone, which is one
            reason doctors repeat the test. They may also measure SHBG, LH and
            prolactin to look for the cause.
          </p>
        </section>

        <section className="mb-10 space-y-4">
          <h2 className="text-2xl font-semibold">NHS and private testing</h2>
          <p>
            If you have symptoms, such as erection problems, low sexual desire
            or tiredness, see your GP first. Your GP can order a testosterone
            test free of charge when you need one. A private test shows your
            level. It does not replace that visit.
          </p>
          <p>
            Look for a laboratory that UKAS accredits to ISO 15189, and for a
            clinic registered with the Care Quality Commission. A test on
            YourHealth Checkup shows a badge for each where we hold the register
            reference.
          </p>
        </section>

        <section className="mb-10">
          <h2 className="text-2xl font-semibold mb-4">
            How to choose the right testosterone test
          </h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <Card>
              <CardHeader>
                <Beaker className="w-6 h-6 mb-2 text-[#22c0d4]" />
                <CardTitle className="text-base">Biomarkers covered</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">
                Some tests measure total testosterone alone. Others add SHBG and
                calculated free testosterone, and larger panels add LH, FSH,
                oestradiol and prolactin.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <Activity className="w-6 h-6 mb-2 text-[#e70d69]" />
                <CardTitle className="text-base">Sample method</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">
                You can give a finger-prick sample at home or a sample from a
                vein at a clinic. Each test's page names the sample it needs.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <ShieldCheck className="w-6 h-6 mb-2 text-[#22c0d4]" />
                <CardTitle className="text-base">Accreditation</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">
                Check that UKAS accredits the laboratory (ISO 15189) and that
                the clinic is registered with the CQC. A test shows a badge for
                each where we hold the register reference.
              </CardContent>
            </Card>
          </div>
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
            Compare testosterone tests on YourHealth Checkup
          </h2>
          <p className="text-slate-700 mb-6">
            Independent, side-by-side comparison of biomarkers, sample method,
            typical turnaround and price across UK providers. No upselling, no
            pay-to-rank.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/tests/hormones">
                Compare testosterone tests{" "}
                <ArrowRight className="ml-2 w-4 h-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/tests/mens-health">Browse men's health panels</Link>
            </Button>
          </div>
        </section>

        <p className="text-xs text-slate-600">
          Editorial note: this article is for information only and does not
          constitute medical advice, diagnosis or treatment. Always discuss test
          results with a qualified clinician. YourHealth Checkup is an
          independent comparison platform and does not provide clinical care.
          Turnaround times are typical, not guaranteed.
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

export default TestosteroneLevelsByAgePage;
