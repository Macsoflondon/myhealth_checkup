import { z } from "zod";

export const SUPPORT_INBOX = "support@myhealthcheckup.co.uk";

/** What a visitor reads when a message did not go. One sentence each. */
export const CONTACT_NOT_SENT = `We could not send your message, so please email it to ${SUPPORT_INBOX}.`;
export const CONTACT_LIMITED = `You have sent several messages in the last hour, so please email ${SUPPORT_INBOX} or try again later.`;
export const CONTACT_REFUSED = `We could not accept this form, so please check each field or email ${SUPPORT_INBOX}.`;

export const contactInputSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(10).max(2000),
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
