// Sends one alert through Resend and reports what really happened to it.
// fetch and the wait are passed in, so the tests need no network.
import { safeErrorMessage } from "../_shared/invocation-log.ts";

const RESEND_URL = "https://api.resend.com/emails";
/**
 * Resend's own address. Until a sending domain is verified, Resend refuses
 * every other sender, and it delivers email from this one only to the address
 * that owns the Resend account.
 */
export const RESEND_TEST_SENDER = "onboarding@resend.dev";
const TIMEOUT_MS = 15_000;
const RETRY_WAIT_MS = 2_000;

export interface AlertEmail {
  to: readonly string[];
  subject: string;
  html: string;
}

export interface SendResult {
  /** sent: at least one address accepted. refused: Resend said no. failed: no usable answer. */
  outcome: "sent" | "refused" | "failed";
  /** How many addresses Resend accepted the email for. */
  accepted: number;
  /** The address the email was sent from. */
  sender: string;
  /** Resend's last status, or null when it never answered. */
  status: number | null;
  /** Why an address was not accepted, with email addresses removed. */
  error: string | null;
}

interface Answer {
  ok: boolean;
  status: number | null;
  text: string;
}

export interface SendOptions {
  apiKey: string;
  from: string;
  fetchFn?: typeof fetch;
  wait?: (ms: number) => Promise<unknown>;
}

/**
 * One email per recipient, so nobody sees another recipient's address and one
 * refused address does not cost the others their alert. A 429, a 5xx or a lost
 * connection is tried once more.
 */
export async function sendAlertEmail(
  email: AlertEmail,
  options: SendOptions,
): Promise<SendResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const wait =
    options.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  const post = async (from: string, to: string): Promise<Answer> => {
    try {
      const response = await fetchFn(RESEND_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          from: `MHC Alerts <${from}>`,
          to: [to],
          subject: email.subject,
          html: email.html,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await response.text();
      return { ok: response.ok, status: response.status, text };
    } catch (error) {
      return { ok: false, status: null, text: safeErrorMessage(error) };
    }
  };
  const postWithRetry = async (from: string, to: string): Promise<Answer> => {
    const first = await post(from, to);
    const worthRetrying =
      first.status === null || first.status === 429 || first.status >= 500;
    if (first.ok || !worthRetrying) return first;
    await wait(RETRY_WAIT_MS);
    return await post(from, to);
  };

  let sender = options.from;
  let accepted = 0;
  let status: number | null = null;
  let problem: Answer | null = null;
  for (const to of email.to) {
    let answer = await postWithRetry(sender, to);
    if (
      sender !== RESEND_TEST_SENDER &&
      answer.status === 403 &&
      /domain is not verified/i.test(answer.text)
    ) {
      sender = RESEND_TEST_SENDER;
      answer = await postWithRetry(sender, to);
    }
    status = answer.status;
    if (answer.ok) accepted++;
    else problem = answer;
  }

  const refused = email.to.length - accepted;
  return {
    outcome:
      accepted > 0
        ? "sent"
        : problem !== null &&
            problem.status !== null &&
            problem.status !== 429 &&
            problem.status < 500
          ? "refused"
          : "failed",
    accepted,
    sender,
    status: problem?.status ?? status,
    error: problem
      ? `${refused} of ${email.to.length} not accepted: ${providerMessage(problem)}`
      : null,
  };
}

/** Resend's own words, without any email address in them. */
function providerMessage(answer: Answer): string {
  if (answer.status === null) return `no answer (${answer.text})`;
  let message = answer.text;
  try {
    const parsed: unknown = JSON.parse(answer.text);
    if (parsed !== null && typeof parsed === "object" && "message" in parsed)
      message = String(parsed.message);
  } catch {
    // Not JSON: keep the text.
  }
  return `HTTP ${answer.status} ${safeErrorMessage(message)}`.trim();
}
