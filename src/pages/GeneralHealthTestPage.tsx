import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock } from "lucide-react";

const GeneralHealthTestPage = () => {
  const testData: TestPageData = {
    title: "General health test",
    description:
      "Measures cholesterol, liver, iron, blood sugar and other markers in one panel.",
    category: "General Health",
    breadcrumbTitle: "General health test",
    metaTitle: "General health test: compare UK providers | YourHealth Checkup",
    metaDescription:
      "Compare General Health Tests from top UK providers. See which measure cholesterol, liver, blood sugar and more.",

    biomarkerSections: [
      {
        title: "Blood health",
        markers: [
          "Full Blood Count (FBC)",
          "Iron Status",
          "Vitamin B12 & Folate",
        ],
      },
      {
        title: "Metabolic health",
        markers: [
          "Cholesterol Profile",
          "Diabetes Screening (HbA1c)",
          "Liver Function Tests",
        ],
      },
    ],

    featureBadges: [
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Health insights" },
    ],

    whyChooseTitle: "Why Choose a General Health Test?",
    whyChooseItems: [
      "Markers of liver, kidney, blood sugar and cholesterol in one panel",
      "Establish baseline health measurements",
      "Monitor progress of lifestyle changes",
      "A result to discuss with your GP",
      "No GP referral required",
    ],

    panel: "general-health",
  };

  return <TestPageTemplate data={testData} />;
};

export default GeneralHealthTestPage;
