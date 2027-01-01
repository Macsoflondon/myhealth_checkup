import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock } from "lucide-react";

const LipidProfileTestPage = () => {
  const testData: TestPageData = {
    title: "Lipid profile test",
    description:
      "Measures cholesterol and triglycerides, which doctors use to judge your risk of heart disease.",
    category: "Heart Health",
    breadcrumbTitle: "Lipid profile test",
    metaTitle: "Lipid profile test: compare UK providers | YourHealth Checkup",
    metaDescription:
      "Compare Lipid Profile Tests from UK providers. Check cholesterol levels, heart disease risk and cardiovascular health.",

    biomarkerSections: [
      {
        title: "Cholesterol markers",
        markers: [
          "Total Cholesterol",
          "LDL Cholesterol (bad)",
          "HDL Cholesterol (good)",
          "Triglycerides",
        ],
      },
      {
        title: "On some panels",
        markers: ["Non-HDL cholesterol", "Cholesterol ratios"],
      },
    ],

    highlights: [
      {
        title: "HEART UK's guide levels for healthy adults",
        items: [
          "Total cholesterol: below 5.0 mmol/L",
          "LDL cholesterol: below 3.0 mmol/L",
          "HDL cholesterol: above 1.0 mmol/L for men and 1.2 mmol/L for women",
          "Triglycerides: below 1.7 mmol/L after a fast, or 2.0 mmol/L without one",
        ],
        bgColor: "bg-amber-50 dark:bg-amber-900/20",
        textColor: "text-amber-800 dark:text-amber-200",
      },
    ],

    featureBadges: [
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Heart health" },
    ],

    whyChooseTitle: "Why Test Cholesterol Levels?",
    whyChooseItems: [
      "High cholesterol raises the risk of a heart attack or stroke",
      "High cholesterol usually has no symptoms",
      "If a close relative had a heart attack or stroke before age 60, your risk of high cholesterol can be higher",
      "Diet and lifestyle changes can improve levels",
      "If you are 40 to 74 and live in England, ask about the free NHS Health Check",
    ],

    panel: "lipid-profile",
  };

  return <TestPageTemplate data={testData} />;
};

export default LipidProfileTestPage;
