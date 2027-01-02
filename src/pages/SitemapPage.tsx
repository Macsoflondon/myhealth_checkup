import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Link } from "@/lib/router-compat";
import PageBanner from "@/components/sections/PageBanner";
import {
  Home,
  FlaskConical,
  BookOpen,
  Building2,
  TestTube2,
  ShieldCheck,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";

interface SitemapSection {
  title: string;
  icon: LucideIcon;
  links: { name: string; path: string }[];
}

const siteStructure: SitemapSection[] = [
  {
    title: "Main pages",
    icon: Home,
    links: [
      { name: "Home", path: "/" },
      { name: "Compare tests", path: "/compare" },
      { name: "Test categories", path: "/test-categories" },
      { name: "Search", path: "/search" },
      { name: "Popular tests", path: "/popular-tests" },
      { name: "Compare by goal", path: "/compare/goals" },
      { name: "Compare by symptom", path: "/compare/symptoms" },
      { name: "How it works", path: "/how-it-works" },
      { name: "How we rank tests", path: "/how-we-rank" },
      { name: "About us", path: "/about" },
      { name: "About our reviewer", path: "/about/medical-review" },
    ],
  },
  {
    title: "Tests by category",
    icon: FlaskConical,
    links: [
      { name: "Blood tests", path: "/tests/blood-tests" },
      { name: "Home test kits", path: "/at-home-tests" },
      { name: "General health", path: "/tests/general-health" },
      { name: "Wellness", path: "/wellness" },
      { name: "Thyroid", path: "/tests/thyroid" },
      { name: "Hormones", path: "/tests/hormones" },
      { name: "Heart health", path: "/tests/heart" },
      { name: "Diabetes", path: "/tests/diabetes" },
      { name: "Vitamins", path: "/tests/vitamins" },
      { name: "Gut health", path: "/tests/gut" },
      { name: "Cancer screening", path: "/tests/cancer" },
      {
        name: "Compare cancer screening tests",
        path: "/cancer-screening-compare",
      },
      { name: "Fertility", path: "/fertility-tests" },
      { name: "Sports performance", path: "/sports-performance" },
      { name: "Men's health", path: "/tests/mens-health" },
      { name: "Women's health", path: "/tests/womens-health" },
    ],
  },
  {
    title: "Single test pages",
    icon: TestTube2,
    links: [
      { name: "General health test", path: "/test/general-health" },
      { name: "Iron profile test", path: "/test/iron-profile" },
      { name: "Lipid profile test", path: "/test/lipid-profile" },
      { name: "Male hormones test", path: "/test/male-hormones" },
      { name: "Female hormones test", path: "/test/female-hormones" },
      { name: "Well woman test", path: "/test/well-woman" },
      {
        name: "Medichecks men's health tests",
        path: "/medichecks/mens-health",
      },
    ],
  },
  {
    title: "Providers and tools",
    icon: Building2,
    links: [
      { name: "Providers we compare", path: "/trusted-providers" },
      { name: "Compare providers", path: "/providers/compare" },
      { name: "Test finder", path: "/find-test" },
      { name: "Hidden gap detector", path: "/hidden-gap-detector" },
      { name: "Blood test analysis", path: "/blood-test-analysis" },
      { name: "Partners", path: "/partners" },
    ],
  },
  {
    title: "Guides and reading",
    icon: BookOpen,
    links: [
      { name: "Biomarker guides", path: "/guides" },
      { name: "Biomarker library", path: "/biomarker-database" },
      { name: "Cancer biomarkers", path: "/cancer-biomarkers-reference" },
      { name: "Conditions", path: "/conditions" },
      { name: "Health resources", path: "/blog" },
      {
        name: "What private blood tests cost",
        path: "/blog/private-blood-test-cost-guide",
      },
      {
        name: "Ferritin and iron tests compared",
        path: "/blog/ferritin-vs-iron-comparison-guide",
      },
      {
        name: "Testosterone levels by age",
        path: "/blog/testosterone-levels-by-age",
      },
      { name: "FAQs", path: "/faqs" },
    ],
  },
  {
    title: "Legal and support",
    icon: ShieldCheck,
    links: [
      { name: "Contact us", path: "/contact" },
      { name: "Complaints", path: "/complaints" },
      { name: "Legal hub", path: "/legal" },
      { name: "Privacy policy", path: "/privacy-policy" },
      { name: "Terms and conditions", path: "/terms" },
      { name: "Cookie policy", path: "/cookies" },
      { name: "Review scores policy", path: "/review-scores-policy" },
      { name: "Accessibility", path: "/accessibility" },
      { name: "Trust and security", path: "/trust" },
      { name: "Affiliate disclosure", path: "/affiliate-disclosure" },
      { name: "Fair trading", path: "/fair-trading" },
      { name: "Modern slavery", path: "/modern-slavery" },
    ],
  },
];

const SitemapPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-grow bg-[#f7f9fc]">
        <PageBanner
          title="Site map"
          subtitle="Every section of the site, in one list."
        />

        <div className="container mx-auto px-4 py-12">
          <div className="max-w-6xl mx-auto">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {siteStructure.map((section) => {
                const Icon = section.icon;
                return (
                  <section
                    key={section.title}
                    className="bg-white rounded-xl p-6 shadow-sm border border-[#e3e9f2] hover:border-[#22c0d4] transition-colors"
                  >
                    <div className="flex items-center gap-3 mb-5">
                      <div className="w-10 h-10 rounded-lg bg-[#22c0d4]/10 flex items-center justify-center text-[#081129]">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <h2 className="text-lg font-bold text-[#081129] font-montserrat">
                        {section.title}
                      </h2>
                    </div>
                    <ul className="space-y-3">
                      {section.links.map((link) => (
                        <li key={link.path}>
                          <Link
                            to={link.path}
                            className="text-[#0e9aac] font-medium hover:text-[#081129] hover:underline underline-offset-4 transition-colors text-sm"
                          >
                            {link.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}

              <section className="bg-[#22c0d4]/10 rounded-xl p-6 border border-[#22c0d4]/30 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center text-[#081129]">
                      <LifeBuoy className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-lg font-bold text-[#081129] font-montserrat">
                      Need help finding something?
                    </h2>
                  </div>
                  <p className="text-sm text-[#081129]/70 mb-6">
                    Search the tests by name, or send us a message.
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  <Link
                    to="/search"
                    className="inline-flex min-h-6 items-center py-1 text-sm font-medium text-brand-turquoise-text hover:text-[#081129] hover:underline underline-offset-4 transition-colors"
                  >
                    Search tests →
                  </Link>
                  <Link
                    to="/contact"
                    className="inline-flex items-center justify-center w-full bg-brand-pink text-white font-semibold text-sm py-2.5 px-4 rounded-lg hover:opacity-90 transition-opacity"
                  >
                    Contact us
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};
export default SitemapPage;
