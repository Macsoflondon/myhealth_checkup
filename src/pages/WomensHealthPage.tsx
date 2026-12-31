import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Heart, Baby, Users } from "lucide-react";

const WomensHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="womens-health"
    seoTitle="Women's health tests | YourHealth Checkup"
    seoDescription="Comprehensive women's health testing including hormones, fertility, menopause, and PCOS screening from trusted UK providers. Compare prices and book today."
    seoKeywords="women's health tests, hormone test, fertility test, menopause test, PCOS test, well woman test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/womens-health"
    headline="Women's health tests"
    subtitle="Compare women's health tests from UK providers: hormones, fertility, menopause and PCOS."
    benefitsTitle="What women's health tests tell you"
    benefits={[
      {
        icon: Heart,
        title: "Hormone balance",
        description: "Oestradiol, progesterone, FSH and LH, by test",
      },
      {
        icon: Baby,
        title: "Fertility planning",
        description: "AMH and other hormones linked to egg reserve and cycle",
      },
      {
        icon: Users,
        title: "After your result",
        description:
          "Take a result outside the range, or any symptom, to your GP",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Women's Health" }]}
  />
);

export default WomensHealthPage;
