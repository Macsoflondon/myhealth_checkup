// Sends one alert and reports what really happened to it. The sending itself
// (time limit, one retry, the test address for a domain that is not verified)
// is the shared sender's, so every email the functions send follows one rule.
import {
  RESEND_TEST_SENDER,
  sendEmail,
  type SendOptions as EmailOptions,
  type SendResult,
} from "../_shared/email.ts";

export { RESEND_TEST_SENDER, type SendResult };

export interface AlertEmail {
  to: readonly string[];
  subject: string;
  html: string;
}

export type SendOptions = Omit<EmailOptions, "fromName">;

/** One email per recipient, from "MHC Alerts". */
export function sendAlertEmail(
  email: AlertEmail,
  options: SendOptions,
): Promise<SendResult> {
  return sendEmail(email, { ...options, fromName: "MHC Alerts" });
}
