import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Zap, Shield, Sun } from "lucide-react";

const VitaminDeficiencyPage = () => (
  <DbCategoryPage
    canonicalCategory="vitamins"
    seoTitle="Vitamin deficiency tests | YourHealth Checkup"
    seoDescription="Compare vitamin and mineral deficiency tests from UK providers — vitamin D, B12, iron and folate testing."
    seoKeywords="vitamin deficiency test, vitamin D test, B12 test, iron studies, folate test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/vitamins"
    headline="Vitamin and mineral tests"
    subtitle="Identify hidden vitamin deficiencies affecting your energy, immunity and wellbeing."
    benefitsTitle="Why test for vitamin deficiencies?"
    benefits={[
      {
        icon: Zap,
        title: "Boost energy",
        description: "Address fatigue from B12, iron and vitamin D deficiency",
      },
      {
        icon: Shield,
        title: "Strengthen immunity",
        description: "Vitamins C, D and zinc support a strong immune system",
      },
      {
        icon: Sun,
        title: "Improve mood",
        description: "Vitamin D, B12 and folate support mental wellbeing",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Vitamins" }]}
  />
);

export default VitaminDeficiencyPage;
