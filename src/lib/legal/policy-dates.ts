/**
 * The dates each policy shows, one entry per page. `reviewed` changes only when
 * the owner has read the whole page again; the next review is due a year later
 * and policy-pages.test.tsx fails once that day has passed. The modern slavery
 * statement has no entry until the owner confirms its review.
 */
interface PolicyDate {
  /** The day this version, or for an unchanged policy its first version, took effect. */
  readonly effective?: string;
  readonly updated: string;
  readonly reviewed: string;
}

export const POLICY_DATES = {
  privacy: {
    effective: "2027-01-02",
    updated: "2027-01-02",
    reviewed: "2027-01-02",
  },
  cookies: {
    effective: "2027-01-02",
    updated: "2027-01-02",
    reviewed: "2027-01-02",
  },
  terms: {
    effective: "2027-01-02",
    updated: "2027-01-02",
    reviewed: "2027-01-02",
  },
  fairTrading: {
    effective: "2027-01-02",
    updated: "2027-01-02",
    reviewed: "2027-01-02",
  },
  affiliateDisclosure: {
    effective: "2025-08-01",
    updated: "2027-01-02",
    reviewed: "2027-01-02",
  },
  reviewScores: { updated: "2027-01-02", reviewed: "2027-01-02" },
} as const satisfies Record<string, PolicyDate>;

export type PolicyId = keyof typeof POLICY_DATES;

/** One year after the last review, as YYYY-MM-DD. */
export const nextReviewDue = (id: PolicyId): string => {
  const [year, ...rest] = POLICY_DATES[id].reviewed.split("-");
  return [Number(year) + 1, ...rest].join("-");
};

/** YYYY-MM-DD as DD/MM/YYYY. */
export const ukDate = (iso: string): string =>
  iso.split("-").reverse().join("/");
