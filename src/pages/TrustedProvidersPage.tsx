import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import FeaturedProvidersGlass from "@/components/sections/FeaturedProvidersGlass";
import { StandardPageHero } from "@/components/layout/StandardPageHero";
import { useProviderAccreditations } from "@/hooks/queries/useProviderAccreditations";
import { accreditationCountLines } from "@/lib/provider-accreditation";

const TrustedProvidersPage = () => {
  const { counts } = useProviderAccreditations();
  return (
    <>
      <Helmet>
        <meta
          name="keywords"
          content="UK health test providers, private blood test providers, medical testing UK"
        />

        {/* Open Graph tags */}
        <meta property="og:type" content="website" />

        {/* Twitter Card tags */}
        <meta name="twitter:card" content="summary_large_image" />

        {/* Structured Data */}
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebPage",
            name: "Trusted UK Health Test Providers",
            description:
              "The UK private health test providers YourHealth Checkup compares.",
            url: "https://myhealthcheckup.co.uk/trusted-providers",
            mainEntity: {
              "@type": "Organization",
              name: "YourHealth Checkup",
              description:
                "Independent comparison platform for private health tests in the UK",
            },
          })}
        </script>
      </Helmet>

      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        {/* The figures are counted from the accreditation record when the
            page renders. None is typed, and a count of none is left out. */}
        <StandardPageHero
          title="Providers we compare"
          strapline="Each provider's rating, tests and prices, with any accreditation the public registers confirm."
          stats={accreditationCountLines(counts)}
        />
        <main className="flex-1">
          <FeaturedProvidersGlass />
        </main>
        <section className="bg-white py-12 px-4 sm:px-6">
          <div className="max-w-[1280px] mx-auto">
            <QuizCTABanner />
          </div>
        </section>
        <Footer />
      </div>
    </>
  );
};

export default TrustedProvidersPage;
