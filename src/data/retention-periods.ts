/**
 * How long the website keeps each record, as the legal pages say it. The
 * database jobs do the deleting: src/lib/ci/__tests__/legal-pages.test.ts
 * holds each period equal to the migration that enforces it.
 */
export const RETENTION = {
  feedbackForm: "24 months",
  bookingClicks: "24 months",
  clickCode: "3 hours",
  requestCode: "2 days",
  aiRecord: "400 days",
  functionRecord: "30 days",
  pageSpeed: "90 days",
  securityReports: "30 days",
  unconfirmedSignUp: "30 days",
  confirmationLink: "7 days",
} as const;
