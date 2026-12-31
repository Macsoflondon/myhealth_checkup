import { z } from "zod";

export const SUPPORT_INBOX = "support@myhealthcheckup.co.uk";

/** What a visitor reads when a message did not go. One sentence each. */
export const CONTACT_NOT_SENT = `We could not send your message, so please email it to ${SUPPORT_INBOX}.`;
export const CONTACT_LIMITED = `You have sent several messages in the last hour, so please email ${SUPPORT_INBOX} or try again later.`;
export const CONTACT_REFUSED = `We could not accept this form, so please check each field or email ${SUPPORT_INBOX}.`;

/** How soon we aim to reply: the page and the acknowledgement both say it. */
export const CONTACT_REPLY_TIME = "2 business days";

/**
 * A name as people write it, in any script: letters, combining marks, spaces,
 * straight and curly apostrophes, hyphens and full stops, with at least one
 * letter. Digits, angle brackets and control characters are refused.
 */
const NAME = /^(?=.*\p{L})[\p{L}\p{M}\p{Zs}'\u2018\u2019.\u2010\u2011-]+$/u;

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be 100 characters or fewer`)
    .regex(NAME, `${label} contains invalid characters`);

/** What the contact form accepts. The page and the server use this one rule. */
export const contactFormSchema = z.object({
  firstName: personName("First name"),
  lastName: personName("Last name"),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address")
    .max(254, "Email must be 254 characters or fewer"),
  phone: z
    .string()
    .trim()
    .max(20, "Phone number must be 20 characters or fewer")
    .regex(/^[\d\s+()-]*$/, "Phone number contains invalid characters")
    .optional()
    .or(z.literal("")),
  subject: z
    .string()
    .trim()
    .min(1, "Subject is required")
    .max(200, "Subject must be 200 characters or fewer"),
  message: z
    .string()
    .trim()
    .min(10, "Message must be at least 10 characters")
    .max(2000, "Message must be 2,000 characters or fewer"),
});

export type ContactFormData = z.infer<typeof contactFormSchema>;

export const contactInputSchema = contactFormSchema.extend({
  /** Honeypot — must stay empty for genuine submissions. */
  hp: z.string().max(200).optional().or(z.literal("")),
});

export type ContactInput = z.infer<typeof contactInputSchema>;

export const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] ?? c,
  );

export const buildContactReference = (): string =>
  `MHC-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
