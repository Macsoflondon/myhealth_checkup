import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import { ReviewScoresPolicy } from "@/components/compliance/ReviewScoresPolicy";

const ReviewScoresPolicyPage = () => (
  <div className="flex min-h-screen flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Review scores policy"
        subtitle="Which review scores we show, what we check and how to report one."
      />
      <ReviewScoresPolicy />
    </main>
    <Footer />
  </div>
);

export default ReviewScoresPolicyPage;
