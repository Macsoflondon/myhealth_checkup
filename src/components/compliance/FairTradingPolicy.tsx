import { REPLY_TIME } from "../../../supabase/functions/_shared/reply-time";
import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, CheckCircle, Scale, FileText } from "lucide-react";

const FairTradingPolicy = () => {
  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row gap-2 text-sm text-muted-foreground mt-4 justify-center">
          <p>
            <strong>Effective Date:</strong> 14 October 2025
          </p>
          <span className="hidden sm:inline">•</span>
          <p>
            <strong>Review Date:</strong> 14 October 2026
          </p>
          <span className="hidden sm:inline">•</span>
          <p>
            <strong>Text updated:</strong> 2 January 2027
          </p>
        </div>
        <div className="mt-4 p-4 bg-muted/50 rounded-lg">
          <p className="text-sm">
            <strong>Company:</strong> YOURHEALTH CHECKUP LTD (Company No.
            16589056)
          </p>
          <p className="text-sm">
            <strong>Trading Name:</strong> YourHealth Checkup
          </p>
          <p className="text-sm">
            <strong>Registered Office:</strong> Clapham, SW London, United
            Kingdom
          </p>
          <p className="text-sm">
            <strong>Telephone:</strong> 07776330508
          </p>
          <p className="text-sm">
            <strong>Website:</strong>{" "}
            <a
              href="https://myhealthcheckup.co.uk"
              className="text-primary hover:underline"
            >
              https://myhealthcheckup.co.uk
            </a>
          </p>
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
              At YourHealth Checkup, we are dedicated to upholding the highest
              standards of transparency, honesty, and fairness in full alignment
              with the{" "}
              <strong>
                Consumer Protection from Unfair Trading Regulations 2008 (CPRs)
              </strong>{" "}
              and the{" "}
              <strong>
                Digital Markets, Competition and Consumers Act 2024 (DMCC)
              </strong>
              . Our purpose is to empower individuals to make informed health
              decisions with clarity and confidence. We are committed to
              accurate, impartial, and responsible presentation of all
              information displayed on our platform.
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
              3. Compliance with the Consumer Protection from Unfair Trading
              Regulations 2008 (CPRs)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              We ensure that all information displayed on our platform is
              accurate, transparent, and not misleading. Mandatory fees,
              commercial relationships, and coverage limitations are disclosed
              clearly. We publish no customer reviews. Where a provider states
              an overall review score on its own website, we show it with the
              review platform it names, a link to that page and the date we
              checked. Our marketing complies with Advertising Standards
              Authority (ASA) and CMA requirements.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-primary" />
              4. Compliance with the Digital Markets, Competition and Consumers
              Act 2024 (DMCC)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              We provide total price transparency, avoid manipulative design
              practices, and ensure fair competition. We read prices from
              provider websites about every 6 hours, and we prohibit parity
              clauses or MFN terms. Subscription and membership features will
              include full pre-contract information, clear cancellation
              processes, and renewal reminders.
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
              or write to Compliance Department, YOURHEALTH CHECKUP LTD,
              Clapham, London, United Kingdom. We investigate every complaint
              thoroughly and reply {REPLY_TIME}. If unresolved, consumers may
              refer the matter to the Competition and Markets Authority (CMA) or
              Trading Standards.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>6. Ongoing Review</CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              This policy is reviewed annually or whenever legislation or CMA
              guidance changes. We work with legal and regulatory advisers to
              ensure continuous compliance with UK consumer protection and
              competition law.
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
                <strong>Telephone:</strong> 07776330508
              </li>
              <li>
                <strong>Registered Office:</strong> Clapham, London, United
                Kingdom
              </li>
            </ul>
          </CardContent>
        </Card>

        <div className="mt-8 p-6 bg-primary/5 rounded-lg border border-primary/20 text-center">
          <p className="text-lg font-semibold text-foreground mb-2 uppercase tracking-wide">
            YOUR HEALTH. YOUR CHOICE.
          </p>
          <p className="text-sm text-muted-foreground italic">
            At YourHealth Checkup, transparency isn't a feature — it's our
            foundation.
          </p>
        </div>
      </div>
    </div>
  );
};

export default FairTradingPolicy;
