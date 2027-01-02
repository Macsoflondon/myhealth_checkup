import type { ReactNode } from "react";
import { Link } from "@/lib/router-compat";
import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import { RETENTION } from "../../../supabase/functions/_shared/retention-periods";
import {
  DATA_COMPLAINT_LIMIT,
  DATA_REQUEST_LIMIT,
  REPLY_TIME,
} from "../../../supabase/functions/_shared/reply-time";
import { Button } from "@/components/ui/button";
import {
  CompanyDetails,
  POLICY_LINK,
  PolicyDates,
  PolicyList,
  PolicySection,
  SupportEmail,
} from "./policy-parts";

/** Said for data that no clean-up job deletes. */
const NO_PERIOD =
  "We have not set a fixed period yet. We delete it when you ask us to, unless the law requires us to keep it.";
/** The same, for records that carry nothing to find a person by. */
const NO_PERIOD_ANONYMOUS = "we have not set a fixed period yet.";
/** The same as NO_PERIOD, to end a sentence that gives a period first. */
const NO_PERIOD_LOWER =
  "we have not set a fixed period yet. We delete it when you ask us to, unless the law requires us to keep it.";

interface Use {
  readonly purpose: string;
  readonly data: ReactNode;
  readonly basis: string;
  readonly kept: string;
}

/** One row for each purpose, with one lawful basis. */
const USES: readonly Use[] = [
  {
    purpose: "Showing you the website and keeping it secure",
    data: "Your IP address and browser details, which every browser sends. To limit misuse, we count requests against a scrambled code made from your IP address, and email sign-ups against a code made from the email address. If your browser blocks a script, it sends us a report: we store the page's address, what was blocked and a scrambled code made from your IP address.",
    basis:
      "Legitimate interests: running a website that works and is protected from attack.",
    kept: `The scrambled codes: within ${RETENTION.requestCode}. Blocked script reports: ${RETENTION.securityReports}. Technical records of calls to our services, which hold no address: ${RETENTION.functionCalls}. Clean-up runs once a day, so a record can stay up to a day longer.`,
  },
  {
    purpose: "Checking access to accounts and admin tools",
    data: "The account, what was done, the time, the IP address and the browser.",
    basis: "Legitimate interests: finding and stopping misuse of accounts.",
    kept: `Calls to protected services: ${RETENTION.protectedCalls}. Changes to access rights: ${RETENTION.roleChanges}. Audit records: ${RETENTION.auditRecords}.`,
  },
  {
    purpose: "Counting visits",
    data: "The pages visited, where visitors came from, country, browser, operating system and device type, time on page, page speed and errors. This counting uses no cookies, stores nothing on your device and does not identify you. It does not keep your IP address.",
    basis: "Legitimate interests: knowing which pages are used and work.",
    kept: "Detailed data: 90 days. Daily summaries: one year.",
  },
  {
    purpose: "Measuring clicks, page speed and use of the test finder",
    data: "What you click, which our hosting company's visit counter records. How fast each page loads, with the page's address and the type of device and connection. When you start and finish the test finder, the last question you reached and the tests whose booking link you open from a test card. A random code that lasts until you close the tab links the page speed figures, and another links the test finder steps.",
    basis: "Consent, which you give in the cookie banner.",
    kept: `Clicks: 90 days. Page speed: ${RETENTION.pageSpeed}. Test finder steps and the links opened: ${NO_PERIOD_ANONYMOUS}`,
  },
  {
    purpose: "Recording clicks on links to providers",
    data: (
      <>
        A random reference, the time, the provider, the test, the page you
        clicked from and where the link was. We do not record your IP address,
        name, email or account with it, and nothing is stored on your device.{" "}
        {COMMISSION.privacy.reference} To tell people from automated programs,
        we read the name your browser gives and check that the click came from
        our pages. We store a label such as &quot;bot&quot; on a click that
        looks automated, and we do not store the browser&apos;s name. We also
        count clicks against a scrambled code made from your IP address.
      </>
    ),
    basis: "Legitimate interests: knowing which links are used.",
    kept: `${RETENTION.bookingClicks}. The scrambled code: within ${RETENTION.clickCode}.`,
  },
  {
    purpose: "Answering messages from the contact page or by email",
    data: "Your name, email address, phone number if you give it, and your message. The form sends them to our support inbox. We keep no copy in our database.",
    basis: "Legitimate interests: answering the people who write to us.",
    kept: NO_PERIOD,
  },
  {
    purpose: "Handling feedback and complaints sent with the complaints form",
    data: "Your name, email address, the type of complaint, the provider and order reference if you give them, your message and the time you gave consent. We store them in our database and email them to our support inbox.",
    basis: "Consent, which you give with the box on the form.",
    kept: `We delete the stored copy after ${RETENTION.feedbackForm}, and sooner if you ask. For the email in our support inbox: ${NO_PERIOD_LOWER}`,
  },
  {
    purpose: "Sending email updates",
    data: "Your email address, any first name or interests you gave when you signed up, and where and when you signed up. We send you a link to confirm the address. When you confirm, we record the time, your IP address and the name your browser gives, which show that you agreed.",
    basis: "Consent, which you give when you subscribe and confirm.",
    kept: `The link to confirm works for ${RETENTION.confirmationLink}. If you do not confirm, we delete your address ${RETENTION.unconfirmedSignUp} after the link runs out. Once you confirm: ${NO_PERIOD_LOWER}`,
  },
  {
    purpose: "Running your account, if you already have one",
    data: "Your email address, your password in scrambled form, and the details you add, such as your name, phone number, address, date of birth and gender. Also the tests, providers and comparisons you save, and any price alerts you set. New accounts are closed at present.",
    basis: "Contract: we need this to provide the account you asked for.",
    kept: NO_PERIOD,
  },
  {
    purpose: "Answering you with our AI tools",
    data: (
      <>
        What you type or choose in the tool, which can include health details.
        See{" "}
        <a href="#ai-tools" className={POLICY_LINK}>
          AI tools
        </a>
        .
      </>
    ),
    basis:
      "Explicit consent, which you give with the box in the tool. Without it, nothing is sent.",
    kept: `Your words and the answer are not saved on our servers. We delete the technical record of each request, which holds no words, within ${RETENTION.aiRecord}.`,
  },
];

const RECIPIENTS: readonly { name: string; gets: string }[] = [
  {
    name: "Lovable",
    gets: "Hosts the website, counts visits and passes your words from our AI tools to the AI service. It receives your IP address, browser details and the pages you load. Cloudflare carries the traffic for it.",
  },
  {
    name: "Supabase",
    gets: "Runs our database, sign-in and server functions. It holds account details, email sign-ups, complaints, click records and security records. Our database is in London.",
  },
  {
    name: "Resend",
    gets: "Delivers our emails. It receives your name, email address and message when you use a form, and your email address when we write to you.",
  },
  {
    name: "Cookiebot (Usercentrics)",
    gets: "Provides the cookie banner. It receives your IP address and browser details when the banner loads, and your answer.",
  },
  {
    name: "Anthropic (Claude)",
    gets: "Receives what you send with the test finder, the hidden gap detector and the site assistant, after you tick the box.",
  },
  {
    name: "Google (Gemini)",
    gets: "For signed-in accounts only. Receives the names and units of the biomarkers you enter in the blood test analysis, after you tick the box, and the text of a page you ask us to translate. We do not send the values.",
  },
];

const PrivacyPolicy = () => (
  <div className="mx-auto max-w-4xl space-y-8 p-6">
    <PolicyDates id="privacy" />

    <CompanyDetails>
      <dt className="font-semibold">ICO registration</dt>
      <dd>ZC202547 (Information Commission&apos;s Office)</dd>
    </CompanyDetails>

    <PolicySection title="1. About this policy">
      <p>
        We decide how and why your personal data is used on
        myhealthcheckup.co.uk, so we are its controller. This page tells you
        what we do with it. It is for information: using the website does not
        mean that you agree to anything here. Where we need your consent, we ask
        for it separately.
      </p>
      <p>
        The UK General Data Protection Regulation (UK GDPR), the Data Protection
        Act 2018 and the Privacy and Electronic Communications Regulations
        (PECR) govern how we use personal data.
      </p>
      <p>
        You do not have to give us any personal data to compare tests. You need
        to give an email address if you want a reply or email updates.
      </p>
    </PolicySection>

    <PolicySection title="2. What we use, why and for how long">
      <p>
        The law asks us to have one reason, called a lawful basis, for each use
        of personal data.
      </p>
      <div className="space-y-4">
        {USES.map(({ purpose, data, basis, kept }) => (
          <section
            key={purpose}
            className="rounded-lg border border-brand-navy/15 p-4"
          >
            <h3 className="mb-2 font-semibold">{purpose}</h3>
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[7.5rem_1fr]">
              <dt className="font-medium">What</dt>
              <dd>{data}</dd>
              <dt className="font-medium">Lawful basis</dt>
              <dd>{basis}</dd>
              <dt className="font-medium">How long</dt>
              <dd>{kept}</dd>
            </dl>
          </section>
        ))}
      </div>
      <p>
        We get this data from you and from your browser.{" "}
        {COMMISSION.privacy.received}
      </p>
      <p>
        Your account does not store test results, biomarker readings or health
        scores.
      </p>
    </PolicySection>

    <PolicySection title="3. Health details">
      <p>
        The law gives extra protection to data about your health. Our AI tools
        can receive it, because you may type it or choose it in an answer. We
        send it only with your explicit consent: each tool has a box that starts
        empty, and nothing leaves your browser until you tick it.
      </p>
      <p>
        You can change your mind at any time before you send. We do not save
        what you sent, so there is nothing for us to delete afterwards. To stop,
        untick the box or leave the page. To clear your chat with the site
        assistant, choose &quot;New conversation&quot;.
      </p>
      <p>
        Please do not put health details in a message to us unless we need them
        to answer you.
      </p>
    </PolicySection>

    <PolicySection title="4. AI tools" id="ai-tools">
      <p>
        Some of our tools send what you type to an AI service run by another
        company. This is what each tool sends, and who receives it. Each tool
        below asks you to agree before it sends anything, except page
        translation.
      </p>
      <h3 className="font-medium">Sent to Anthropic (Claude)</h3>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Test finder:</strong> your quiz answers, the words you type,
          and your age, sex and sample preference if you give them.
        </li>
        <li>
          <strong>Hidden gap detector:</strong> your age, gender, activity
          level, the time since your last health check, and any conditions or
          concerns you type.
        </li>
        <li id="site-assistant">
          <strong>Site assistant:</strong> your question and the earlier
          messages in the same chat.
        </li>
      </ul>
      <h3 className="font-medium">Sent to Google (Gemini)</h3>
      <PolicyList
        items={[
          <>
            <strong>Blood test analysis</strong>, for signed-in accounts: the
            names and units of the biomarkers you enter, and your age and gender
            if you give them. We do not send the values.
          </>,
          <>
            <strong>Page translation</strong>, for signed-in accounts: the text
            of the page you are reading. We leave out what you type into forms,
            your account pages, your chat and the answers the AI wrote for you.
          </>,
        ]}
      />
      <h3 className="font-medium">How we handle your words</h3>
      <PolicyList
        items={[
          "Lovable, which hosts this website, passes your words to Anthropic or Google.",
          "Before we send your words to Anthropic, we take out email addresses, phone numbers, postcodes, dates and similar details. We can miss some, names above all. Please do not type your name, contact details or anything else that identifies you.",
          "Lovable tells us that Anthropic stores the requests it receives. We do not control how long Anthropic keeps them.",
          `We do not save your words or the answer on our servers. We keep a technical record of each request: the tool, the time, how long the answer took and whether it worked. We delete that record within ${RETENTION.aiRecord}. If you are signed in, the record also holds your account's id.`,
          "Your browser keeps your chat with the site assistant until you choose “New conversation”.",
          "The AI makes no decision about you, and its answers are not medical advice.",
        ]}
      />
    </PolicySection>

    <PolicySection title="5. Who receives your data">
      <p>These companies process personal data for us:</p>
      <dl className="space-y-3">
        {RECIPIENTS.map(({ name, gets }) => (
          <div key={name}>
            <dt className="font-semibold">{name}</dt>
            <dd>{gets}</dd>
          </div>
        ))}
      </dl>
      <p>
        Some product pictures load from a provider&apos;s own website or its
        image host. That company then sees your IP address and browser details.
      </p>
      <p>
        When you follow a link to a provider, you leave our website. We do not
        send the provider your name or contact details. What you give it there
        is covered by its own privacy policy.
      </p>
      <p>
        We also give data to a regulator, a court or the police when the law
        requires it. We do not sell your personal data.
      </p>
    </PolicySection>

    <PolicySection title="6. Data outside the UK">
      <p>
        Our database is in London. Some of the companies above, including
        Lovable, Anthropic and Google, can process data outside the UK. To ask
        where your data went and what protects it there, email <SupportEmail />.
      </p>
    </PolicySection>

    <PolicySection title="7. Cookies and similar storage">
      <p>
        Our{" "}
        <Link to="/cookies" className={POLICY_LINK}>
          cookie policy
        </Link>{" "}
        lists everything the website stores in your browser, and how to change
        your choice.
      </p>
    </PolicySection>

    <PolicySection title="8. Your rights">
      <p>You have the right to:</p>
      <PolicyList
        items={[
          "ask for a copy of your personal data",
          "have wrong or incomplete data corrected",
          "have your data deleted",
          "have us limit what we do with your data",
          "object to any use that we base on legitimate interests",
          "receive data you gave us in a form you can move elsewhere, where we use it with your consent or under a contract",
          "withdraw your consent at any time. This does not change what we did before you withdrew it.",
        ]}
      />
      <p>
        <strong>You can object to direct marketing at any time.</strong> We then
        stop. To unsubscribe from our emails, use the link in one, reply to any
        of them or email <SupportEmail /> and ask us to stop.
      </p>
      <p>
        To use any of these rights, email <SupportEmail />. It is free. By law,
        we must answer your request {DATA_REQUEST_LIMIT}.
      </p>
    </PolicySection>

    <PolicySection title="9. Security">
      <p>
        Your connection to the website is encrypted. We encrypt the phone
        number, address and date of birth saved in an account before we store
        them. Admin tools need a second sign-in step. No website can promise
        that data is never lost or misused. If a breach is likely to put you at
        high risk, the law requires us to tell you.
      </p>
    </PolicySection>

    <PolicySection
      title="10. Complaints about your personal data"
      id="complain"
    >
      <p>
        Please tell us first, so that we can put it right. Email{" "}
        <SupportEmail /> or use the{" "}
        <Link to="/complaints" className={POLICY_LINK}>
          complaints form
        </Link>{" "}
        and choose &quot;Data protection / privacy request&quot;. By law, we
        must acknowledge your complaint {DATA_COMPLAINT_LIMIT}, look into it and
        tell you the outcome without undue delay. We reply {REPLY_TIME}.
      </p>
      <p>
        You can also complain to the Information Commission&apos;s Office (ICO)
        at{" "}
        <a
          href="https://ico.org.uk/make-a-complaint/"
          target="_blank"
          rel="noopener noreferrer"
          className={POLICY_LINK}
        >
          ico.org.uk/make-a-complaint
        </a>{" "}
        or on 0303 123 1113.
      </p>
    </PolicySection>

    <PolicySection title="11. Changes to this policy">
      <p>
        The dates at the top show when the text last changed. If we start to use
        your data for a new purpose, we will tell you here before we do.
      </p>
    </PolicySection>

    <div className="pt-4 text-center">
      <Button onClick={() => window.print()} variant="outline">
        Print or save as PDF
      </Button>
    </div>
  </div>
);
export default PrivacyPolicy;
