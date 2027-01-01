import { useId, useState, useSyncExternalStore } from "react";
import {
  hasAiConsent,
  onAiConsentChange,
  type AiCompany,
} from "@/lib/ai/ai-consent";

const notYet = () => false;

/** One AI tool's view of the visitor's agreement, for its box and controls. */
export function useAiConsent(company: AiCompany) {
  const agreed = useSyncExternalStore(
    onAiConsentChange,
    () => hasAiConsent(company),
    notYet,
  );
  const id = useId();
  const reasonId = `${id}-reason`;
  const [stopped, setStopped] = useState(0);

  return {
    company,
    agreed,
    boxId: `${id}-box`,
    reasonId,
    /** How many sends were stopped. Each one reads the reason out again. */
    stopped,
    /** True when a send may go. Otherwise the page says why it waits. */
    maySend: (): boolean => {
      if (hasAiConsent(company)) return true;
      setStopped((count) => count + 1);
      return false;
    },
    /** For each control that sends: it keeps focus and names what it waits for. */
    sendProps: agreed
      ? {}
      : ({ "aria-disabled": true, "aria-describedby": reasonId } as const),
  };
}

export type AiConsentState = ReturnType<typeof useAiConsent>;
