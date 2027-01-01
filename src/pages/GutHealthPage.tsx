import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Heart } from "lucide-react";

const GutHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="gut"
    seoTitle="Gut health tests | YourHealth Checkup"
    seoDescription="Compare gut health and microbiome tests from UK providers: digestive markers, food intolerance and bacterial analysis."
    seoKeywords="gut health test, microbiome test, food intolerance, digestive health"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/gut"
    headline="Gut health tests"
    subtitle="Compare tests for digestive health from UK providers."
    benefitsTitle="What gut tests tell you"
    benefits={[
      {
        icon: Shield,
        title: "Coeliac tests",
        description:
          "They look for antibodies. Keep eating gluten until you have had the test",
      },
      {
        icon: Activity,
        title: "Microbiome tests",
        description:
          "They show which microbes are in one sample. Research has not agreed what a healthy mix is",
      },
      {
        icon: Heart,
        title: "See your GP",
        description:
          "A test does not explain symptoms. See your GP about any that worry you",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Gut Health" }]}
  />
);

export default GutHealthPage;
