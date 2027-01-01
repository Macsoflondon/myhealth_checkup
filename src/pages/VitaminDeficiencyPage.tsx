import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Zap, Shield, Sun } from "lucide-react";

const VitaminDeficiencyPage = () => (
  <DbCategoryPage
    canonicalCategory="vitamins"
    seoTitle="Vitamin deficiency tests | YourHealth Checkup"
    seoDescription="Compare vitamin and mineral tests from UK providers: vitamin D, B12, iron and folate."
    seoKeywords="vitamin deficiency test, vitamin D test, B12 test, iron studies, folate test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/vitamins"
    headline="Vitamin and mineral tests"
    subtitle="Compare tests that measure vitamin and mineral levels, from UK providers."
    benefitsTitle="What vitamin tests tell you"
    benefits={[
      {
        icon: Zap,
        title: "Tiredness",
        description:
          "Low iron, vitamin B12 or folate can cause it, and so can many other things. See your GP",
      },
      {
        icon: Shield,
        title: "What they measure",
        description: "Vitamin D, vitamin B12, folate, iron and more, by test",
      },
      {
        icon: Sun,
        title: "Before you supplement",
        description: "Ask your GP or a pharmacist about your result first",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Vitamins" }]}
  />
);

export default VitaminDeficiencyPage;
