import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import {
  POLICY_DATES,
  nextReviewDue,
  ukDate,
  type PolicyId,
} from "@/lib/legal/policy-dates";
import { COMPANY } from "../../../supabase/functions/_shared/company";

export const POLICY_LINK =
  "font-medium text-primary underline underline-offset-2 hover:no-underline";

/** The dates of one policy, from the shared list. */
export const PolicyDates = ({ id }: { id: PolicyId }) => {
  const dates = POLICY_DATES[id];
  const rows: [string, string][] = [
    ...("effective" in dates
      ? ([["Effective date", dates.effective]] as [string, string][])
      : []),
    ["Text updated", dates.updated],
    ["Last reviewed", dates.reviewed],
    ["Next review due", nextReviewDue(id)],
  ];
  return (
    <dl className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-brand-navy">
      {rows.map(([label, date]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="font-semibold">{label}:</dt>
          <dd>
            <time dateTime={date}>{ukDate(date)}</time>
          </dd>
        </div>
      ))}
    </dl>
  );
};

/** Who runs the site, with the full registered office. */
export const CompanyDetails = ({ children }: { children?: ReactNode }) => (
  <dl className="grid gap-x-3 gap-y-1 rounded-lg bg-blue-50 p-4 text-sm text-brand-navy sm:grid-cols-[auto_1fr]">
    <dt className="font-semibold">Company</dt>
    <dd>{COMPANY.name}, trading as YourHealth Checkup</dd>
    <dt className="font-semibold">Company number</dt>
    <dd>{COMPANY.number} (registered in England and Wales)</dd>
    <dt className="font-semibold">Registered office</dt>
    <dd>{COMPANY.registeredOffice}</dd>
    {children}
  </dl>
);

export const PolicySection = ({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: ReactNode;
}) => (
  <Card className="p-6" id={id}>
    <h2 className="mb-4 text-xl font-semibold text-brand-navy">{title}</h2>
    <div className="space-y-4 leading-relaxed text-brand-navy">{children}</div>
  </Card>
);

export const PolicyList = ({ items }: { items: readonly ReactNode[] }) => (
  <ul className="list-disc space-y-2 pl-5">
    {items.map((item, index) => (
      <li key={index}>{item}</li>
    ))}
  </ul>
);

export const SupportEmail = () => (
  <a
    href="mailto:support@myhealthcheckup.co.uk"
    className={`${POLICY_LINK} wrap-anywhere`}
  >
    support@myhealthcheckup.co.uk
  </a>
);
