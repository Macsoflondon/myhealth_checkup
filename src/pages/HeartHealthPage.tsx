import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Heart, Shield, TrendingUp } from "lucide-react";

const HeartHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="heart"
    seoTitle="Heart health blood tests UK | YourHealth Checkup"
    seoDescription="Compare cardiovascular tests from UK providers: cholesterol, lipid profiles and heart risk markers."
    seoKeywords="heart health tests, cholesterol test, lipid profile, cardiac risk assessment, cardiovascular screening"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/heart"
    headline="Heart health tests"
    subtitle="Compare cholesterol and heart risk tests from UK providers."
    benefitsTitle="What heart tests tell you"
    benefits={[
      {
        icon: Heart,
        title: "What they measure",
        description:
          "Cholesterol, triglycerides and inflammation, which doctors use to judge risk",
      },
      {
        icon: Shield,
        title: "What they cannot show",
        description:
          "That your heart is healthy. See your GP about symptoms, whatever the result",
      },
      {
        icon: TrendingUp,
        title: "Monitor progress",
        description: "Compare one result with the next",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Heart health" }]}
  />
);

export default HeartHealthPage;
