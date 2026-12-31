import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import HiddenGapDetector from "@/components/ai/HiddenGapDetector";

const HiddenGapDetectorPage = () => {
  return (
    <>
      <Helmet>
        {/* The route's head() owns the title, description, canonical address
            and share tags, so the server's HTML carries them once. */}
        <meta
          name="keywords"
          content="preventive health screening, health gap detector, missing health tests, NHS screening guidelines, UK health checks, preventive healthcare"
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
