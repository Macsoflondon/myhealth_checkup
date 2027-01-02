import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import {
  CompanyDetails,
  POLICY_LINK,
  PolicyDates,
  PolicyList,
  PolicySection,
  SupportEmail,
} from "@/components/compliance/policy-parts";
import { Link } from "@/lib/router-compat";
import { REPLY_TIME } from "../../supabase/functions/_shared/reply-time";

const TermsConditionsPage = () => (
  <div className="flex min-h-screen flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Terms and conditions"
        subtitle="What you can expect from this website, and what we ask of you."
      />
      <div className="mx-auto max-w-4xl space-y-8 p-6">
        <PolicyDates id="terms" />
        <CompanyDetails />

        <PolicySection title="1. About these terms">
          <p>
            These terms apply when you use myhealthcheckup.co.uk. YOURHEALTH
            CHECKUP LTD runs the website. &quot;We&quot; means that company. The
            website is free to use. If you do not accept these terms, please do
            not use it.
          </p>
        </PolicySection>

        <PolicySection title="2. What we do">
          <p>
            We compare private health tests sold in the UK. On this website you
            can:
          </p>
          <PolicyList
            items={[
              "compare tests, prices and what each test measures",
              "see review scores that providers state on their own websites",
              "read general information about health tests",
              "use AI tools that suggest listed tests",
              "follow a link to a provider’s website.",
            ]}
          />
          <p>
            We do not sell tests, and we take no bookings or payments. We do not
            collect samples or give you results.
          </p>
        </PolicySection>

        <PolicySection title="3. Not medical advice">
          <p>
            The website gives general information. It is not medical advice,
            diagnosis or treatment. Speak to your GP or another qualified
            clinician about symptoms, results or a medical decision. In an
            emergency, call 999. For urgent help, contact NHS 111.
          </p>
        </PolicySection>

        <PolicySection title="4. Buying a test">
          <p>
            A link takes you to the provider’s own website. If you buy a test,
            you buy it from the provider, under the provider’s terms. We are not
            part of that contract and we do not act for the provider or for you.
          </p>
          <p>
            We read prices from provider websites about every 6 hours. They can
            change between checks. The provider confirms the final price before
            you pay.
          </p>
          <p>
            The provider’s terms set out how you can cancel and when you get a
            refund. You also have rights under consumer law against the seller.
            Please read the provider’s terms before you buy.
          </p>
        </PolicySection>

        <PolicySection title="5. What we ask of you">
          <PolicyList
            items={[
              "Use the website lawfully.",
              "Do not try to break, overload or get around its security.",
              "If you have an account, keep your password to yourself and give accurate details.",
              "Do not copy large parts of the website for resale without our written permission. You may quote our comparison data if you credit us and show the date of the last check.",
            ]}
          />
        </PolicySection>

        <PolicySection title="6. Who owns the content">
          <p>
            We own the parts of the website that we wrote or made. Providers and
            others own their names, logos, pictures and test descriptions.
          </p>
        </PolicySection>

        <PolicySection title="7. Your personal data">
          <p>
            Our{" "}
            <Link to="/privacy-policy" className={POLICY_LINK}>
              privacy policy
            </Link>{" "}
            explains how we use personal data, and our{" "}
            <Link to="/cookies" className={POLICY_LINK}>
              cookie policy
            </Link>{" "}
            lists what the website stores in your browser. They are not part of
            these terms, and using the website is not consent to either. Where
            we need your consent, we ask for it separately.
          </p>
        </PolicySection>

        <PolicySection title="8. Our responsibility to you" id="liability">
          <p>
            <strong>
              Nothing in these terms limits or excludes our liability where the
              law does not allow it.
            </strong>{" "}
            That includes liability for death or personal injury caused by our
            negligence, and for fraud. Nothing in these terms takes away your
            rights as a consumer under UK law.
          </p>
          <p>
            We take reasonable care to show accurate information. Much of it
            comes from providers and can be out of date or wrong, so please
            check the details that matter to you with the provider.
          </p>
          <p>
            If we do not take reasonable care, or we break these terms, we are
            responsible for loss that you suffer as a foreseeable result. Loss
            is foreseeable if it was obvious that it would happen, or if we both
            knew that it might. We are not responsible for:
          </p>
          <PolicyList
            items={[
              "loss that was not foreseeable",
              "the tests, services or websites of a provider, which the provider is responsible for",
              "loss to a business, because the website is for personal use.",
            ]}
          />
        </PolicySection>

        <PolicySection title="9. Changes to the website and these terms">
          <p>
            We may change these terms, for example when the law or the website
            changes. The dates at the top show the latest version. If a change
            matters to your rights, we will put a notice on the website before
            it applies, and email you if you have an account. You can stop using
            the website, or close your account, if you do not agree.
          </p>
        </PolicySection>

        <PolicySection title="10. The law that applies" id="governing-law">
          <p>
            The law of England and Wales governs these terms, and its courts can
            hear a dispute. If you live in Scotland, you can bring a claim in
            the Scottish courts. If you live in Northern Ireland, you can bring
            a claim in the courts of Northern Ireland. You keep any protection
            that the law of the place where you live gives you as a consumer.
          </p>
        </PolicySection>

        <PolicySection title="11. Contact and complaints">
          <p>
            Email <SupportEmail /> or use our{" "}
            <Link to="/complaints" className={POLICY_LINK}>
              complaints form
            </Link>
            . We reply {REPLY_TIME}.
          </p>
        </PolicySection>
      </div>
    </main>
    <Footer />
  </div>
);

export default TermsConditionsPage;
