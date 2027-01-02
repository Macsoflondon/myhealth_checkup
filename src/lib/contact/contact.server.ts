import {
  BRAND_SENDER_NAME,
  sendEmail,
  SUPPORT_ADDRESS,
  type OutboundEmail,
  type SendOptions,
  type SendResult,
} from "../../../supabase/functions/_shared/email";
import { escapeHtml, type ContactInput } from "./contact.shared";
import { COMPANY_LINE } from "../../../supabase/functions/_shared/company";
import { REPLY_TIME } from "../../../supabase/functions/_shared/reply-time";

export interface ContactOutcome {
  /** The support mailbox's email was accepted. */
  delivered: boolean;
  /** So was the acknowledgement to the visitor. */
  acknowledged: boolean;
}

/** One line: a line break in a name or subject must not reach a header. */
const line = (value: string) => value.replace(/\s+/g, " ").trim();

function supportEmail(data: ContactInput, reference: string): OutboundEmail {
  const row = (label: string, value: string) =>
    `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>`;
  return {
    to: [SUPPORT_ADDRESS],
    subject: `[${reference}] Contact form: ${line(data.subject)}`,
    replyTo: data.email,
    html: [
      "<h2>New contact form message</h2>",
      row("Reference", reference),
      row("Received", new Date().toISOString()),
      row("Name", line(`${data.firstName} ${data.lastName}`)),
      row("Email", data.email),
      ...(data.phone ? [row("Phone", data.phone)] : []),
      row("Subject", line(data.subject)),
      `<p style="white-space:pre-wrap">${escapeHtml(data.message)}</p>`,
    ].join("\n"),
  };
}

/**
 * Carries no text the visitor typed, because it leaves from our address for
 * whatever address the form was given.
 */
const acknowledgement = (to: string, reference: string): OutboundEmail => ({
  to: [to],
  subject: `We have your message (reference ${reference})`,
  html: [
    "<p>Hello,</p>",
    `<p>Thank you for contacting YourHealth Checkup. Your reference is <strong>${reference}</strong>.</p>`,
    `<p>We reply ${REPLY_TIME}. YourHealth Checkup compares tests. It does not provide medical care or clinical advice.</p>`,
    `<p>${COMPANY_LINE}</p>`,
  ].join("\n"),
});

/**
 * Sends the message to the support mailbox, then the acknowledgement when it
 * is allowed. Nothing is stored, so "delivered" is true only when the email
 * service accepted the message. An acknowledgement that did not go never
 * turns a message we hold into a failure.
 */
export async function deliverContactMessage(
  apiKey: string,
  data: ContactInput,
  reference: string,
  acknowledge: boolean,
  deps: Pick<SendOptions, "fetchFn" | "wait"> = {},
): Promise<ContactOutcome> {
  const options: SendOptions = {
    apiKey,
    from: SUPPORT_ADDRESS,
    fromName: BRAND_SENDER_NAME,
    ...deps,
  };
  const report = (what: string, { outcome, error }: SendResult) => {
    if (outcome !== "sent")
      console.error(`[contact] ${what} ${outcome}: ${error}`);
  };
  const email = supportEmail(data, reference);
  let result = await sendEmail(email, options);
  // The visitor's address must not decide whether support gets the message.
  if (
    result.outcome === "refused" &&
    (result.status === 400 || result.status === 422)
  )
    result = await sendEmail({ ...email, replyTo: undefined }, options);
  report("message", result);
  if (result.outcome !== "sent")
    return { delivered: false, acknowledged: false };
  if (!acknowledge) return { delivered: true, acknowledged: false };
  const reply = await sendEmail(
    acknowledgement(data.email, reference),
    options,
  );
  report("acknowledgement", reply);
  return { delivered: true, acknowledged: reply.outcome === "sent" };
}
