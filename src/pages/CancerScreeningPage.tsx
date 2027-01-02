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
    subtitle="Compare private cancer screening tests from UK providers by price, sample and result time."
    benefitsTitle="What a screening test can show"
    benefits={[
      {
        icon: Shield,
        title: "What it can show",
        description:
          "A sign that needs checking, such as a raised PSA or blood in a stool sample",
      },
      {
        icon: Heart,
        title: "What it cannot show",
        description:
          "That you do or do not have cancer. See your GP about any symptom, whatever the result",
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
