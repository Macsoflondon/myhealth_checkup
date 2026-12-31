/**
 * How long a complaint takes, for every page and email that says so. The one
 * copy: /complaints, /fair-trading and the emails each typed their own, and
 * /fair-trading said "acknowledged within 10 working days".
 * src/lib/ci/__tests__/complaint-times.test.ts refuses a second copy.
 */
export const COMPLAINT_TIMES = {
  acknowledge: "2 business days",
  answer: "10 business days",
  final: "30 calendar days",
} as const;
