import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Users } from "lucide-react";

const MensHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="mens-health"
    seoTitle="Men's health tests | myhealth checkup"
    seoDescription="Comprehensive men's health testing including testosterone, prostate PSA, erectile dysfunction, and complete male wellness screening from £45."
    seoKeywords="men's health tests, testosterone test, prostate PSA test, male hormones, erectile dysfunction test, well man test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/mens-health"
    headline="Men's health tests"
    subtitle="Comprehensive male health screening including testosterone, prostate health, erectile dysfunction, and complete wellness testing tailored for men's unique health needs."
    benefitsTitle="Why choose men's health testing?"
    benefits={[
      {
        icon: Shield,
        title: "Early detection",
        description: "Identify health issues before symptoms develop",
      },
      {
        icon: Activity,
        title: "Optimise performance",
        description: "Maximise energy, strength, and overall male vitality",
      },
      {
        icon: Users,
        title: "Preventive care",
        description: "Take control of your health with proactive screening",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Men's Health" }]}
  />
);

export default MensHealthPage;
