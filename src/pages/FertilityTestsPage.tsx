import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Heart } from "lucide-react";

const FertilityTestsPage = () => (
  <DbCategoryPage
    canonicalCategory="fertility"
    seoTitle="Fertility tests | myhealth checkup"
    pillLabel="Fertility & prenatal"
    seoDescription="Non-invasive prenatal testing (NIPT), fertility screening, gender reveal, and paternity tests during pregnancy. Safe screening from 8 weeks."
    seoKeywords="NIPT, prenatal testing, gender reveal, fertility blood test, AMH test, pregnancy blood test"
    canonicalUrl="https://myhealthcheckup.co.uk/fertility-tests"
    headline="Fertility and prenatal tests"
    subtitle="Compare fertility, pregnancy and prenatal blood tests from UK providers, including AMH (anti-Müllerian hormone, a marker of egg reserve) and NIPT (non-invasive prenatal testing), which looks at fragments of the baby's DNA in the mother's blood."
    searchPlaceholder="Search by test type — e.g. 'NIPT', 'gender reveal', 'AMH'"
    trustStats={[
      { value: "15,000+", label: "Tests compared" },
      { value: "4.9★", label: "Average rating" },
      { value: "4", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What fertility and prenatal tests can show"
    benefits={[
      {
        icon: Shield,
        title: "Blood sample only",
        description:
          "NIPT uses a blood sample from the mother, so the test itself carries no risk of miscarriage.",
      },
      {
        icon: Activity,
        title: "Screening, not diagnosis",
        description:
          "NIPT estimates the chance of conditions such as Down's syndrome. A high-chance result needs a diagnostic test, such as amniocentesis, to confirm it.",
      },
      {
        icon: Heart,
        title: "Fertility hormones",
        description:
          "AMH and FSH (follicle-stimulating hormone) give an estimate of egg reserve. They cannot predict whether you will conceive.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Fertility tests" }]}
  />
);

export default FertilityTestsPage;
