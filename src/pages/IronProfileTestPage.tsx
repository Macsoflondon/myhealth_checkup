import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock } from "lucide-react";

const IronProfileTestPage = () => {
  const testData: TestPageData = {
    title: "Iron profile test",
    description:
      "Measures iron and ferritin. Doctors use these markers to look for iron deficiency and iron overload.",
    category: "Blood Tests",
    breadcrumbTitle: "Iron profile test",
    metaTitle: "Iron profile test: compare UK providers | YourHealth Checkup",
    metaDescription:
      "Compare Iron Profile Tests from top UK providers. Check for iron deficiency, anaemia and iron overload with comprehensive iron status testing.",

    biomarkerSections: [
      {
        title: "Iron markers",
        markers: [
          "Serum Iron",
          "Ferritin (iron stores)",
          "Total Iron Binding Capacity (TIBC)",
          "Transferrin Saturation",
        ],
      },
      {
        title: "Related tests",
        markers: [
          "Haemoglobin levels",
          "Red blood cell count",
          "Mean cell volume (MCV)",
          "Vitamin B12 & Folate",
        ],
      },
    ],

    highlights: [
      {
        title:
          "Symptoms of iron deficiency anaemia. See your GP if you have them",
        items: [
          "Tiredness and a lack of energy",
          "Skin that is paler than usual",
          "Shortness of breath",
          "Heart palpitations",
          "Headaches",
        ],
        bgColor: "bg-red-50 dark:bg-red-900/20",
        textColor: "text-red-800 dark:text-red-200",
      },
    ],

    featureBadges: [
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Energy insights" },
    ],

    whyChooseTitle: "Why Test Iron Levels?",
    whyChooseItems: [
      "Heavy periods and pregnancy are very common causes of iron deficiency anaemia",
      "Your red blood cells need iron to carry oxygen",
      "Ask your GP or a pharmacist before you take iron tablets",
      "A doctor can use the result to look for too little or too much iron",
    ],

    panel: "iron-profile",
  };

  return <TestPageTemplate data={testData} />;
};

export default IronProfileTestPage;
