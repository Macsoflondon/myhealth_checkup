import TestPageTemplate from "@/components/tests/TestPageTemplate";
import { TestPageData } from "@/types/TestPageTypes";
import { Heart, Clock } from "lucide-react";

const FemaleHormonesTestPage = () => {
  const testData: TestPageData = {
    title: "Female hormone test",
    description:
      "Measures oestradiol, progesterone, FSH, LH and other hormones, by test.",
    category: "Hormones",
    breadcrumbTitle: "Female hormone test",
    metaTitle: "Female hormone test: compare UK providers | YourHealth Checkup",
    metaDescription:
      "Compare Female Hormone Tests from top UK providers. Test oestrogen, progesterone, FSH, LH and other hormones affecting fertility, cycles and menopause.",

    biomarkerSections: [
      {
        title: "Primary hormones",
        markers: [
          "Oestradiol (E2)",
          "Progesterone",
          "Follicle Stimulating Hormone (FSH)",
          "Luteinising Hormone (LH)",
        ],
      },
      {
        title: "Supporting markers",
        markers: [
          "Prolactin",
          "Testosterone",
          "Sex Hormone Binding Globulin (SHBG)",
          "Anti-Müllerian Hormone (AMH)",
        ],
      },
    ],

    featureBadges: [
      { icon: Clock, label: "Fast results" },
      { icon: Heart, label: "Actionable insights" },
    ],

    whyChooseTitle: "Why Test Female Hormones?",
    whyChooseItems: [
      "See the hormones that change across your cycle",
      "Some panels measure AMH, a marker of ovarian reserve",
      "If you are 45 or over, doctors rarely need a blood test to recognise menopause",
      "A result to discuss with your GP",
    ],

    panel: "female-hormones",
  };

  return <TestPageTemplate data={testData} />;
};

export default FemaleHormonesTestPage;
