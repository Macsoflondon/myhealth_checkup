import { useState, useEffect, useMemo } from "react";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Search,
  Mail,
  TrendingUp,
  Shield,
  FileCheck,
  AlertCircle,
} from "lucide-react";
import { StandardPageHero } from "@/components/layout/StandardPageHero";
const faqCategories = [
  {
    title: "Getting started",
    icon: <TrendingUp className="h-5 w-5" />,
    faqs: [
      {
        q: "What is YourHealth Checkup?",
        a: "YourHealth Checkup is an independent UK platform for comparing private health tests. You can compare prices, biomarkers and providers side by side, then book directly with the provider you choose.",
        popular: true,
      },
      {
        q: "Do I need a GP referral for these tests?",
        a: "No! All tests on our platform are private and don't require a GP referral. You book directly with the provider you choose.",
        popular: true,
      },
      {
        q: "Are the test providers regulated?",
        a: "UKAS accredits medical laboratories. The Care Quality Commission (CQC) registers health services in England. We keep a record of what both registers show for each provider. A test or a provider page carries a UKAS or CQC badge only where we hold the register reference.",
      },
      {
        q: "How do I choose the right test for me?",
        a: "Use our intelligent test finder tool to answer a few questions about your health concerns. You can also browse by category or search for specific biomarkers you want to check.",
      },
      {
        q: "Can I take multiple tests at once?",
        a: "Yes! Many providers offer comprehensive test panels that check multiple biomarkers in one sample. You can also order multiple individual tests, though combined panels are often more cost-effective.",
      },
      {
        q: "Are your tests suitable for all ages?",
        a: "The tools on this site suggest tests only to people aged 18 or over. Check the provider's page for its own age limit before you book. If you are worried about a child, see your GP.",
      },
      {
        q: "Do I need to register before ordering?",
        a: "No registration is required to browse and compare tests. However, you'll need to register with your chosen provider during the booking process.",
      },
      {
        q: "What's the difference between home kits and clinic visits?",
        a: "Home kits offer convenience and privacy with finger-prick samples. Clinic visits use venous blood draws, which some find easier and may be required for certain comprehensive tests.",
      },
    ],
  },
  {
    title: "Tests & results",
    icon: <FileCheck className="h-5 w-5" />,
    faqs: [
      {
        q: "How accurate are the tests?",
        a: "Accuracy depends on the laboratory and on the sample. UKAS assesses medical laboratories against ISO 15189, the international standard for their quality and competence. A test shows a UKAS badge where we hold the register reference for the laboratory that analyses it.",
        popular: true,
      },
      {
        q: "How long do results take?",
        a: "It depends on the test. Each test page shows the result time its provider states, and says so when the provider states none.",
        popular: true,
      },
      {
        q: "What if my results are abnormal?",
        a: "Take the report to your GP, who can explain the result and arrange any care you need. Some tests include a clinical review, and a test's page says so where the provider states it.",
      },
      {
        q: "Can I share results with my GP?",
        a: "Yes. The results are yours, so you can show them to your GP or to another clinic.",
      },
      {
        q: "Are blood tests painful?",
        a: "Finger-prick tests involve minimal discomfort - just a quick pinch. Venous blood draws may cause slight discomfort but are performed by trained professionals.",
      },
      {
        q: "What's the difference between finger-prick and venous blood tests?",
        a: "Finger-prick tests use capillary blood from your fingertip - convenient for home testing. Venous blood is drawn from a vein and allows for more comprehensive panels. Both are equally accurate for most biomarkers.",
      },
      {
        q: "Can I use test results for insurance purposes?",
        a: "Some insurance providers accept private test results, but requirements vary. Check with your insurer before testing. Note that some insurers may ask about private test results in future applications.",
      },
      {
        q: "Will my test results be reviewed by a doctor?",
        a: "That depends on the test. Some providers include a clinical review and some offer one for a fee. A test's page says so where the provider states it. Take any result that worries you to your GP.",
      },
      {
        q: "Which accreditations do the laboratories hold?",
        a: "It differs by provider. Where the UKAS register confirms a provider's laboratory, the provider's page names the laboratory, its UKAS reference and the date we checked it. UKAS accredits a laboratory for the tests on its published schedule.",
      },
      {
        q: "How do private tests compare to NHS tests?",
        a: "Your GP orders an NHS test when there is a clinical reason, and it is free. You choose a private test and pay for it. Result times, sample methods and laboratories differ by provider, and each test page shows what the provider states. A private result does not replace your GP's advice.",
      },
    ],
  },
  {
    title: "Understanding your results",
    icon: <FileCheck className="h-5 w-5" />,
    faqs: [
      {
        q: "What do my biomarker values mean?",
        a: "Your report shows your value beside the laboratory's reference range. A value outside the range is not a diagnosis. Ask your GP what it means for you.",
      },
      {
        q: "What is a reference range and why does it vary by lab?",
        a: "Reference ranges represent typical values for healthy individuals. They can vary between labs because the equipment and methods differ, so use the range on your own report.",
      },
      {
        q: "Why are some results flagged as 'abnormal'?",
        a: "Results outside the reference range are flagged for attention. However, 'abnormal' doesn't always mean concerning - it simply indicates further review may be needed. Context is important.",
      },
      {
        q: "Can I download my results as a PDF?",
        a: "That depends on the provider. Its website says how it sends your results.",
      },
      {
        q: "How do I track results over time?",
        a: "Keep each report. Use the same provider where you can, because reference ranges differ between laboratories.",
      },
      {
        q: "What if I don't understand my results?",
        a: "Ask your GP. Some tests include a clinical review, and a test's page says so where the provider states it.",
      },
    ],
  },
  {
    title: "Sample collection & testing process",
    icon: <FileCheck className="h-5 w-5" />,
    faqs: [
      {
        q: "What collection methods are available?",
        a: "A home kit, a clinic visit or a nurse visit at home. Each test page lists the ways its provider offers, with the price of each one it states.",
        popular: true,
      },
      {
        q: "How do home test kits work?",
        a: "The provider posts the kit to you. You take the sample at home, often from a finger-prick, and send it back as the instructions say.",
      },
      {
        q: "Are home tests as accurate as clinic tests?",
        a: "A home kit goes to a laboratory for analysis, as a clinic sample does. The result depends on the sample, so follow the kit's instructions. Each test page shows the sample the test needs and how you give it.",
      },
      {
        q: "What if I can't collect the sample myself?",
        a: "Look for a test with a clinic visit or a nurse visit at home. Each test page lists the ways its provider offers.",
      },
      {
        q: "Do I need to fast before my test?",
        a: "Fasting requirements vary by test type. Lipid profiles and glucose tests typically require 8-12 hours fasting. Specific instructions are provided with your test kit.",
      },
      {
        q: "What time of day should I take my blood sample?",
        a: "Morning samples (before 10am) are recommended for most tests, especially hormone panels, as biomarker levels can vary throughout the day.",
      },
      {
        q: "How do I ensure I collect enough blood for the sample?",
        a: "Warm your hands, drink water and follow the instructions in the kit.",
      },
      {
        q: "What happens if my sample is rejected?",
        a: "Contact your provider. Its terms say whether it sends another kit and whether you pay for it.",
      },
      {
        q: "How should I store my sample before posting?",
        a: "Follow the instructions in the kit. They say how to store the sample and when to post it.",
      },
      {
        q: "Can I take the test during menstruation?",
        a: "For most tests, yes. However, sex hormone tests should be taken on specific cycle days (typically day 3 for fertility tests). Instructions will specify timing requirements.",
      },
      {
        q: "What medications might affect my results?",
        a: "Biotin supplements, blood thinners, and hormones can affect some results. Don't stop prescribed medications - note them on your test form and discuss with your GP.",
      },
      {
        q: "How do I activate my test kit?",
        a: "Follow the instructions in the kit. Some providers ask you to register it online before you post the sample.",
      },
      {
        q: "What if I'm needle-phobic?",
        a: "Modern finger-prick lancets are quick and minimally painful. If you're still concerned, book a clinic appointment where trained professionals can help.",
      },
      {
        q: "Can someone help me collect my sample?",
        a: "Yes, a family member or friend can assist with finger-prick collection. For venous draws, book a mobile phlebotomy service or clinic appointment.",
      },
      {
        q: "What if I can't get enough blood from my finger?",
        a: "Run your hands under warm water, massage your finger towards the tip and keep your hand below your heart. If you still cannot fill the tube, contact your provider.",
      },
      {
        q: "What happens after I post my sample?",
        a: "The laboratory analyses it and your provider sends you the results. The test's page shows the result time the provider states.",
      },
    ],
  },
  {
    title: "Booking & payment",
    icon: <Shield className="h-5 w-5" />,
    faqs: [
      {
        q: "How does the booking process work?",
        a: "Compare tests on our platform, choose your preferred provider, then click 'Book Now' to be directed to their secure booking system.",
      },
      {
        q: "Are prices fixed?",
        a: "No. Each provider sets its own price and can change it at any time. We read every provider's listed prices four times a day. The price you pay is the one your chosen provider shows when you book.",
      },
      {
        q: "What payment methods are accepted?",
        a: "Each provider chooses the payment methods it takes. You see them when you book on its website.",
      },
      {
        q: "Can I cancel or reschedule?",
        a: "Cancellation and rescheduling policies vary by provider. Check their specific terms during booking.",
      },
      {
        q: "What's your refund policy?",
        a: "You buy from the provider, so its refund policy applies. Read it before you book.",
      },
      {
        q: "Can I gift a test to someone?",
        a: "Ask the provider. Each one has its own rules for a test you buy for someone else.",
      },
      {
        q: "Do you offer subscriptions or regular testing?",
        a: "We sell no tests and no subscriptions. Ask the provider whether it offers repeat tests.",
      },
      {
        q: "Are there any additional fees?",
        a: "A provider can charge for taking the sample as well as for the test. Each test page shows both, for each way to give the sample, and says so when a fee is not stated. Check the total on the provider's website before you pay.",
      },
    ],
  },
  {
    title: "Delivery & logistics",
    icon: <Mail className="h-5 w-5" />,
    faqs: [
      {
        q: "How long does delivery take?",
        a: "Each provider sets its own delivery times and charges. Check its website before you order.",
      },
      {
        q: "Can I track my test kit delivery?",
        a: "That depends on the provider. Its delivery information says how it sends kits.",
      },
      {
        q: "What if I'm not home for delivery?",
        a: "Ask the provider how it sends its kits before you order, so you can choose an address that suits you.",
      },
      {
        q: "How quickly must I return my sample?",
        a: "Follow the instructions in the kit. They say when to post the sample and how.",
      },
      {
        q: "Is return postage included?",
        a: "Check the provider's page for the test. It says what comes with the kit.",
      },
      {
        q: "Can I collect my kit from a pharmacy?",
        a: "Ask the provider. Each test page lists the ways to give a sample that its provider offers.",
      },
    ],
  },
  {
    title: "Privacy & data security",
    icon: <Shield className="h-5 w-5" />,
    faqs: [
      {
        q: "How is my personal health data protected?",
        a: "YourHealth Checkup does not receive your test results. The provider you buy from holds them, and its privacy policy says how it protects them. Read that policy before you order. Our privacy policy lists what this website collects and how we protect it.",
        popular: true,
      },
      {
        q: "Who has access to my test results?",
        a: "Your provider controls access to your results and explains who can view them. YourHealth Checkup does not receive or store your test results.",
      },
      {
        q: "Does YourHealth Checkup store my results?",
        a: "No. Your account does not store test results, biomarker readings or health scores yet. Your provider supplies your results through its own service and explains its storage and security arrangements.",
      },
      {
        q: "Can I request my data be deleted?",
        a: "Yes. UK GDPR gives you the right to erasure. Ask your provider to delete what it holds, such as your order and results. To delete what this website holds about you, email support@myhealthcheckup.co.uk.",
      },
      {
        q: "Do you share data with third parties?",
        a: "We do not sell your personal data. We share it with the companies that run this website for us, such as our hosting and analytics services. Some of our tools send what you type to an AI service run by Anthropic or Google, and our privacy policy lists what each tool sends. You buy a test from the provider on its own website, so the provider receives your order.",
      },
      {
        q: "Is my data encrypted?",
        a: "Your connection to this website is encrypted. We encrypt the phone number, address and date of birth saved in an account before we store them. Your provider holds your results, and its privacy policy says how it secures them.",
      },
    ],
  },
  {
    title: "Medical & clinical questions",
    icon: <FileCheck className="h-5 w-5" />,
    faqs: [
      {
        q: "Can I take a test if I'm pregnant or breastfeeding?",
        a: "Most tests are safe during pregnancy and breastfeeding, but reference ranges may differ. Inform your provider of your status for accurate interpretation.",
      },
      {
        q: "Should I continue taking my medications before testing?",
        a: "Yes, continue all prescribed medications unless instructed otherwise by your doctor. Note medications on your test form as they may affect some results.",
      },
      {
        q: "Can I exercise before my test?",
        a: "Avoid strenuous exercise 24 hours before testing as it can affect some biomarkers. Light activity is fine, but rest is recommended before sample collection.",
      },
      {
        q: "What if I have a medical condition?",
        a: "Private tests are suitable for people with existing conditions. Results can help monitor your condition, but always share them with your treating physician.",
      },
      {
        q: "Can I use results to monitor chronic conditions?",
        a: "Yes, regular private testing is excellent for monitoring conditions like diabetes, thyroid disorders, or vitamin deficiencies between NHS appointments.",
      },
      {
        q: "When should I retest?",
        a: "Retesting frequency depends on your condition and biomarkers. Generally, 3-6 months for monitoring; 3-12 months for routine health checks. Your results report will include guidance.",
      },
    ],
  },
  {
    title: "Comparisons & choosing providers",
    icon: <TrendingUp className="h-5 w-5" />,
    faqs: [
      {
        q: "How do you select providers?",
        a: "We list UK providers that sell tests to the public and publish their prices. For each one we record what the UKAS and CQC public registers show, and its page shows what we hold a reference for.",
        popular: true,
      },
      {
        q: "Does UKAS accredit every provider's laboratory?",
        a: "UKAS accredits laboratories, not the companies that sell tests. A provider's page shows a UKAS entry where the register confirms the laboratory that analyses its samples. Where we hold no register reference, the page shows no UKAS entry.",
      },
      {
        q: "What's the difference between providers?",
        a: "Providers differ in price, result times, ways to give a sample and what they include. Each test page shows what its provider states.",
      },
      {
        q: "Why do prices vary between providers?",
        a: "Pricing reflects different business models, included services, and operational costs. Some focus on volume efficiency, others on premium services like doctor support.",
      },
      {
        q: "Can I switch providers between tests?",
        a: "Yes, you're free to choose different providers for different tests. However, using the same provider makes it easier to track trends over time.",
      },
      {
        q: "How often are prices updated?",
        a: "Every six hours. We read each provider's listed prices four times a day. A price can change between two checks, so confirm it on the provider's site before you book.",
      },
    ],
  },
];

const FAQsPage = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Debounce search input for performance
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Memoize filtered categories for performance
  const filteredCategories = useMemo(
    () =>
      faqCategories
        .map((category) => ({
          ...category,
          faqs: category.faqs.filter(
            (faq) =>
              debouncedSearch === "" ||
              faq.q.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
              faq.a.toLowerCase().includes(debouncedSearch.toLowerCase()),
          ),
        }))
        .filter((category) => category.faqs.length > 0),
    [debouncedSearch],
  );

  // Generate structured data for SEO
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqCategories.flatMap((cat) =>
      cat.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.a,
        },
      })),
    ),
  };
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <meta
          name="keywords"
          content="health test FAQs, private blood test questions, UK health testing"
        />
        <meta property="og:type" content="website" />
        <script type="application/ld+json">
          {JSON.stringify(structuredData)}
        </script>
      </Helmet>

      <Header />

      <main className="flex-grow bg-background">
        <StandardPageHero
          title="Frequently asked questions"
          strapline="Straight answers on private testing, accreditation, pricing and what happens to your data."
        >
          {/* Search Bar */}
          <div className="max-w-xl sm:max-w-2xl mx-auto mt-6">
            <div className="relative text-left">
              <Search
                className="absolute left-3 sm:left-4 top-1/2 transform -translate-y-1/2 text-brand-navy h-4 w-4 sm:h-5 sm:w-5"
                aria-hidden="true"
              />
              <Input
                type="search"
                placeholder="Search FAQs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search frequently asked questions"
                aria-describedby="search-description"
                className="pl-10 sm:pl-12 py-5 sm:py-6 text-base sm:text-lg bg-white text-brand-navy border-none shadow-lg focus-visible:ring-2 focus-visible:ring-white/50 rounded"
              />

              {searchQuery && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 transform -translate-y-1/2 text-brand-navy hover:text-brand-navy h-8 w-8 p-0"
                  aria-label="Clear search"
                >
                  ×
                </Button>
              )}
            </div>
          </div>
        </StandardPageHero>

        {/* FAQ Categories */}
        <div className="container mx-auto px-4 py-8 sm:py-12 bg-white">
          {filteredCategories.length > 0 ? (
            <Accordion
              type="single"
              collapsible
              className="space-y-4 sm:space-y-6"
            >
              {filteredCategories.map((category, catIdx) => (
                <div
                  key={catIdx}
                  className="bg-white rounded-lg sm:rounded-xl shadow-lg overflow-hidden"
                >
                  <div className="from-primary/10 to-secondary/10 px-4 sm:px-6 py-3 sm:py-4 border-b border-brand-navy bg-[t#ransparent] bg-[#081129]">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className="bg-primary/20 p-1.5 sm:p-2 rounded-lg text-primary flex-shrink-0">
                        {category.icon}
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold flex-1 min-w-0 text-white">
                        {category.title}
                      </h3>
                      <Badge className="bg-primary/10 text-primary border-primary/20 text-xs sm:text-sm flex-shrink-0 rounded">
                        {category.faqs.length}
                      </Badge>
                    </div>
                  </div>
                  <div className="p-4 sm:p-6">
                    <Accordion type="single" collapsible>
                      {category.faqs.map((faq, faqIdx) => (
                        <AccordionItem
                          key={faqIdx}
                          value={`faq-${catIdx}-${faqIdx}`}
                          className="border-b last:border-0"
                        >
                          <AccordionTrigger className="text-left hover:text-primary transition-colors py-3 sm:py-4 text-brand-navy font-medium text-sm sm:text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded min-h-[44px]">
                            {faq.q}
                          </AccordionTrigger>
                          <AccordionContent className="text-brand-navy pb-3 sm:pb-4 leading-relaxed text-sm sm:text-base">
                            {faq.a}
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>
                  </div>
                </div>
              ))}
            </Accordion>
          ) : (
            <div className="text-center py-12 sm:py-16 bg-white rounded-xl shadow-lg px-4">
              <div className="flex justify-center mb-4">
                <AlertCircle className="h-16 w-16 sm:h-20 sm:w-20 text-gray-300" />
              </div>
              <h3 className="text-xl font-bold mb-2 sm:text-2xl text-[#22c0d4]">
                No results found
              </h3>
              <p className="text-brand-navy mb-6 text-sm sm:text-base max-w-md mx-auto">
                We couldn't find any FAQs matching "{debouncedSearch}". Try
                different keywords or browse all categories.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button
                  onClick={() => setSearchQuery("")}
                  className="bg-primary hover:bg-primary/90 min-h-[44px]"
                >
                  Clear Search
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
      <section className="bg-white py-12 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto">
          <QuizCTABanner />
        </div>
      </section>
      <Footer />
    </div>
  );
};
export default FAQsPage;
