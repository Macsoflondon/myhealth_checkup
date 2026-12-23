import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Heart, Shield, TrendingUp } from "lucide-react";

const HeartHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="heart"
    seoTitle="Heart health blood tests UK | myhealth checkup"
    pillLabel="Heart health"
    seoDescription="Compare cardiovascular tests — cholesterol, lipid profiles and cardiac risk assessment — from trusted UK providers."
    seoKeywords="heart health tests, cholesterol test, lipid profile, cardiac risk assessment, cardiovascular screening"
    canonicalUrl="https://myhealthcheckup.co.uk/heart-health"
    headline="Heart health tests"
    subtitle="Compare cholesterol and heart health blood tests from UK providers. Most panels measure your lipids, the blood fats such as LDL and HDL cholesterol, and some add markers of inflammation or blood sugar."
    searchPlaceholder="Search by symptom or test — e.g. 'cholesterol', 'blood pressure'"
    trustStats={[
      { value: "35,000+", label: "Tests compared" },
      { value: "4.8★", label: "Average rating" },
      { value: "6", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What heart health tests measure"
    benefits={[
      {
        icon: Heart,
        title: "Know your numbers",
        description:
          "A lipid panel reports total, LDL and HDL cholesterol and triglycerides, the figures your GP uses to estimate heart risk.",
      },
      {
        icon: Shield,
        title: "Risk, not diagnosis",
        description:
          "Results show risk factors. A blood test cannot tell you whether you have heart disease.",
      },
      {
        icon: TrendingUp,
        title: "Track change",
        description:
          "Repeat tests show whether changes to diet, exercise or medication have moved your cholesterol.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Heart health" }]}
    compareUrl="/compare?category=heart-health"
  />
);

export default HeartHealthPage;
