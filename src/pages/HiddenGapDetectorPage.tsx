import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import HiddenGapDetector from "@/components/ai/HiddenGapDetector";

const HiddenGapDetectorPage = () => {
  return (
    <>
      <Helmet>
        <title>Hidden gap detector | YourHealth Checkup</title>
        <meta
          name="description"
          content="See which free checks the NHS offers at your age, which areas a usual health check often leaves out, and which UK private tests cover them."
        />
        <meta
          name="keywords"
          content="preventive health screening, health gap detector, missing health tests, NHS screening guidelines, UK health checks, preventive healthcare"
        />
        <link
          rel="canonical"
          href="https://myhealthcheckup.co.uk/hidden-gap-detector"
        />

        <meta
          property="og:title"
          content="Hidden gap detector | YourHealth Checkup"
        />
        <meta
          property="og:description"
          content="See which free checks the NHS offers at your age, and which areas a usual health check often leaves out."
        />
        <meta property="og:type" content="website" />
        <meta
          property="og:url"
          content="https://myhealthcheckup.co.uk/hidden-gap-detector"
        />

        <meta name="twitter:card" content="summary_large_image" />
        <meta
          name="twitter:title"
          content="Hidden gap detector | YourHealth Checkup"
        />
        <meta
          name="twitter:description"
          content="See which free checks the NHS offers at your age, and which areas a usual health check often leaves out."
        />

        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: "Hidden gap detector",
            description:
              "A free tool that shows NHS checks by age and the areas a usual health check often leaves out",
            url: "https://myhealthcheckup.co.uk/hidden-gap-detector",
            applicationCategory: "HealthApplication",
            operatingSystem: "Web Browser",
            offers: {
              "@type": "Offer",
              price: "0",
              priceCurrency: "GBP",
            },
          })}
        </script>
      </Helmet>

      <div className="min-h-screen flex flex-col bg-white">
        <Header />
        <main className="flex-1 py-10">
          <HiddenGapDetector />
        </main>
        <Footer />
      </div>
    </>
  );
};

export default HiddenGapDetectorPage;
