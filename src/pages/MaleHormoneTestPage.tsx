import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock, Shield } from "lucide-react";

const MaleHormoneTestPage = () => {
  const testData: TestPageData = {
    title: "Male hormone test",
    description:
      "Measure testosterone, prolactin levels and other key male hormones to detect imbalances that may be impacting mood, libido, energy levels and overall wellbeing.",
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
      { icon: Shield, label: "UKAS accredited" },
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Actionable insights" },
    ],

    whyChooseTitle: "Why Test Male Hormones?",
    whyChooseItems: [
      "Identify causes of low energy and fatigue",
      "Assess factors affecting mood and motivation",
      "Understand impacts on physical performance",
      "Monitor testosterone levels as you age",
      "Guide lifestyle and treatment decisions",
    ],

    panel: "male-hormones",
  };

  return <TestPageTemplate data={testData} />;
};

export default MaleHormoneTestPage;
