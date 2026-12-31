import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { ClipboardCheck, Shield, Heart } from "lucide-react";

const CancerScreeningPage = () => (
  <DbCategoryPage
    canonicalCategory="cancer-screening"
    seoTitle="Cancer screening | YourHealth Checkup"
    seoDescription="Compare cancer screening tests from UK providers: prostate, bowel, breast and cervical cancer tests."
    seoKeywords="cancer screening, prostate cancer test, bowel cancer screening, breast cancer markers, multi-cancer detection"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/cancer"
    headline="Cancer screening tests"
    subtitle="Comprehensive cancer screening for early detection and peace of mind. Regular screening saves lives."
    benefitsTitle="Why choose cancer screening?"
    benefits={[
      {
        icon: Shield,
        title: "Early detection",
        description: "Catch cancer early when treatment is most effective",
      },
      {
        icon: Heart,
        title: "Peace of mind",
        description: "Regular screening provides reassurance about your health",
      },
      {
        icon: ClipboardCheck,
        title: "Clinical review",
        description:
          "A test's page says so where the provider states that a clinician reviews the result",
      },
    ]}
    breadcrumbs={[
      { label: "Home", href: "/" },
      { label: "Compare tests", href: "/compare" },
      { label: "Cancer screening" },
    ]}
  />
);

export default CancerScreeningPage;
