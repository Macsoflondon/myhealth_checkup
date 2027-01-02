import { Helmet } from "react-helmet-async";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { StandardPageHero } from "@/components/layout/StandardPageHero";

const AboutUsPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="en_GB" />
      </Helmet>

      <Header />

      <StandardPageHero
        title="About us"
        strapline="Decision infrastructure for UK private diagnostics."
      />

      <main className="flex-1 bg-white">
        <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
          {/* Mission Statement */}
          <section className="mb-16">
            <h2 className="font-montserrat font-bold text-3xl md:text-4xl text-[#081129] mb-6">
              Our mission statement
            </h2>
            <div className="h-1 w-24 bg-gradient-to-r from-[#22c0d4] to-[#e70d69] mb-8 rounded-full" />
            <div className="font-['DM_Sans'] text-[#081129]/85 text-lg leading-relaxed space-y-5">
              <p className="text-xl font-medium text-[#081129]">
                Your health is your greatest asset. It deserves clarity, not
                confusion.
              </p>
              <p>
                At YourHealth Checkup, we exist to fix a broken market. The UK
                private diagnostics sector is growing fast, but it remains
                fragmented, opaque, and genuinely difficult for consumers to
                navigate. Dozens of providers, inconsistent terminology, hidden
                costs, and no way to compare what you are actually buying. We
                built YourHealth Checkup to change that.
              </p>
              <p>
                YourHealth Checkup is an independent comparison platform for
                private health testing in the UK. No paid rankings. No in-house
                lab promotions. Some providers pay us a commission when you book
                through our links, and it never changes the order of results.
                Just transparent, biomarker-level comparison across blood tests,
                cancer screening, wellness panels, hormone testing, and
                longevity diagnostics, all from UKAS-accredited laboratories,
                CQC-regulated clinics, and ISO 15189-certified facilities.
              </p>
              <p>
                Our platform lists accredited private diagnostic providers from
                across the UK. You can compare tests not just by price, but by
                the specific biomarkers included, turnaround time, sample
                method, and location options. Everything you need to make an
                informed decision, in one place, for free.
              </p>
              <p className="text-xl font-semibold text-[#081129]">
                We are not a marketplace. We are decision infrastructure.
              </p>
            </div>
          </section>

          {/* Our core mission */}
          <section className="mb-16">
            <h3 className="font-montserrat font-bold text-2xl md:text-3xl text-[#081129] mb-4">
              Our core mission
            </h3>
            <div className="h-0.5 w-16 bg-[#22c0d4] mb-6 rounded-full" />
            <div className="font-['DM_Sans'] text-[#081129]/85 text-base md:text-lg leading-relaxed space-y-4">
              <p>
                Too many people wait until symptoms appear before taking action
                on their health. Long NHS waiting lists, complex referral
                pathways, and a lack of accessible information make that worse.
                The NHS waiting list stood at 7.3 million patients in late 2025.
                Median waits for consultant-led referrals are running at over 13
                weeks. People are being left behind, and they are increasingly
                turning to private diagnostics to take back control.
              </p>
              <p>
                YourHealth Checkup puts that control in your hands. No GP
                referral required. No opaque pricing. No confusion. Just clear,
                clinically credible information that helps you make the right
                decision for your health, on your terms.
              </p>
            </div>
          </section>

          {/* AI Diagnostic Integration Engine */}
          <section className="mb-16">
            <h3 className="font-montserrat font-bold text-2xl md:text-3xl text-[#081129] mb-4">
              Our AI diagnostic integration engine
            </h3>
            <div className="h-0.5 w-16 bg-[#e70d69] mb-6 rounded-full" />
            <div className="font-['DM_Sans'] text-[#081129]/85 text-base md:text-lg leading-relaxed space-y-4">
              <p>
                The next phase of YourHealth Checkup goes beyond comparison. We
                are building something that does not yet exist in the UK private
                diagnostics market.
              </p>
              <p>
                We have not launched this engine, and YourHealth Checkup has no
                connection to NHS systems today. We are designing it to convert
                your private test results into NHS-compatible structured data,
                using HL7 FHIR R4, a standard the NHS uses to exchange health
                data. With your explicit consent, it would send those results to
                your NHS health record. Your private diagnostic history would
                then form part of your NHS file, and no result would go missing
                between appointments.
              </p>
              <p>
                We plan for the AI layer to review your combined results for
                clinical inconsistencies or trends that may need follow-up, and
                to alert your GP. We are building a clinical data bridge between
                private and public healthcare, to improve continuity of care and
                patient safety.
              </p>
              <p>
                This capability would be a UK first. Nothing equivalent exists
                in the private diagnostics market today. We are building it to
                align with the NHS Long Term Plan, the 2024 Elective Reform
                Plan, and the UK Government's Major Conditions Strategy, all of
                which prioritise early detection, prevention, and private-public
                diagnostic integration.
              </p>
            </div>
          </section>

          {/* Why accreditation matters */}
          <section className="mb-16">
            <h3 className="font-montserrat font-bold text-2xl md:text-3xl text-[#081129] mb-4">
              Why accreditation matters
            </h3>
            <div className="h-0.5 w-16 bg-[#22c0d4] mb-6 rounded-full" />
            <div className="font-['DM_Sans'] text-[#081129]/85 text-base md:text-lg leading-relaxed space-y-4">
              <p>
                Every provider featured on YourHealth Checkup is screened
                against the highest standards before inclusion. We only list
                providers operating from UKAS-accredited laboratories,
                CQC-regulated facilities, and ISO 15189-certified environments.
                If a provider does not meet those standards, they are not on our
                platform. It is that straightforward.
              </p>
              <p>
                We believe accreditation is not a nice-to-have. It is the
                minimum standard your health decisions deserve.
              </p>
            </div>
          </section>

          {/* What we are building towards */}
          <section className="mb-16">
            <h3 className="font-montserrat font-bold text-2xl md:text-3xl text-[#081129] mb-4">
              What we are building towards
            </h3>
            <div className="h-0.5 w-16 bg-[#e70d69] mb-6 rounded-full" />
            <div className="font-['DM_Sans'] text-[#081129]/85 text-base md:text-lg leading-relaxed space-y-4">
              <p>
                YourHealth Checkup launched in 2025 and is currently in
                late-stage platform development, with public launch targeted for
                July 2026. We have onboarded six trusted UK provider partners
                including Medichecks, Randox Health, London Medical Laboratory,
                and Goodbody Clinic, with further integrations in progress.
              </p>
              <p>
                YourHealth Checkup currently helps you compare private tests and
                save your preferences. Your account does not store test results,
                biomarker readings or health scores yet. Any future personal
                health-record features would require explicit consent and the
                necessary governance before they become available.
              </p>
              <p>
                We are backed by a team combining clinical expertise, technology
                development, and consumer healthcare experience, and we are
                currently seeking grant funding to complete platform
                development, scale our marketing acquisition, and build the
                regulatory compliance infrastructure our NHS integration roadmap
                requires.
              </p>
              <p>
                The private diagnostics market in the UK is worth over £500
                million and growing at 10 to 15 per cent annually. No
                independent aggregator has owned it yet. We intend to.
              </p>
            </div>
          </section>
        </article>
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

export default AboutUsPage;
