import { Mail, FileText } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const PrivacyPolicy = () => {
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8">
      <div className="text-center mb-12">
        <p className="text-brand-navy mt-4">Effective date: 06/08/2026</p>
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
          YOURHEALTH CHECKUP LTD is registered with the Information
          Commissioner's Office (ICO) as a data controller, registration
          reference ZC202547.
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
          and the Privacy and Electronic Communications Regulations (PECR).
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
              Name, email address, phone number.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">User preferences:</h3>
            <p className="text-brand-navy text-sm">
              Tests of interest, saved searches, selections.
            </p>
          </div>
          <div>
            <h3 className="font-medium mb-2">Technical data:</h3>
            <p className="text-brand-navy text-sm">
              IP address, browser type, device information, cookies.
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
              Your communication preferences and interactions with our emails or
              Website.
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
              Directly from you when you create an account, sign up for emails,
              or interact with the Website.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              Automatically via cookies and analytics tools.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              From third parties where you interact with our referral partners
              (subject to their consent and agreements).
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
              <strong>Service providers:</strong> To provide Website
              functionality (e.g., hosting, analytics).
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
            <p className="text-brand-navy">
              <strong>Referral partners:</strong> Where you select a third-party
              provider (subject to explicit consent).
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
          browser details, name, email or account. Nothing is stored on your
          device. Where a provider&apos;s affiliate network supports it, the
          random reference is added to the link so the network can tell us if a
          booking followed.
        </p>
        <p className="text-brand-navy mb-2">
          We use this to measure which links are used and to reconcile
          commission we may earn. Commission does not change the price you pay
          or how we rank results. Our lawful basis is legitimate interests.
        </p>
        <p className="text-brand-navy">
          Click records are deleted automatically after 24 months.
        </p>
      </Card>

      <Card className="p-6" id="ai-tools">
        <h2 className="text-xl font-semibold mb-4">AI tools</h2>
        <p className="text-brand-navy mb-4">
          Some of our tools send what you type to an AI service run by another
          company. This is what each tool sends, and who receives it.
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
            answer took and whether it worked. To limit misuse, we count
            requests against a scrambled code made from your IP address.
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
          Commissioner's Office (ICO): www.ico.org.uk.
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
