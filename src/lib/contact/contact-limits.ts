import type { SharedRateOutcome } from "@/lib/server/shared-rate-limit";

/** Messages one visitor address may send per hour. */
export const CONTACT_VISITOR_HOURLY_LIMIT = 5;
/** Acknowledgement emails sent per hour across every visitor. */
export const CONTACT_ACK_HOURLY_CAP = 30;
/**
 * Messages sent to the support mailbox per hour across every visitor. One
 * caller can hold many networks, and without this a flood would fill the
 * mailbox and use up the email service's allowance, which alerts and admin
 * recovery share. Past it the visitor is given the address to write to.
 */
export const CONTACT_SEND_HOURLY_CAP = 30;
export const CONTACT_WINDOW_SECONDS = 3600;
export const CONTACT_VISITOR_ENDPOINT = "contact-form";
export const CONTACT_ACK_ENDPOINT = "contact-form-email-global";
export const CONTACT_SEND_ENDPOINT = "contact-form-support-global";
export const CONTACT_ACK_KEY = "all-callers";

export type ContactDelivery = {
  /** Send the message to the support inbox. */
  deliver: boolean;
  /** Also email the address the visitor typed. */
  acknowledge: boolean;
};

/**
 * The acknowledgement goes to an address the visitor typed, so it is sent
 * only while both counters answer "allowed". A counter that cannot be read
 * still lets the message reach support, without the acknowledgement.
 */
export function contactDelivery(
  visitor: SharedRateOutcome,
  acknowledgements: SharedRateOutcome | null,
): ContactDelivery {
  if (visitor === "limited") return { deliver: false, acknowledge: false };
  return {
    deliver: true,
    acknowledge: visitor === "allowed" && acknowledgements === "allowed",
  };
}
