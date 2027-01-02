import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import {
  ADVERTISING_AIM,
  CONSUMER_GUIDANCE_AIM,
} from "@/lib/legal/site-statements";
import { Shield, CheckCircle } from "lucide-react";
import { Card } from "@/components/ui/card";

const AffiliateDisclosure = () => {
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8">
      <div className="text-center mb-12">
        <p className="text-brand-navy mt-4">Effective Date: 01/08/2025</p>
        <p className="text-sm text-brand-navy">Text updated 02/01/2027</p>
      </div>

      <div className="bg-blue-50 p-4 rounded-lg mb-6">
        <p className="text-sm text-brand-navy">
          <strong>Company:</strong> YOURHEALTH CHECKUP LTD
        </p>
        <p className="mt-2 text-sm text-brand-navy">
          {CONSUMER_GUIDANCE_AIM} {ADVERTISING_AIM}
        </p>
      </div>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
          <Shield className="h-5 w-5 text-health-600" />
          Transparency Statement
        </h2>
        <p className="text-brand-navy leading-relaxed">
          {COMMISSION.statement}
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">Our standards</h2>
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle className="h-5 w-5 text-green-600 mt-1" />
            <p className="text-brand-navy">
              We record what the UKAS and CQC public registers show for each
              provider, and show a badge only where we hold the register
              reference.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle className="h-5 w-5 text-green-600 mt-1" />
            <p className="text-brand-navy">{COMMISSION.future}</p>
          </div>

          <div className="flex items-start gap-3">
            <CheckCircle className="h-5 w-5 text-green-600 mt-1" />
            <div className="text-brand-navy">
              <p>Pages that list tests with booking links carry this note:</p>
              <blockquote className="mt-2 border-l-2 border-brand-turquoise pl-4">
                {COMMISSION.note}
              </blockquote>
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-6 bg-gray-50">
        <p className="text-brand-navy text-center">
          We are committed to providing you with unbiased, accurate information
          to help you make informed health decisions.
        </p>
      </Card>
    </div>
  );
};

export default AffiliateDisclosure;
