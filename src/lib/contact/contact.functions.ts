import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  CONTACT_ACK_ENDPOINT,
  CONTACT_ACK_HOURLY_CAP,
  CONTACT_ACK_KEY,
  CONTACT_SEND_ENDPOINT,
  CONTACT_SEND_HOURLY_CAP,
  CONTACT_VISITOR_ENDPOINT,
  CONTACT_VISITOR_HOURLY_LIMIT,
  CONTACT_WINDOW_SECONDS,
  contactDelivery,
} from "./contact-limits";
import {
  buildContactReference,
  CONTACT_LIMITED,
  CONTACT_NOT_SENT,
  CONTACT_REFUSED,
  contactInputSchema,
  type ContactInput,
} from "./contact.shared";

export type ContactReceipt = {
  ok: true;
  reference: string;
  /** True only when the acknowledgement email was accepted. */
  acknowledged: boolean;
};

/** The form's fields, or one sentence. Never the list of failed rules. */
export function readContactInput(data: unknown): ContactInput {
  const parsed = contactInputSchema.safeParse(data);
  // A filled hidden field is a robot. It is told the form was refused: the
  // answer never claims a message was sent when none was.
  if (!parsed.success || parsed.data.hp) throw new Error(CONTACT_REFUSED);
  return parsed.data;
}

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

  const { sharedRateLimit } = await import("@/lib/server/shared-rate-limit");
  const visitor = await sharedRateLimit(request, {
    endpoint: CONTACT_VISITOR_ENDPOINT,
    limit: CONTACT_VISITOR_HOURLY_LIMIT,
    windowSeconds: CONTACT_WINDOW_SECONDS,
  });
  // Like the visitor's own limit, a cap that cannot be read lets the message on.
  const support =
    visitor === "limited"
      ? null
      : await sharedRateLimit(request, {
          endpoint: CONTACT_SEND_ENDPOINT,
          limit: CONTACT_SEND_HOURLY_CAP,
          windowSeconds: CONTACT_WINDOW_SECONDS,
          clientKey: CONTACT_ACK_KEY,
        });
  if (support === "limited") {
    console.warn("[contact] the hourly cap on messages to support is reached");
    throw new Error(CONTACT_NOT_SENT);
  }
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
  const { deliverContactMessage } = await import("./contact.server");
  const { delivered, acknowledged } = await deliverContactMessage(
    apiKey,
    data,
    reference,
    plan.acknowledge,
  );
  if (!delivered) throw new Error(CONTACT_NOT_SENT);
  return { ok: true, reference, acknowledged };
}

export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator(readContactInput)
  .handler(({ data }) => handleContactMessage(data, getRequest()));
