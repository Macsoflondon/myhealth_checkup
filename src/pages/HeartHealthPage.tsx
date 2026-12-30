import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Heart, Shield, TrendingUp } from "lucide-react";

const HeartHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="heart"
    seoTitle="Heart health blood tests UK | YourHealth Checkup"
    seoDescription="Compare cardiovascular tests — cholesterol, lipid profiles and cardiac risk assessment — from trusted UK providers."
    seoKeywords="heart health tests, cholesterol test, lipid profile, cardiac risk assessment, cardiovascular screening"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/heart"
    headline="Heart health tests"
    subtitle="Comprehensive cardiovascular screening — monitor your risk and take proactive steps for a healthier heart."
    benefitsTitle="Why test your heart health?"
    benefits={[
      {
        icon: Heart,
        title: "Early detection",
        description: "Identify risk factors before symptoms appear",
      },
      {
        icon: Shield,
        title: "Prevention",
        description: "Take action to prevent heart disease",
      },
      {
        icon: TrendingUp,
        title: "Monitor progress",
        description: "Track improvements over time",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Heart health" }]}
  />
);

export default HeartHealthPage;
