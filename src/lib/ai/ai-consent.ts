/**
 * The visitor's agreement to send their words to an AI company, and the check
 * that every request to an AI tool passes.
 *
 * The agreement lives in this module's memory: nothing is written to the
 * device. It ends when the visitor unticks the box, goes to another page or
 * leaves the site. Agreeing to one company says nothing about another.
 */
export type AiCompany = "anthropic" | "google";

/** The edge functions that send a visitor's words on, and to which company. */
export const AI_TOOL_COMPANY = {
  "ai-human-context": "anthropic",
  "hidden-gap-detector": "anthropic",
  "blood-test-analysis": "google",
} as const satisfies Record<string, AiCompany>;
export type AiTool = keyof typeof AI_TOOL_COMPANY;

/** Shown beside each send control while it waits, and when a send is stopped. */
export const AI_CONSENT_REASON =
  "Tick the box to agree before we send anything.";

/** A request was stopped because the visitor has not agreed. */
export class AiConsentRequiredError extends Error {
  constructor() {
    super(AI_CONSENT_REASON);
    this.name = "AiConsentRequiredError";
  }
}

const agreed = new Set<AiCompany>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const hasAiConsent = (company: AiCompany): boolean =>
  agreed.has(company);

export function setAiConsent(company: AiCompany, agrees: boolean): void {
  if (agrees) agreed.add(company);
  else agreed.delete(company);
  tell();
}

export function endAiConsent(): void {
  agreed.clear();
  tell();
}

export function onAiConsentChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Throws unless the visitor has agreed. Call it where the request is made. */
export function requireAiConsent(company: AiCompany): void {
  if (!hasAiConsent(company)) throw new AiConsentRequiredError();
}

/** The one fetch for an AI route of this site. */
export const aiToolFetch =
  (company: AiCompany): typeof fetch =>
  async (input, init) => {
    requireAiConsent(company);
    return fetch(input, init);
  };

interface NavigatingRouter {
  subscribe: (
    event: "onBeforeNavigate",
    listener: (event: { pathChanged: boolean }) => void,
  ) => unknown;
}

/** Leaving the page ends the agreement, as the words beside the box say. */
export function endAiConsentOnLeaving(router: NavigatingRouter): void {
  if (typeof window === "undefined") return;
  router.subscribe("onBeforeNavigate", ({ pathChanged }) => {
    if (pathChanged) endAiConsent();
  });
  // The browser can bring a left page back from memory as it was.
  window.addEventListener("pagehide", endAiConsent);
}
