import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Heart, Baby, Users } from "lucide-react";

const WomensHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="womens-health"
    seoTitle="Women's health tests | myhealth checkup"
    pillLabel="Women's health"
    seoDescription="Comprehensive women's health testing including hormones, fertility, menopause, and PCOS screening from trusted UK providers. Compare prices and book today."
    seoKeywords="women's health tests, hormone test, fertility test, menopause test, PCOS test, well woman test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/womens-health"
    headline="Women's health tests"
    subtitle="Compare women's health blood tests from UK providers, covering hormones, fertility, menopause and PCOS (polycystic ovary syndrome). Each listing shows the biomarkers included, the price and how you give your sample."
    searchPlaceholder="Search by symptom or test — e.g. 'irregular periods', 'menopause'"
    trustStats={[
      { value: "50,000+", label: "Tests compared" },
      { value: "4.8★", label: "Average rating" },
      { value: "6", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What women's health tests measure"
    benefits={[
      {
        icon: Heart,
        title: "Hormone levels",
        description:
          "Tests measure oestradiol and the hormones that control ovulation, FSH (follicle-stimulating hormone) and LH (luteinising hormone). Levels change across your cycle and around menopause.",
      },
      {
        icon: Baby,
        title: "Fertility planning",
        description:
          "AMH (anti-Müllerian hormone) gives an estimate of your egg reserve. It cannot predict whether you will conceive.",
      },
      {
        icon: Users,
        title: "Timing matters",
        description:
          "Some hormone tests need a sample on a set day of your cycle. Check the provider's instructions before you book.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Women's Health" }]}
    compareUrl="/compare?category=womens-health"
  />
);

export default WomensHealthPage;
