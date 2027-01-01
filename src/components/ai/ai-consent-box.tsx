import { Checkbox } from "@/components/ui/checkbox";
import {
  AI_CONSENT_REASON,
  setAiConsent,
  type AiCompany,
} from "@/lib/ai/ai-consent";
import type { AiConsentState } from "@/hooks/use-ai-consent";
import { PERSONAL_HEALTH_RECORDS_ENABLED } from "@/lib/personal-health-records";
import { cn } from "@/lib/utils";

/** What the visitor agrees to. Keep in step with "AI tools" on the privacy page. */
const AGREEMENT: Record<AiCompany, string> = {
  anthropic:
    "I agree that you can send what I type or choose in the AI tools on this page, with my age and sex if I give them, to an AI service (Claude, made by Anthropic) through Lovable.",
  google:
    "I agree that you can send the names and units of the biomarkers I enter or select on this page, with my age and sex if I give them, to an AI service (Gemini, made by Google) through Lovable.",
};

/**
 * The box a visitor ticks before an AI tool sends anything, with the sentences
 * that say what is sent and to whom. Every AI tool shows this one. The link
 * opens a new tab, so nobody loses what they have typed.
 */
export function AiConsentBox({
  consent,
  id,
  savesNothing = !PERSONAL_HEALTH_RECORDS_ENABLED,
  note,
  className,
}: {
  consent: AiConsentState;
  /** Names the sentences, so an input can be described by them. */
  id?: string;
  /** False for a tool whose readings we hold: the sentence would be untrue. */
  savesNothing?: boolean;
  /** One more sentence about this tool alone. */
  note?: string;
  className?: string;
}) {
  const detailsId = `${consent.boxId}-details`;
  return (
    <div
      className={cn(
        "flex items-start gap-3 text-left text-xs text-brand-navy",
        className,
      )}
    >
      <Checkbox
        id={consent.boxId}
        checked={consent.agreed}
        onCheckedChange={(checked) =>
          setAiConsent(consent.company, checked === true)
        }
        aria-describedby={detailsId}
        className="mt-0.5"
      />
      <div id={id} className="min-w-0 space-y-1">
        <label
          htmlFor={consent.boxId}
          className="block cursor-pointer font-medium"
        >
          {AGREEMENT[consent.company]} This can include information about my
          health.
        </label>
        <p id={detailsId} className="text-brand-navy/80">
          {savesNothing && "We do not save what you type on our servers. "}
          {note && `${note} `}
          Please do not type your name, contact details or anything else that
          identifies you. To stop, untick the box or leave the page.{" "}
          <a
            href="/privacy-policy#ai-tools"
            target="_blank"
            rel="noopener"
            className="underline underline-offset-2"
          >
            How we use AI (opens in a new tab)
          </a>
        </p>
      </div>
    </div>
  );
}

/**
 * Why the send control waits. Place it beside the control, which names it in
 * aria-describedby. A stopped send puts a new copy in the live region, so a
 * screen reader reads it out each time.
 */
export function AiConsentReason({
  consent,
  className,
}: {
  consent: AiConsentState;
  className?: string;
}) {
  return (
    <div id={consent.reasonId} role="status">
      {!consent.agreed && (
        <p
          key={consent.stopped}
          className={cn(
            "text-xs text-brand-navy",
            consent.stopped > 0 && "font-semibold text-destructive",
            className,
          )}
        >
          {AI_CONSENT_REASON}
        </p>
      )}
    </div>
  );
}
