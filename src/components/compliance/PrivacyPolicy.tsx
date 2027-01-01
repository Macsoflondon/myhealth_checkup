import { Mail, FileText } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RETENTION } from "../../../supabase/functions/_shared/retention-periods";
import { Link } from "@/lib/router-compat";

const PrivacyPolicy = () => {
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8">
      <div className="text-center mb-12">
        <p className="text-brand-navy mt-4">Effective date: 06/08/2026</p>
        <p className="text-brand-navy">Last updated: 1 January 2027</p>
      </div>

      <div className="bg-blue-50 p-4 rounded-lg mb-6">
        <p className="text-sm text-brand-navy">
          <strong>Company:</strong> YOURHEALTH CHECKUP LTD (trading as
          YourHealth Checkup)
          <br />
          <strong>Company Registration Number:</strong> 16589056
          <br />
          <strong>Registered Office:</strong> Flat 2/369 Clapham Road, London,
          United Kingdom, SW9 9BT
          <br />
          YOURHEALTH CHECKUP LTD is registered with the Information Commission
          (formerly the Information Commissioner's Office, ICO) as a data
          controller, registration reference ZC202547.
        </p>
      </div>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
          <FileText className="h-5 w-5 text-health-600" />
          1. Introduction
        </h2>
        <p className="text-brand-navy leading-relaxed mb-4">
          YOURHEALTH CHECKUP LTD ("we", "our", "us") is committed to protecting
          your personal data. This privacy policy explains how we collect,
          process, and protect your personal information when you use
          myhealthcheckup.co.uk ("Website"). We comply fully with the UK General
          Data Protection Regulation (UK GDPR), the Data Protection Act 2018,
          and the Privacy and Electronic Communications (EC Directive)
          Regulations 2003 (PECR).
        </p>
        <p className="text-brand-navy leading-relaxed">
          By using our website, you agree to this privacy policy.
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">2. Data We Collect</h2>
        <div className="space-y-4">
          <p className="text-brand-navy mb-4">
            We may collect the following categories of data:
          </p>
          <div>
            <h3 className="font-medium mb-2">Personal identifiers:</h3>
            <p className="text-brand-navy text-sm">
              Your name and email address when you send us a message or a
              complaint, and your phone number if you give it. Your email
              address when you sign up for our emails.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">User preferences:</h3>
            <p className="text-brand-navy text-sm">
              The tests you pick to compare and your language. Your browser
              keeps these.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">Technical data:</h3>
            <p className="text-brand-navy text-sm">
              IP address, browser type, type of device and connection, the pages
              you open and how fast they load. Our{" "}
              <Link to="/cookies" className="underline">
                cookie policy
              </Link>{" "}
              lists what we keep on your device.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">Special category data:</h3>
            <p className="text-brand-navy text-sm">
              Limited health-related preferences (e.g., interest in fertility or
              hormone tests), and any health details you choose to type into our
              AI tools. We explain below what those tools send and to whom.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">Test results and readings:</h3>
            <p className="text-brand-navy text-sm">
              Your account does not store test results, biomarker readings or
              health scores yet. Wellness finder answers and readings entered
              for AI analysis are used to produce the response and are not saved
              to your account.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">Marketing data:</h3>
            <p className="text-brand-navy text-sm">
              Whether you asked for our emails, confirmed your address or
              unsubscribed.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">3. How We Collect Data</h2>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              Directly from you when you send us a message or a complaint, sign
              up for emails or use our tools. Member accounts are not open yet.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              Automatically when you open a page or follow a booking link. We do
              the measuring ourselves and use no analytics company.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              From providers or their affiliate networks, which can tell us that
              a booking followed a click. That report holds a reference, the
              provider, the date and the amounts. We store no name or contact
              details from it.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">
          4. Lawful Basis for Processing
        </h2>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Consent:</strong> For email marketing and processing any
              health-related preferences.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Legitimate interests:</strong> For Website functionality,
              service improvement, and fraud prevention.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Legal obligations:</strong> To comply with regulatory or
              legal requirements.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">5. Special Category Data</h2>
        <p className="text-brand-navy">
          When you indicate preferences related to tests (e.g., fertility,
          cancer screening), this may amount to processing special category
          health data. We only process such data with your explicit consent,
          which you can withdraw at any time.
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">6. How We Use Your Data</h2>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              To provide our comparison and referral services.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">To personalise your experience.</p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              To send you relevant communications (if you have consented).
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              To improve our Website and protect its security.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">7. Data Sharing</h2>
        <p className="text-brand-navy mb-4">We may share your data with:</p>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Service providers:</strong> Lovable hosts this website.
              Supabase holds our database in London. Resend sends our emails.
              Cookiebot runs our cookie banner.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Referral partners:</strong> When you follow a link to a
              provider, we do not send it your name, contact details or answers.
              The link can carry labels that say you came from this website. You
              give the provider your details on its own website.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Regulators or legal authorities:</strong> Where required
              by law.
            </p>
          </div>
        </div>
        <p className="text-brand-navy mt-4 font-medium">
          We do not sell your personal data.
        </p>
        <h3 className="text-lg font-semibold mt-6 mb-2">
          Booking link clicks and commission
        </h3>
        <p className="text-brand-navy mb-2">
          When you click a booking or provider link, we record a random click
          reference, the time, the provider, the test, the page you clicked from
          (without any query string), where on the page the link was, and the
          provider&apos;s website address. We do not record your IP address,
          name, email or account with the click. Nothing is stored on your
          device. Where a provider&apos;s affiliate network supports it, the
          random reference is added to the link so the network can tell us if a
          booking followed.
        </p>
        <p className="text-brand-navy mb-2">
          To tell people from automated programs, we read the name your browser
          gives and check that the click came from our pages. We store a label
          such as &quot;bot&quot; on a click that looks automated, and we do not
          store the browser&apos;s name. We also count clicks against a
          scrambled code made from your IP address. We delete that code within{" "}
          {RETENTION.clickCode}.
        </p>
        <p className="text-brand-navy mb-2">
          We use this to measure which links are used and to reconcile
          commission we may earn. Commission does not change the price you pay
          or how we rank results. Our lawful basis is legitimate interests.
        </p>
        <p className="text-brand-navy">
          Click records are deleted automatically after{" "}
          {RETENTION.bookingClicks}.
        </p>
      </Card>

      <Card className="p-6" id="forms-and-records">
        <h2 className="text-xl font-semibold mb-4">
          Messages, emails and records
        </h2>
        <h3 className="font-medium mb-2">Contact form</h3>
        <p className="text-brand-navy mb-4">
          We email your name, contact details, subject and message to our
          support mailbox, so that we can answer you. This website keeps no
          other copy. We email you a reference.
        </p>
        <h3 className="font-medium mb-2">Complaints and feedback form</h3>
        <p className="text-brand-navy mb-4">
          We store your name, email address, message and the time you gave
          consent, with the provider and order reference if you give them. We
          also email them to our support mailbox. We use them to answer you. We
          delete the stored copy after {RETENTION.feedbackForm}, and we can
          delete it sooner if you ask.
        </p>
        <h3 className="font-medium mb-2">Our emails</h3>
        <p className="text-brand-navy mb-4">
          When you sign up, we store your email address and send you a link to
          confirm it. The link works for {RETENTION.confirmationLink}. When you
          confirm, we record the time, your IP address and the name your browser
          gives, as a record of your consent. If you do not confirm, we delete
          your address {RETENTION.unconfirmedSignUp} after the link runs out.
          Each of these emails has a link to unsubscribe.
        </p>
        <h3 className="font-medium mb-2">Test finder and booking links</h3>
        <p className="text-brand-navy mb-4">
          If you accept statistics cookies, we record when you start and finish
          the test finder, the last question you reached and the tests whose
          booking link you open from a test card. We add the time and a random
          code for that browser tab.
        </p>
        <h3 className="font-medium mb-2">Page speed</h3>
        <p className="text-brand-navy mb-4">
          We record how fast each page loads, with the page&apos;s address, the
          type of device and connection, and a random code for that page load.
          We keep nothing on your device for this, so it does not wait for your
          answer to the cookie banner. We delete these records after{" "}
          {RETENTION.pageSpeed}.
        </p>
        <h3 className="font-medium mb-2">Security and limits</h3>
        <p className="text-brand-navy">
          When your browser blocks something a page tried to load, it sends us a
          report. We store the page&apos;s address, what was blocked and a
          scrambled code made from your IP address, and delete them after{" "}
          {RETENTION.securityReports}. To limit misuse, we count uses of our
          forms and tools against a code like it, and count email sign-ups
          against a code made from the email address. We delete these codes
          within {RETENTION.requestCode}.
        </p>
      </Card>

      <Card className="p-6" id="ai-tools">
        <h2 className="text-xl font-semibold mb-4">AI tools</h2>
        <p className="text-brand-navy mb-4">
          Some of our tools send what you type to an AI service run by another
          company. This is what each tool sends, and who receives it. Each tool
          below asks you to agree before it sends anything, except page
          translation.
        </p>
        <h3 className="font-medium mb-2">Sent to Anthropic (Claude)</h3>
        <ul className="list-disc space-y-2 pl-5 text-brand-navy mb-4">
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
        <h3 className="font-medium mb-2">Sent to Google (Gemini)</h3>
        <ul className="list-disc space-y-2 pl-5 text-brand-navy mb-4">
          <li>
            <strong>Blood test analysis</strong>, for signed-in accounts: the
            names and units of the biomarkers you enter, and your age and gender
            if you give them. We do not send the values.
          </li>
          <li>
            <strong>Page translation</strong>, for signed-in accounts: the text
            of the page you are reading. We leave out what you type into forms,
            your account pages, your chat and the answers the AI wrote for you.
          </li>
        </ul>
        <h3 className="font-medium mb-2">How we handle your words</h3>
        <ul className="list-disc space-y-2 pl-5 text-brand-navy">
          <li>
            Lovable, which hosts this website, passes your words to Anthropic or
            Google. These companies can process data outside the UK.
          </li>
          <li>
            Before we send your words to Anthropic, we take out email addresses,
            phone numbers, postcodes, dates and similar details. We can miss
            some, names above all. Please do not type your name, contact details
            or anything else that identifies you.
          </li>
          <li>
            Lovable tells us that Anthropic stores the requests it receives. We
            do not control how long Anthropic keeps them.
          </li>
          <li>
            We do not save your words or the answer on our servers. We keep a
            technical record of each request: the tool, the time, how long the
            answer took and whether it worked. We delete that record within{" "}
            {RETENTION.aiRecord}. If you are signed in, the record also holds
            your account&apos;s id. To limit misuse, we count requests against a
            scrambled code made from your IP address.
          </li>
          <li>
            Your browser keeps your chat with the site assistant. Choose
            &quot;New conversation&quot; to clear it.
          </li>
          <li>
            The AI makes no decision about you, and its answers are not medical
            advice.
          </li>
        </ul>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">8. Your Rights</h2>
        <p className="text-brand-navy mb-4">
          You have the following rights under UK GDPR:
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h3 className="font-medium">Access your data</h3>
            <p className="text-sm text-brand-navy">
              Request a copy of your personal data
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Correct inaccurate data</h3>
            <p className="text-sm text-brand-navy">
              Update or fix incorrect information
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Request deletion</h3>
            <p className="text-sm text-brand-navy">"Right to be forgotten"</p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Restrict or object</h3>
            <p className="text-sm text-brand-navy">Limit or stop processing</p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Withdraw consent</h3>
            <p className="text-sm text-brand-navy">
              Stop marketing communications
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Data portability</h3>
            <p className="text-sm text-brand-navy">Transfer your data</p>
          </div>
        </div>
        <p className="text-brand-navy mt-4">
          Contact: support@myhealthcheckup.co.uk to exercise these rights.
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">9. Security</h2>
        <p className="text-brand-navy">
          We implement appropriate technical and organisational measures to
          protect your data from unauthorised access, use, or disclosure.
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">10. Complaints</h2>
        <p className="text-brand-navy">
          If you are dissatisfied, you can complain to the Information
          Commission (formerly the Information Commissioner's Office, ICO):
          www.ico.org.uk.
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
          <Mail className="h-5 w-5 text-health-600" />
          11. Contact us
        </h2>
        <div className="flex items-center gap-3">
          <Mail className="h-4 w-4 text-brand-navy" />
          <span className="min-w-0 wrap-anywhere text-brand-navy">
            support@myhealthcheckup.co.uk
          </span>
        </div>
      </Card>

      <div className="text-center pt-8">
        <Button
          onClick={() => window.print()}
          variant="outline"
          className="bg-[#e70d69] text-white"
        >
          Print or save as PDF
        </Button>
      </div>
    </div>
  );
};
export default PrivacyPolicy;
