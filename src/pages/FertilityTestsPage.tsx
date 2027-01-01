import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Heart } from "lucide-react";

const FertilityTestsPage = () => (
  <DbCategoryPage
    canonicalCategory="fertility"
    seoTitle="Fertility tests | YourHealth Checkup"
    seoDescription="Non-invasive prenatal testing (NIPT), fertility screening, gender reveal and paternity tests during pregnancy. Compare prices and samples."
    seoKeywords="NIPT, prenatal testing, gender reveal, fertility blood test, AMH test, pregnancy blood test"
    canonicalUrl="https://myhealthcheckup.co.uk/fertility-tests"
    headline="Fertility and prenatal tests"
    subtitle="Non-invasive prenatal testing, fertility screening, and pregnancy blood tests from UK providers."
    benefitsTitle="What a prenatal test tells you"
    benefits={[
      {
        icon: Shield,
        title: "A blood sample",
        description:
          "The laboratory looks at DNA from the placenta in the mother's blood",
      },
      {
        icon: Activity,
        title: "A screening result",
        description: "A screening test gives a chance, not a diagnosis",
      },
      {
        icon: Heart,
        title: "Who to ask",
        description:
          "Talk to your midwife or doctor before you test and about the result",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Fertility tests" }]}
  />
);

export default FertilityTestsPage;
