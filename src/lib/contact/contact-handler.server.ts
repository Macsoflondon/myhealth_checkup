import { sharedRateLimit } from "@/lib/server/shared-rate-limit";
import {
  CONTACT_ACK_ENDPOINT,
  CONTACT_ACK_HOURLY_CAP,
  CONTACT_ACK_KEY,
  CONTACT_VISITOR_ENDPOINT,
  CONTACT_VISITOR_HOURLY_LIMIT,
  CONTACT_WINDOW_SECONDS,
  contactDelivery,
} from "./contact-limits";
import { deliverContactMessage } from "./contact.server";
import {
  buildContactReference,
  CONTACT_LIMITED,
  CONTACT_NOT_SENT,
  type ContactInput,
} from "./contact.shared";

export type ContactReceipt = {
  ok: true;
  reference: string;
  /** True only when the acknowledgement email was accepted. */
  acknowledged: boolean;
};

/**
 * Sends the message to the support mailbox and acknowledges the sender. We
 * keep no copy, so a message the email service did not accept is an error the
 * visitor reads, with the address to write to.
 */
export async function handleContactMessage(
  data: ContactInput,
  request: Request,
): Promise<ContactReceipt> {
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) {
    console.error("[contact] RESEND_API_KEY missing");
    throw new Error(CONTACT_NOT_SENT);
  }

  const visitor = await sharedRateLimit(request, {
    endpoint: CONTACT_VISITOR_ENDPOINT,
    limit: CONTACT_VISITOR_HOURLY_LIMIT,
    windowSeconds: CONTACT_WINDOW_SECONDS,
  });
  // The wider cap is only spent by a visitor within their own limit.
  const acknowledgements =
    visitor === "allowed"
      ? await sharedRateLimit(request, {
          endpoint: CONTACT_ACK_ENDPOINT,
          limit: CONTACT_ACK_HOURLY_CAP,
          windowSeconds: CONTACT_WINDOW_SECONDS,
          clientKey: CONTACT_ACK_KEY,
        })
      : null;
  const plan = contactDelivery(visitor, acknowledgements);
  if (!plan.deliver) throw new Error(CONTACT_LIMITED);
  if (!plan.acknowledge)
    console.warn("[contact] acknowledgement skipped: limit or counter");

  const reference = buildContactReference();
  const { delivered, acknowledged } = await deliverContactMessage(
    apiKey,
    data,
    reference,
    plan.acknowledge,
  );
  if (!delivered) throw new Error(CONTACT_NOT_SENT);
  return { ok: true, reference, acknowledged };
}
