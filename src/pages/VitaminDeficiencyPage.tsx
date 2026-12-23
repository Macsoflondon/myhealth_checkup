import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Zap, Shield, Sun } from "lucide-react";

const VitaminDeficiencyPage = () => (
  <DbCategoryPage
    canonicalCategory="vitamins"
    seoTitle="Vitamin deficiency tests | myhealth checkup"
    pillLabel="Vitamins & Minerals"
    seoDescription="Compare vitamin and mineral deficiency tests from UK providers — vitamin D, B12, iron and folate testing."
    seoKeywords="vitamin deficiency test, vitamin D test, B12 test, iron studies, folate test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/vitamins"
    headline="Vitamin and mineral tests"
    subtitle="Compare vitamin and mineral blood tests from UK providers, covering vitamin D, B12, folate, iron and ferritin, the protein that stores iron in your body."
    searchPlaceholder="Search by nutrient — e.g. 'vitamin D', 'B12'"
    trustStats={[
      { value: "33,000+", label: "Tests compared" },
      { value: "4.7★", label: "Average rating" },
      { value: "6", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What vitamin tests can show"
    benefits={[
      {
        icon: Zap,
        title: "Possible causes of tiredness",
        description:
          "Low iron, B12 or vitamin D can cause fatigue. A test shows whether your levels sit within the reference range.",
      },
      {
        icon: Shield,
        title: "Before you supplement",
        description:
          "A baseline result helps you and your GP decide whether a supplement makes sense, and at what dose.",
      },
      {
        icon: Sun,
        title: "Track change",
        description:
          "A repeat test after a few months shows whether diet changes or supplements have raised your levels.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Vitamins" }]}
    compareUrl="/compare?category=vitamins"
  />
);

export default VitaminDeficiencyPage;
