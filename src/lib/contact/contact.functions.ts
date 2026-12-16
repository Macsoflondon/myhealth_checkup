import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  CONTACT_ACK_ENDPOINT,
  CONTACT_ACK_HOURLY_CAP,
  CONTACT_ACK_KEY,
  CONTACT_VISITOR_ENDPOINT,
  CONTACT_VISITOR_HOURLY_LIMIT,
  CONTACT_WINDOW_SECONDS,
  contactDelivery,
} from "./contact-limits";
import {
  contactInputSchema,
  buildContactReference,
  SUPPORT_INBOX,
} from "./contact.shared";

/**
 * Delivers a contact-form message to the support inbox and acknowledges the
 * sender. Throws on delivery failure so the UI can surface a real error.
 */
export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => contactInputSchema.parse(data))
  .handler(async ({ data }): Promise<{ ok: true; reference: string }> => {
    const reference = buildContactReference();

    // Silently accept bot submissions without delivering them.
    if (data.hp && data.hp.length > 0) {
      return { ok: true, reference };
    }

    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) {
      console.error("[contact] RESEND_API_KEY missing");
      throw new Error(
        `Our message service is temporarily unavailable. Please email ${SUPPORT_INBOX}.`,
      );
    }

    const { sharedRateLimit } = await import("@/lib/server/shared-rate-limit");
    const request = getRequest();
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
    if (!plan.deliver) {
      throw new Error(
        `You have sent several messages in the last hour. Please try again later or email ${SUPPORT_INBOX}.`,
      );
    }
    if (!plan.acknowledge) {
      console.warn("[contact] acknowledgement skipped: limit or counter");
    }

    try {
      const { deliverContactMessage } = await import("./contact.server");
      await deliverContactMessage(apiKey, data, reference, plan.acknowledge);
    } catch (error) {
      console.error("[contact] delivery failed", error);
      throw new Error(
        `We could not send your message. Please try again or email ${SUPPORT_INBOX}.`,
      );
    }

    return { ok: true, reference };
  });
