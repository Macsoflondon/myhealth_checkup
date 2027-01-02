// The review scores policy may only say what the site does. Its numbers come
// from review-scores.ts; these tests compare that file with the schedule and the
// read rule the database really runs.
import { readdirSync, readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  MAX_SCORE_AGE_DAYS,
  REVIEW_PLATFORMS,
  SCORE_CHECK_HOURS,
} from "../../../../supabase/functions/_shared/review-scores";
import { REPLY_TIME } from "../../../../supabase/functions/_shared/reply-time";
import FairTradingPolicy from "@/components/compliance/FairTradingPolicy";
import HowWeRank from "@/components/compliance/HowWeRank";
import { ReviewScoresPolicy } from "@/components/compliance/ReviewScoresPolicy";
import Footer from "@/components/layout/Footer";
import { SCORE_CHECKS } from "@/lib/legal/site-statements";
import LegalPage from "@/pages/LegalPage";

const nothing = vi.hoisted(() => () => null);
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("react-helmet-async", () => ({ Helmet: nothing }));
vi.mock("@/components/layout/Header", () => ({ default: nothing }));

const textOf = (Page: ComponentType): string => {
  const { container, unmount } = render(<Page />);
  const text = (container.textContent ?? "").replace(/\s+/g, " ");
  unmount();
  return text;
};
/** SQL that runs: a rollback in the comments is not the live rule. */
const migrations = readdirSync("supabase/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) =>
    readFileSync(`supabase/migrations/${file}`, "utf8").replace(/--.*$/gm, ""),
  )
  .join("\n");
const last = (pattern: RegExp): string | undefined =>
  [...migrations.matchAll(pattern)].at(-1)?.[1];

describe("the review scores policy", () => {
  const policy = textOf(ReviewScoresPolicy);

  it("gives the interval of the scheduled check", () => {
    const schedule = last(
      /cron\.schedule\(\s*'refresh-provider-ratings',\s*'([^']+)'/g,
    );
    expect(schedule).toMatch(
      new RegExp(`^\\d+ \\*/${SCORE_CHECK_HOURS} \\* \\* \\*$`),
    );
    expect(policy).toContain(`about every ${SCORE_CHECK_HOURS} hours`);
  });

  it("gives the age limit of the public read rule", () => {
    const rule = last(
      /create policy "Public can read provider-stated ratings"([\s\S]*?);/g,
    );
    expect(rule).toContain(`interval '${MAX_SCORE_AGE_DAYS} days'`);
    expect(policy).toContain(
      `After ${MAX_SCORE_AGE_DAYS} days without a successful check`,
    );
  });

  it("holds the listing addresses the drafted database rule accepts", () => {
    const sql = readFileSync(
      "docs/access-rules-review-2027-01-02-review-listings.sql",
      "utf8",
    );
    for (const [platform, { listing }] of Object.entries(REVIEW_PLATFORMS))
      expect(sql).toContain(
        `when '${platform}' then '${listing.source.replaceAll("\\/", "/")}'`,
      );
  });

  it("names every platform, what is checked and the shared reply time", () => {
    for (const { name } of Object.values(REVIEW_PLATFORMS))
      expect(policy).toContain(name);
    expect(policy).toContain(SCORE_CHECKS);
    expect(policy).toContain(`We reply ${REPLY_TIME}.`);
    expect(policy).toContain("We prohibit fake reviews");
  });

  it("has no other number of hours or days than the code's", () => {
    const numbers = [...policy.matchAll(/(\d+) (hours|days)\b/g)].map(
      ([words]) => words,
    );
    expect(new Set(numbers)).toEqual(
      new Set([`${SCORE_CHECK_HOURS} hours`, `${MAX_SCORE_AGE_DAYS} days`]),
    );
  });

  it("is linked from the footer, the legal hub, how we rank and fair trading", () => {
    for (const Page of [Footer, LegalPage, HowWeRank, FairTradingPolicy]) {
      const { container, unmount } = render(<Page />);
      expect(
        container.querySelector('a[href="/review-scores-policy"]'),
      ).not.toBeNull();
      unmount();
    }
  });

  it("agrees with how we rank and fair trading on what is checked", () => {
    for (const Page of [HowWeRank, FairTradingPolicy]) {
      const text = textOf(Page);
      expect(text).toContain(SCORE_CHECKS);
      expect(text).not.toMatch(/do not verify the score/i);
    }
    expect(textOf(HowWeRank)).toContain(
      `Checked about every ${SCORE_CHECK_HOURS} hours and hidden after ${MAX_SCORE_AGE_DAYS} days`,
    );
  });
});
