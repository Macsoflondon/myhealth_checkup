import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageBanner from "@/components/sections/PageBanner";
import {
  POLICY_LINK,
  PolicyList,
  PolicySection,
  SupportEmail,
} from "@/components/compliance/policy-parts";
import SupportSLA from "@/components/compliance/SupportSLA";
import { Link } from "@/lib/router-compat";
import { REPLY_TIME } from "../../supabase/functions/_shared/reply-time";

/**
 * The last test this page describes. Change the date, the tool, the pages and
 * the known problems together, after running the check again.
 *
 * Run twice on 02/01/2027 with the same tool, pages and widths: on a preview
 * of main, and on a local build of main merged with the fix pass of
 * 31/12/2026. The second run added the provider's name on the kit boxes and
 * the menu button of the phone bar (aria-controls with no aria-expanded, in
 * BrowseByCategoryBar.tsx).
 */
const LAST_TEST = {
  date: "02/01/2027",
  tool: "axe-core 4.10.3",
  pages: [
    "the homepage",
    "the thyroid category page",
    "the Medichecks provider page",
    "one Medichecks test page",
    "How we rank",
    "the contact page",
  ],
} as const;

const AccessibilityPage = () => (
  <div className="flex min-h-screen flex-col">
    <Header />
    <main className="flex-grow bg-white">
      <PageBanner
        title="Accessibility statement"
        subtitle="What we tested, what does not work well enough yet, and how to tell us."
      />
      <div className="mx-auto max-w-4xl space-y-8 p-6">
        <PolicySection title="How accessible this website is">
          <p>
            We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2
            at level AA. This website does not fully meet WCAG 2.2 AA. The known
            problems are listed below, and there can be others that we have not
            found.
          </p>
        </PolicySection>

        <PolicySection title="What we tested">
          <p>
            On {LAST_TEST.date} we ran an automated check with {LAST_TEST.tool},
            against the WCAG A and AA rules it covers, up to version 2.2. We ran
            it at desktop and phone width on a preview of the website, on these
            pages:
          </p>
          <PolicyList items={LAST_TEST.pages} />
          <p>
            An automated check finds only some problems. We have no record of a
            test with a screen reader, by people with disabilities or by an
            independent auditor.
          </p>
        </PolicySection>

        <PolicySection title="What does not meet WCAG 2.2 AA">
          <PolicyList
            items={[
              "The word “health” in the slogan at the top of each page is turquoise on white, and its contrast is too low. The same words in the page footer have enough contrast.",
              "The test names and the provider’s name drawn on some kit boxes in the Featured Partner section on the homepage are small and have too little contrast. Both also appear as normal text beside them.",
              "On a phone, the menu button in the bar that appears when you scroll down does not tell a screen reader whether the menu is open or closed.",
            ]}
          />
          <p>
            The tool could not judge the contrast of some text that sits over a
            picture or a gradient. We have not checked that text by hand.
          </p>
        </PolicySection>

        <PolicySection title="Tell us about a problem">
          <p>
            Email <SupportEmail /> or use our{" "}
            <Link to="/complaints" className={POLICY_LINK}>
              complaints form
            </Link>{" "}
            and choose &quot;Accessibility issue&quot;. Tell us the page and
            what went wrong. You can also ask for the information in another
            form. We reply {REPLY_TIME}.
          </p>
          <p>
            If you are not happy with our answer, the{" "}
            <a
              href="https://www.equalityadvisoryservice.com/"
              target="_blank"
              rel="noopener noreferrer"
              className={POLICY_LINK}
            >
              Equality Advisory and Support Service
            </a>{" "}
            can advise you in England, Scotland and Wales. In Northern Ireland,
            contact the Equality Commission for Northern Ireland.
          </p>
        </PolicySection>

        <SupportSLA />
      </div>
    </main>
    <Footer />
  </div>
);

export default AccessibilityPage;
