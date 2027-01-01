import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Zap, Activity, TrendingUp } from "lucide-react";

const SportsPerformancePage = () => (
  <DbCategoryPage
    canonicalCategory="sports-performance"
    seoTitle="Sports performance tests | YourHealth Checkup"
    seoDescription="Compare blood tests for people who train, from UK providers: hormones, iron, vitamins and muscle enzymes."
    seoKeywords="fitness health tests, bodybuilding blood tests, athletic blood tests, sports nutrition testing, recovery markers"
    canonicalUrl="https://myhealthcheckup.co.uk/sports-performance"
    headline="Sports and fitness tests"
    subtitle="Compare tests that measure hormones, iron, vitamins and muscle enzymes."
    benefitsTitle="What sports tests tell you"
    benefits={[
      {
        icon: Zap,
        title: "What they measure",
        description: "Each test's page lists its biomarkers",
      },
      {
        icon: Activity,
        title: "Track over time",
        description:
          "Compare one result with the next. Hard exercise can change some results",
      },
      {
        icon: TrendingUp,
        title: "After your result",
        description:
          "Take a result outside the range, or any symptom, to your GP",
      },
    ]}
    breadcrumbs={[
      { label: "Home", href: "/" },
      { label: "Sports-fitness health" },
    ]}
  />
);

export default SportsPerformancePage;
