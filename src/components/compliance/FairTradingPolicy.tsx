import { Link } from "@/lib/router-compat";
import {
  ADVERTISING_AIM,
  CONSUMER_GUIDANCE_AIM,
  SCORE_CHECKS,
} from "@/lib/legal/site-statements";
import { CONSUMER_HELP_URL } from "@/lib/legal/site-statements";
import { COMPANY } from "../../../supabase/functions/_shared/company";
import { REPLY_TIME } from "../../../supabase/functions/_shared/reply-time";
import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import { CompanyDetails, PolicyDates } from "./policy-parts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, CheckCircle, Scale, FileText } from "lucide-react";

const FairTradingPolicy = () => {
  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8">
        <PolicyDates id="fairTrading" />
        <div className="mt-4">
          <CompanyDetails>
            <dt className="font-semibold">Telephone</dt>
            <dd>{COMPANY.telephone}</dd>
          </CompanyDetails>
        </div>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-primary" />
              1. Our Commitment
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              {CONSUMER_GUIDANCE_AIM} The law on unfair commercial practices is
              in the{" "}
              <strong>
                Digital Markets, Competition and Consumers Act 2024 (DMCC)
              </strong>
              , which replaced the Consumer Protection from Unfair Trading
              Regulations 2008. We aim to show information that is accurate and
              impartial.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />
              2. Scope
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              This policy governs: the operation of our comparison platform,
              including how we display, order, and compare tests; any commercial
              or affiliate relationship we agree with a laboratory or health
              testing provider; and our consumer communications, advertising,
              and digital marketing activity. It applies across the United
              Kingdom, including England, Scotland, Wales, and Northern Ireland.
            </p>
            <p className="mt-3">{COMMISSION.summary}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-primary" />
              3. Clear and accurate information
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              We aim to show information that is accurate, clear and not
              misleading. Mandatory fees, commercial relationships, and coverage
              limitations are disclosed clearly. {ADVERTISING_AIM}
            </p>
            <p className="mt-3">
              We publish no customer reviews. Some providers state an overall
              review score on their own website. {SCORE_CHECKS} Read our{" "}
              <Link
                to="/review-scores-policy"
                className="text-primary underline underline-offset-2"
              >
                review scores policy
              </Link>
              .
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-primary" />
              4. Prices and choices
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              Each price includes the mandatory fees we know of, or says what it
              leaves out. We aim to avoid manipulative design practices. We read
              prices from provider websites about every 6 hours. We do not ask
              providers for price parity or most-favoured-nation terms, which
              would stop them from charging less elsewhere. If we introduce
              subscriptions or memberships, we will give full information before
              you sign up, a clear way to cancel and renewal reminders.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>5. Consumer Rights and Complaints</CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              Consumers may contact our Compliance Team via{" "}
              <a
                href="mailto:support@myhealthcheckup.co.uk"
                className="text-primary hover:underline"
              >
                support@myhealthcheckup.co.uk
              </a>{" "}
              or write to the compliance team at our registered office,{" "}
              {COMPANY.registeredOffice}. We look into every complaint and reply{" "}
              {REPLY_TIME}.
            </p>
            <p className="mt-3">
              If you are still unhappy, contact the{" "}
              <a
                href={CONSUMER_HELP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                Citizens Advice consumer service
              </a>{" "}
              on 0808 223 1133. It gives free advice and passes cases to Trading
              Standards. In Scotland, contact Advice Direct Scotland on 0808 164
              6000. In Northern Ireland, contact Consumerline on 0300 123 6262.
              The Competition and Markets Authority publishes the guidance we
              aim to follow. It does not take up individual complaints.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>6. Ongoing Review</CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              We review this policy every year, and sooner if the law or the
              guidance changes. The dates at the top show the last review and
              the next one.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>7. Contact</CardTitle>
          </CardHeader>
          <CardContent>
            <p>For any queries regarding this policy:</p>
            <ul className="list-none space-y-1 pl-0">
              <li>
                <strong>Email:</strong>{" "}
                <a
                  href="mailto:support@myhealthcheckup.co.uk"
                  className="text-primary hover:underline"
                >
                  support@myhealthcheckup.co.uk
                </a>
              </li>
              <li>
                <strong>Telephone:</strong> {COMPANY.telephone}
              </li>
              <li>
                <strong>Registered office:</strong> {COMPANY.registeredOffice}
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default FairTradingPolicy;
