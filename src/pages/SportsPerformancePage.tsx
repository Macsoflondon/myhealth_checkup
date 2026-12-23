import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Zap, Activity, TrendingUp } from "lucide-react";

const SportsPerformancePage = () => (
  <DbCategoryPage
    canonicalCategory="sports-performance"
    seoTitle="Sports performance tests | myhealth checkup"
    pillLabel="Sports-fitness health"
    seoDescription="Optimise your fitness and athletic performance with comprehensive health blood tests from trusted UK providers."
    seoKeywords="fitness health tests, bodybuilding blood tests, athletic blood tests, sports nutrition testing, recovery markers"
    canonicalUrl="https://myhealthcheckup.co.uk/sports-performance"
    headline="Sports and fitness tests"
    subtitle="Compare blood tests for active people from UK providers, covering iron, vitamin D, hormones and muscle markers such as CK (creatine kinase), an enzyme that rises after hard training."
    searchPlaceholder="Search by sport or goal — e.g. 'marathon', 'muscle recovery'"
    trustStats={[
      { value: "62,000+", label: "Tests compared" },
      { value: "4.7★", label: "Average rating" },
      { value: "6", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What sports blood tests measure"
    benefits={[
      {
        icon: Zap,
        title: "Nutrition markers",
        description:
          "Ferritin (your iron stores), vitamin D and B12 show whether low stores could explain tiredness in training.",
      },
      {
        icon: Activity,
        title: "Recovery markers",
        description:
          "Hard exercise in the days before a test can raise CK and cortisol, so check the provider's preparation advice.",
      },
      {
        icon: TrendingUp,
        title: "Compare like with like",
        description:
          "Testing at the same point in your training cycle makes one result easier to compare with the next.",
      },
    ]}
    breadcrumbs={[
      { label: "Home", href: "/" },
      { label: "Sports-fitness health" },
    ]}
    compareUrl="/compare?category=sports-performance"
  />
);

export default SportsPerformancePage;
