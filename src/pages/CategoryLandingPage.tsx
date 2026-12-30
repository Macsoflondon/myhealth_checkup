import { withBrand } from "@/lib/seo/route-head";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import React, { useMemo } from "react";
import { labelMidSentence, withoutTestsSuffix } from "@/lib/display-label";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { useParams, Link, useNavigate } from "@/lib/router-compat";
import { Helmet } from "react-helmet-async";
import MainLayout from "@/layouts/MainLayout";

import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { RecommendedTestsCarousel } from "@/components/compare/RecommendedTestsCarousel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  CheckCircle,
  ArrowRight,
  Shield,
  Sparkles,
  TrendingUp,
  Users,
  Scale,
  Activity,
  Search,
  LineChart,
  AlertCircle,
  BarChart3,
  Heart,
  Baby,
  Calendar,
  Zap,
  Pill,
} from "lucide-react";
import { getCategoryContent } from "@/data/categoryContent";
import RelatedLinks from "@/components/seo/RelatedLinks";
import {
  categoryCanonicalPath,
  getCategoryGuideLinks,
} from "@/lib/internal-links";
import { useProvidersByCategory } from "@/hooks/queries/useProvidersByTestType";
import { useRecommendedTests } from "@/hooks/queries/useRecommendedTests";
import { Loader2 } from "lucide-react";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";

// Icon mapping for benefits
const iconMap: Record<string, React.ElementType> = {
  Scale,
  TrendingUp,
  Sparkles,
  Activity,
  Search,
  LineChart,
  Heart,
  AlertCircle,
  BarChart3,
  Baby,
  Calendar,
  Users,
  Zap,
  Shield,
  Pill,
};

const CategoryLandingPage: React.FC = () => {
  const { category } = useParams<{ category: string }>();
  const navigate = useNavigate();

  // Get category content
  const content = useMemo(() => {
    if (!category) return null;
    return getCategoryContent(category);
  }, [category]);

  const guideLinks = useMemo(
    () => (content ? getCategoryGuideLinks(content.slug) : []),
    [content],
  );

  // Fetch tests for this category
  const { data: providerTests = [], isLoading: isLoadingTests } =
    useProvidersByCategory(content?.slug ?? "", !!content);

  // Fetch recommended tests
  const { data: recommendedTests = [], isLoading: isLoadingRecommended } =
    useRecommendedTests(content?.slug ?? "", 8);

  // Handle test selection for carousel
  const handleSelectTest = () => {
    navigate(`/compare?category=${content?.slug ?? ""}`);
  };

  // If no content found, show 404-like state
  if (!content) {
    return (
      <MainLayout>
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-center max-w-md">
            <h1 className="text-2xl font-bold mb-4">Category not found</h1>
            <p className="text-muted-foreground mb-6">
              We couldn't find tests for this category. Browse our available
              categories below.
            </p>
            <Button asChild>
              <Link to="/compare">Browse all tests</Link>
            </Button>
          </div>
        </div>
      </MainLayout>
    );
  }

  // The same address the route head names, so the page never names two.
  const canonicalUrl = `https://myhealthcheckup.co.uk${categoryCanonicalPath(content.slug)}`;

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-background">
        <Helmet>
          <title>{withBrand(content.title)}</title>
          <meta name="description" content={content.metaDescription} />
          <meta name="keywords" content={content.keywords.join(", ")} />
          <link rel="canonical" href={canonicalUrl} />
          <meta name="robots" content="index, follow" />

          {/* Open Graph */}
          <meta property="og:type" content="website" />
          <meta property="og:site_name" content="YourHealth Checkup" />
          <meta property="og:title" content={content.title} />
          <meta property="og:description" content={content.metaDescription} />
          <meta property="og:url" content={canonicalUrl} />
          <meta
            property="og:image"
            content="https://myhealthcheckup.co.uk/og-image.png"
          />
          <meta property="og:locale" content="en_GB" />

          {/* Twitter Card */}
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:site" content="@myhealthcheckup" />
          <meta name="twitter:title" content={content.title} />
          <meta name="twitter:description" content={content.metaDescription} />
          <meta
            name="twitter:image"
            content="https://myhealthcheckup.co.uk/og-image.png"
          />

          {/* JSON-LD Structured Data */}
          <script type="application/ld+json">
            {JSON.stringify({
              "@context": "https://schema.org",
              "@type": "MedicalWebPage",
              name: content.heroTitle,
              description: content.metaDescription,
              url: canonicalUrl,
              isPartOf: {
                "@type": "WebSite",
                name: "YourHealth Checkup",
                url: "https://myhealthcheckup.co.uk",
              },
              mainEntity: {
                "@type": "MedicalTest",
                name: content.name,
                description: content.introduction,
              },
              breadcrumb: {
                "@type": "BreadcrumbList",
                itemListElement: [
                  {
                    "@type": "ListItem",
                    position: 1,
                    name: "Home",
                    item: "https://myhealthcheckup.co.uk",
                  },
                  {
                    "@type": "ListItem",
                    position: 2,
                    name: "Tests",
                    item: "https://myhealthcheckup.co.uk/test-categories",
                  },
                  {
                    "@type": "ListItem",
                    position: 3,
                    name: content.name,
                    item: canonicalUrl,
                  },
                ],
              },
            })}
          </script>
          {content.faqs && content.faqs.length > 0 && (
            <script type="application/ld+json">
              {JSON.stringify({
                "@context": "https://schema.org",
                "@type": "FAQPage",
                mainEntity: content.faqs.map((faq) => ({
                  "@type": "Question",
                  name: faq.question,
                  acceptedAnswer: { "@type": "Answer", text: faq.answer },
                })),
              })}
            </script>
          )}
        </Helmet>

        <MainLayout>
          <div className="max-w-7xl mx-auto px-6 py-8">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground font-montserrat mb-2">
              {content.heroTitle}
            </h1>
            <p className="text-muted-foreground text-lg mb-6">
              {content.heroSubtitle}
            </p>
            {/* Breadcrumb */}

            {/* Introduction */}
            <section className="mt-8 mb-12">
              <div className="max-w-3xl">
                <p className="text-lg text-muted-foreground leading-relaxed">
                  {content.introduction}
                </p>
                {guideLinks.length > 0 && (
                  <p className="mt-4 text-base text-foreground">
                    Before you compare, read our{" "}
                    {guideLinks.map((guide, idx) => (
                      <React.Fragment key={guide.to}>
                        {idx > 0 &&
                          (idx === guideLinks.length - 1 ? " or " : ", ")}
                        <Link
                          to={guide.to}
                          className="font-medium text-primary underline underline-offset-4"
                        >
                          {guide.label}
                        </Link>
                      </React.Fragment>
                    ))}
                    .
                  </p>
                )}
              </div>
            </section>

            {/* Recommended Tests Carousel */}
            {!isLoadingRecommended && recommendedTests.length > 0 && (
              <section className="mb-12">
                <AffiliateCommissionNote className="mb-4" />
                <RecommendedTestsCarousel
                  tests={recommendedTests}
                  category={content.slug}
                  onSelectTest={handleSelectTest}
                  selectedTestIds={[]}
                  isLoading={isLoadingRecommended}
                />
              </section>
            )}

            {/* Benefits Section */}
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-6">
                Why consider{" "}
                {labelMidSentence(withoutTestsSuffix(content.name))} tests?
              </h2>
              <div className="grid md:grid-cols-3 gap-6">
                {content.benefits.map((benefit, idx) => {
                  const IconComponent = iconMap[benefit.icon] || Sparkles;
                  return (
                    <Card key={idx} className="border-border bg-card">
                      <CardContent className="pt-6">
                        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                          <IconComponent className="h-6 w-6 text-primary" />
                        </div>
                        <h3 className="font-semibold text-lg mb-2">
                          {benefit.title}
                        </h3>
                        <p className="text-muted-foreground text-sm">
                          {benefit.description}
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>

            {/* Health Concerns Section */}
            <section className="mb-12 bg-muted/30 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-foreground mb-6">
                Common health concerns
              </h2>
              <p className="text-muted-foreground mb-6">
                Consider testing if you're experiencing any of these symptoms or
                concerns:
              </p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {content.healthConcerns.map((concern, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 bg-background rounded-lg p-4 border border-border"
                  >
                    <CheckCircle className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                    <span className="text-sm">{concern}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Provider Comparison Table */}
            {isLoadingTests ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : providerTests.length > 0 ? (
              <section className="mb-12">
                <GroupedTestsTable
                  tests={providerTests}
                  title={`Compare ${labelMidSentence(content.name)} from UK providers`}
                />
              </section>
            ) : null}

            {/* Who Should Test Section */}
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-6">
                Who should consider{" "}
                {labelMidSentence(withoutTestsSuffix(content.name))} tests?
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {content.whoShouldTest.map((who, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 p-4 rounded-lg border border-border bg-card"
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/10 flex items-center justify-center shrink-0">
                      <Users className="h-4 w-4 text-accent" />
                    </div>
                    <span className="text-sm font-medium">{who}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* FAQs Section */}
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-6">
                Frequently asked questions
              </h2>
              <Accordion type="single" collapsible className="w-full">
                {content.faqs.map((faq, idx) => (
                  <AccordionItem key={idx} value={`faq-${idx}`}>
                    <AccordionTrigger className="text-left font-medium">
                      {faq.question}
                    </AccordionTrigger>
                    <AccordionContent className="text-muted-foreground">
                      {faq.answer}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </section>

            {/* CTA Section */}
            <section className="bg-gradient-to-r from-primary to-primary/80 rounded-2xl p-8 text-center text-white">
              <h2 className="text-2xl font-bold mb-4">
                Ready to take control of your health?
              </h2>
              <p className="text-white/90 mb-6 max-w-2xl mx-auto">
                Compare {content.name.toLowerCase()} from trusted UK providers.
                All laboratories are UKAS accredited with results reviewed by
                qualified professionals.
              </p>
              <div className="flex flex-col sm:flex-row flex-wrap gap-4 justify-center">
                <Button
                  size="lg"
                  variant="secondary"
                  className="w-full sm:w-auto gap-2 whitespace-nowrap"
                  asChild
                >
                  <Link to={`/compare?category=${content.slug}`}>
                    <span className="truncate">
                      Compare {labelMidSentence(content.name)}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full sm:w-auto bg-white/10 border-white/30 text-white hover:bg-white/20 whitespace-nowrap"
                  asChild
                >
                  <Link to="/how-it-works">How it works</Link>
                </Button>
              </div>
            </section>
          </div>
          <RelatedLinks categorySlug={content.slug} />

          <section className="bg-white py-12 px-4 sm:px-6">
            <div className="max-w-[1280px] mx-auto">
              <QuizCTABanner />
            </div>
          </section>
        </MainLayout>
      </div>
    </ErrorBoundary>
  );
};

export default CategoryLandingPage;
