import type { ReactNode } from "react";
import { Link } from "@/lib/router-compat";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SCORE_CHECKS } from "@/lib/legal/site-statements";
import { REPLY_TIME } from "../../../supabase/functions/_shared/reply-time";
import {
  MAX_SCORE_AGE_DAYS,
  REVIEW_PLATFORMS,
  SCORE_CHECK_HOURS,
} from "../../../supabase/functions/_shared/review-scores";

const platforms = new Intl.ListFormat("en-GB", { type: "disjunction" }).format(
  Object.values(REVIEW_PLATFORMS).map(({ name }) => name),
);

const LINK =
  "font-medium text-primary underline underline-offset-2 hover:no-underline";

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <Card>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-3">{children}</CardContent>
  </Card>
);

/**
 * /review-scores-policy. The CMA's guidance on fake reviews (CMA208, 8.5 and
 * 8.9) asks anyone who shows review scores for a published policy. Each rule
 * here is one that refresh-trustpilot-ratings, provider_ratings or
 * ProviderRatingBadge applies: change them together.
 */
export const ReviewScoresPolicy = () => (
  <div className="container mx-auto max-w-4xl space-y-6 px-4 py-8">
    <p className="text-center text-sm text-muted-foreground">
      <strong>Last updated:</strong> 2 January 2027
    </p>

    <Section title="What we show">
      <p>
        We publish no customer reviews of our own. Some providers state an
        overall review score on their own website. We may show that score beside
        the provider’s name, with:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>the review platform the provider names: {platforms}</li>
        <li>the number of reviews, when the provider states it</li>
        <li>a link to the provider’s page that states the score</li>
        <li>a link to the provider’s listing on the review platform</li>
        <li>the date we last read the score on the provider’s page.</li>
      </ul>
      <p>
        A provider with no score beside its name has none that we can show. That
        says nothing about its quality.
      </p>
    </Section>

    <Section title="What we check">
      <p>
        Where we know that a provider states a score, we read that page of its
        website about every {SCORE_CHECK_HOURS} hours, when the website allows
        it. We take a score only when it is between 1 and 5 and the page gives
        one score for the platform.
      </p>
      <p>{SCORE_CHECKS}</p>
    </Section>

    <Section title="When we hide a score">
      <ul className="list-disc space-y-1 pl-6">
        <li>
          If the page no longer links to the listing beside the score, we hide
          the score at that check.
        </li>
        <li>
          If we cannot read the page, or it has changed so that we cannot find
          one clear score, we do not guess. The last score we read stays with
          its date while we keep checking.
        </li>
        <li>
          After {MAX_SCORE_AGE_DAYS} days without a successful check, we hide
          the score.
        </li>
        <li>
          If we receive a credible report that a score is wrong, we hide it
          while we investigate.
        </li>
      </ul>
    </Section>

    <Section title="How scores affect our results">
      <p>
        They do not. A score never changes the order of results, and you cannot
        sort or filter by it. Each platform collects reviews and works out its
        score in its own way, so scores from different platforms are not
        comparable.{" "}
        <Link to="/how-we-rank" className={LINK}>
          See how we order results
        </Link>
        .
      </p>
    </Section>

    <Section title="Fake and incentivised reviews">
      <p>
        We prohibit fake reviews, and reviews that hide that someone was paid or
        rewarded for them. We do not write, collect or commission reviews, and
        we offer no money, discount or other reward for them.
      </p>
    </Section>

    <Section title="Report a score that looks wrong">
      <p>
        Email{" "}
        <a href="mailto:support@myhealthcheckup.co.uk" className={LINK}>
          support@myhealthcheckup.co.uk
        </a>{" "}
        with the provider’s name and what looks wrong. You can also report a
        score that you think rests on fake reviews. We reply {REPLY_TIME}. If
        the report is credible, we remove the score while we investigate, and
        put it back only if it proves to be right.
      </p>
    </Section>
  </div>
);
