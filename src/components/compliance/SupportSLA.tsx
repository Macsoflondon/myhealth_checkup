import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock, Mail, ShieldCheck } from "lucide-react";
import {
  DATA_REQUEST_LIMIT,
  REPLY_TIME,
} from "../../../supabase/functions/_shared/reply-time";

type Props = {
  className?: string;
};

const SupportSLA: React.FC<Props> = ({ className }) => (
  <Card className={className} aria-label="Our reply time">
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <Clock className="h-5 w-5 text-primary" />
        Our reply time
      </CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">
        For any enquiry, complaint, accessibility request, or compliance matter,
        contact us at{" "}
        <a
          href="mailto:support@myhealthcheckup.co.uk"
          className="underline font-medium text-foreground"
        >
          support@myhealthcheckup.co.uk
        </a>
        . We monitor this inbox Monday to Friday, 09:00–17:30 UK time, excluding
        public holidays.
      </p>
      <ul className="space-y-2 text-sm">
        <li className="flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-primary mt-0.5 shrink-0" />
          <span>
            <strong>Every reply from us:</strong> {REPLY_TIME}.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-primary mt-0.5 shrink-0" />
          <span>
            <strong>Data protection requests:</strong> by law, we must answer{" "}
            {DATA_REQUEST_LIMIT}.
          </span>
        </li>
      </ul>
      <div className="flex items-center gap-2 text-xs text-muted-foreground border-t pt-3">
        <Mail className="h-3.5 w-3.5 shrink-0" />
        <span>
          Aligned with our CMA, DMCC Act 2024, GDPR, and Equality Act
          obligations for fair, timely consumer response handling.
        </span>
      </div>
    </CardContent>
  </Card>
);

export default SupportSLA;
