import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock } from "lucide-react";

const MaleHormoneTestPage = () => {
  const testData: TestPageData = {
    title: "Male hormone test",
    description:
      "Measures testosterone, prolactin and other hormones, by test.",
    category: "Hormones",
    breadcrumbTitle: "Male hormone test",
    metaTitle: "Male hormone test: compare UK providers | YourHealth Checkup",
    metaDescription:
      "Compare Male Hormone Tests from top UK providers. Test testosterone, DHEA, cortisol and other key male hormones affecting energy, mood and performance.",

    biomarkerSections: [
      {
        title: "Primary hormones",
        markers: [
          "Total Testosterone",
          "Free Testosterone",
          "DHEA Sulphate",
          "Cortisol",
        ],
      },
      {
        title: "Supporting markers",
        markers: [
          "Sex Hormone Binding Globulin (SHBG)",
          "Luteinising Hormone (LH)",
          "Follicle Stimulating Hormone (FSH)",
          "Prolactin",
        ],
      },
    ],

    featureBadges: [
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Actionable insights" },
    ],

    whyChooseTitle: "Why Test Male Hormones?",
    whyChooseItems: [
      "See your testosterone level",
      "Some panels add SHBG, which helps show how much testosterone your body can use",
      "Testosterone is highest in the morning, so follow the sample instructions",
      "A result to discuss with your GP",
    ],

    panel: "male-hormones",
  };

  return <TestPageTemplate data={testData} />;
};

export default MaleHormoneTestPage;
