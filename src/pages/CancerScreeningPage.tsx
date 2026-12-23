import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Search, Info, FileText } from "lucide-react";

const CancerScreeningPage = () => (
  <DbCategoryPage
    canonicalCategory="cancer-screening"
    seoTitle="Cancer screening | myhealth checkup"
    pillLabel="Cancer screening"
    seoDescription="Compare cancer screening tests from accredited UK providers: prostate, bowel, breast and cervical cancer tests."
    seoKeywords="cancer screening, prostate cancer test, bowel cancer screening, breast cancer markers, multi-cancer detection"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/cancer"
    headline="Cancer screening tests"
    subtitle="Compare private cancer screening tests from UK providers, from PSA (prostate-specific antigen) blood tests to bowel screening kits. A result can prompt a conversation with your GP, but no single test confirms or rules out cancer."
    searchPlaceholder="Search by cancer type or marker — e.g. 'PSA', 'ovarian'"
    trustStats={[
      { value: "28,000+", label: "Tests compared" },
      { value: "4.8★", label: "Average rating" },
      { value: "6+", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What cancer screening tests can show"
    benefits={[
      {
        icon: Search,
        title: "Early signs",
        description:
          "Some tests look for markers that can rise before symptoms appear, so you can take a raised result to your GP sooner.",
      },
      {
        icon: Info,
        title: "Known limits",
        description:
          "Tumour markers, proteins that some cancers release into the blood, can also rise for harmless reasons. A normal result does not exclude cancer.",
      },
      {
        icon: FileText,
        title: "Who reads your results",
        description:
          "Each provider sets out who reviews your results and whether a doctor's comment is included. Check the test page before you book.",
      },
    ]}
    breadcrumbs={[
      { label: "Home", href: "/" },
      { label: "Compare tests", href: "/compare" },
      { label: "Cancer screening" },
    ]}
    breadcrumbBackLabel="Back to Compare"
  />
);

export default CancerScreeningPage;
