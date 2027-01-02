/**
 * The one time the site promises for a reply from us. Owner's commitment,
 * 02/01/2027: it covers every reply, acknowledgement, investigation and
 * outcome. Pages, emails, the assistant and llms.txt all read it from here;
 * src/lib/ci/__tests__/reply-time.test.tsx fails for a time typed anywhere else.
 */
export const REPLY_TIME = "within 14 working days";

/**
 * The limit the law sets for a request about personal data. It is not ours to
 * change, and it stays beside the commitment above wherever such a request can
 * be made.
 */
export const DATA_REQUEST_LIMIT =
  "without undue delay and within one month of receiving it (UK GDPR Article 12)";

/**
 * The limit the law sets for acknowledging a complaint about how we handle
 * personal data (Data Protection Act 2018, section 164A).
 */
export const DATA_COMPLAINT_LIMIT = "within 30 days of receiving it";

/**
 * llms.txt with its complaints line brought up to date. The /llms.txt route
 * answers with this, and reply-time.test.tsx keeps the line in
 * src/discovery/llms.txt the same.
 */
export function withReplyTimeLine(llms: string): string {
  return llms.replace(
    /^- \[Feedback and complaints\].*$/m,
    `- [Feedback and complaints](/complaints): Submit feedback or a formal complaint. We reply ${REPLY_TIME}.`,
  );
}
