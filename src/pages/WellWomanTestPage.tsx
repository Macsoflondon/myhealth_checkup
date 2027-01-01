import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock } from "lucide-react";

const WellWomanTestPage = () => {
  const testData: TestPageData = {
    title: "Well woman blood test",
    description:
      "Measures hormones and general health markers in one panel, by test.",
    category: "Women's Health",
    breadcrumbTitle: "Well Woman Test",
    metaTitle:
      "Well woman blood test: compare UK providers | YourHealth Checkup",
    metaDescription:
      "Compare Well Woman Tests from top UK providers. See which measure hormones, iron, thyroid, cholesterol and blood sugar.",

    biomarkerSections: [
      {
        title: "Female hormones",
        markers: [
          "Oestradiol (Estrogen)",
          "Progesterone",
          "Testosterone",
          "Luteinising Hormone (LH)",
          "Follicle Stimulating Hormone (FSH)",
        ],
      },
      {
        title: "General Health",
        markers: [
          "Full Blood Count",
          "Iron Status & Ferritin",
          "Thyroid Function (TSH, T3, T4)",
          "Cholesterol Profile",
          "Diabetes Screening (HbA1c)",
        ],
      },
    ],

    highlights: [
      {
        title: "Key areas covered",
        items: [
          "Hormones that change across your cycle",
          "Hormones that change around the menopause",
          "Iron and blood count",
          "Thyroid, cholesterol and blood sugar",
        ],
        bgColor: "bg-primary/10",
        textColor: "text-primary",
      },
    ],

    featureBadges: [
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Female focus" },
    ],

    whyChooseTitle: "Why Choose Well Woman Testing?",
    whyChooseItems: [
      "Hormones and general health markers in one panel",
      "Each test's page lists what it measures",
      "A result to discuss with your GP",
    ],

    panel: "well-woman",
  };

  return <TestPageTemplate data={testData} />;
};
export default WellWomanTestPage;
