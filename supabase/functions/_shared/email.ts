// The one sender for every email the functions send: alerts, the admin
// recovery token, complaints and the newsletter confirmation. It goes through
// Resend and reports what really happened to the email.
//
// The sender tries the address it is given first. Resend refuses an address
// on a domain that is not verified with "domain is not verified". Only then
// does it try Resend's own test address, which Resend delivers to the owner of
// the Resend account and to nobody else. So the day myhealthcheckup.co.uk is
// verified in Resend, every email leaves from it with no change here.
//
// The site's contact form uses it too, so it names no runtime.
// fetch and the wait are passed in, so the tests need no network.
import { safeErrorMessage } from "./safe-error.ts";

const RESEND_URL = "https://api.resend.com/emails";
/**
 * Resend's own address. Until a sending domain is verified, Resend refuses
 * every other sender, and it delivers email from this one only to the address
 * that owns the Resend account.
 */
export const RESEND_TEST_SENDER = "onboarding@resend.dev";
/** The address email to people and to our own mailbox leaves from. */
export const SUPPORT_ADDRESS = "support@myhealthcheckup.co.uk";
/** The name shown beside it. */
export const BRAND_SENDER_NAME = "YourHealth Checkup";
/** The name on emails to our own administrators about the platform. */
export const ALERT_SENDER_NAME = `${BRAND_SENDER_NAME} alerts`;
const TIMEOUT_MS = 15_000;
const RETRY_WAIT_MS = 2_000;

export interface OutboundEmail {
  to: readonly string[];
  subject: string;
  /** At least one of html and text. */
  html?: string;
  text?: string;
  /** Where a reply goes, when not to the sender. */
  replyTo?: string;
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
  /** The address to send from, tried first. */
  from: string;
  /** The name shown beside the address. */
  fromName: string;
  fetchFn?: typeof fetch;
  wait?: (ms: number) => Promise<unknown>;
}

/**
 * One email per recipient, so nobody sees another recipient's address and one
 * refused address does not cost the others their email. Each request has a
 * time limit. A 429, a 5xx or a lost connection is tried once more.
 */
export async function sendEmail(
  email: OutboundEmail,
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
          from: `${options.fromName} <${from}>`,
          to: [to],
          subject: email.subject,
          ...(email.html === undefined ? {} : { html: email.html }),
          ...(email.text === undefined ? {} : { text: email.text }),
          ...(email.replyTo === undefined ? {} : { reply_to: email.replyTo }),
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

/**
 * Why an email that was not sent did not go, as the end of a sentence for an
 * admin: "The email was not sent: <this>." Names no address.
 */
export function whyNotSent(result: SendResult): string {
  if (result.outcome === "sent") return "it was sent";
  // The test address was tried, so the domain was refused as not verified.
  if (result.sender === RESEND_TEST_SENDER && result.status === 403)
    return "the sending domain is not verified in Resend, which then accepts email only for the address that owns the Resend account";
  if (result.status === null) return "the email service did not answer";
  if (result.status === 429)
    return "the email service is over its sending limit (HTTP 429)";
  if (result.status >= 500)
    return `the email service has a fault (HTTP ${result.status})`;
  return `the email service refused it (HTTP ${result.status})`;
}
