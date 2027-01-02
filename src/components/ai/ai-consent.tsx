import { useId, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export const AI_CONSENT_NEEDED =
  "Please tick the box first. We send nothing to the AI service until you do.";

const SERVICES = {
  anthropic: "an AI service (Claude, made by Anthropic)",
  google: "an AI service (Gemini, made by Google)",
} as const;

/**
 * Explicit consent to send health details to an AI service (UK GDPR Article
 * 9(2)(a)). The box starts empty and nothing is stored: each AI tool keeps its
 * own answer for as long as it is open. Call `granted()` before every request
 * and stop when it is false; ai-consent.test.tsx holds every tool to that.
 */
export function useAiConsent(
  initial = false,
  onChange?: (agreed: boolean) => void,
): {
  agreed: boolean;
  /** True when the box is ticked. Otherwise shows why nothing was sent. */
  granted: () => boolean;
  field: { checked: boolean; error: boolean; onChange: (v: boolean) => void };
} {
  const [agreed, setAgreed] = useState(initial);
  const [error, setError] = useState(false);
  return {
    agreed,
    granted: () => {
      setError(!agreed);
      return agreed;
    },
    field: {
      checked: agreed,
      error,
      onChange: (value) => {
        setAgreed(value);
        setError(false);
        onChange?.(value);
      },
    },
  };
}

interface AiConsentProps {
  service?: keyof typeof SERVICES;
  /** What is sent, such as "my quiz answers and what I type". */
  what: string;
  /** Why, such as "to suggest tests". */
  why: string;
  checked: boolean;
  error: boolean;
  onChange: (value: boolean) => void;
  className?: string;
  children?: ReactNode;
}

export function AiConsent({
  service = "anthropic",
  what,
  why,
  checked,
  error,
  onChange,
  className,
  children,
}: AiConsentProps) {
  const id = useId();
  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border bg-white p-4",
        error ? "border-destructive" : "border-brand-navy/15",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(value) => onChange(value === true)}
          aria-invalid={error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5"
        />
        <label
          htmlFor={id}
          className="min-w-0 cursor-pointer text-sm leading-relaxed text-brand-navy"
        >
          I agree that YourHealth Checkup sends {what}, including any health
          details, to {SERVICES[service]} through Lovable {why}.
        </label>
      </div>
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-sm font-medium text-red-700"
        >
          {AI_CONSENT_NEEDED}
        </p>
      )}
      {children}
    </div>
  );
}
