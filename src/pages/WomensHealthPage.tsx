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
    subtitle="Comprehensive female health screening — hormones, fertility, menopause, and PCOS — designed for women's unique needs."
    benefitsTitle="Why choose women's health testing?"
    benefits={[
      {
        icon: Heart,
        title: "Hormone balance",
        description: "Early detection of women's health conditions",
      },
      {
        icon: Baby,
        title: "Fertility planning",
        description: "Comprehensive fertility and reproductive health insights",
      },
      {
        icon: Users,
        title: "Lifelong wellness",
        description: "Monitor and optimise health throughout every life stage",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Women's Health" }]}
  />
);

export default WomensHealthPage;
