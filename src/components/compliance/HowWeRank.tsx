import React from "react";
import { Link } from "@/lib/router-compat";
import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import { providers } from "@/constants/providers";
import {
  BEST_SELLER_PROVIDERS,
  BEST_SELLERS_PER_PROVIDER,
  CATEGORY_SORTS,
  DEFAULT_CATEGORY_SORT,
  DEFAULT_MEDICHECKS_SORT,
  DEFAULT_SEARCH_SORT,
  DEFAULT_TABLE_SORT,
  GROUPED_SORTS,
  labelOf,
  MEDICHECKS_SORTS,
  SEARCH_SORTS,
  TABLE_SORTS,
} from "@/lib/listing-order";
import {
  CONSUMER_GUIDANCE_AIM,
  SCORE_CHECKS,
} from "@/lib/legal/site-statements";
import { REPLY_TIME } from "../../../supabase/functions/_shared/reply-time";
import {
  MAX_SCORE_AGE_DAYS,
  SCORE_CHECK_HOURS,
} from "../../../supabase/functions/_shared/review-scores";
import {
  ListOrdered,
  RefreshCw,
  ShieldCheck,
  Scale,
  AlertTriangle,
  FileSearch,
  Stethoscope,
} from "lucide-react";

/**
 * /how-we-rank
 *
 * YMYL requirement: ranking criteria, inclusion criteria, update cadence,
 * conflict-of-interest policy and limitations. Static content so it stays
 * fully crawlable in the SSR/prerender shell.
 */

type Item = {
  readonly icon: React.ComponentType<{ className?: string }>;
  readonly title: string;
  readonly body: string;
};

interface Surface {
  readonly id: string;
  readonly title: string;
  /** The order before a visitor changes anything. */
  readonly standard: string;
  /** What the sort control offers. Empty when the list has none. */
  readonly choices: readonly string[];
  readonly detail: string;
}

const labels = (list: readonly { readonly label: string }[]) =>
  list.map(({ label }) => label);

/**
 * Every public list, its default order and its sort options. The options and
 * defaults come from listing-order.ts, which the controls read too;
 * how-we-rank.test.tsx compares this page with the rendered controls.
 */
const SURFACES: readonly Surface[] = [
  {
    id: "category",
    title: "Category pages, all tests, home kits and most popular tests",
    standard: labelOf(CATEGORY_SORTS, DEFAULT_CATEGORY_SORT),
    choices: labels(CATEGORY_SORTS),
    detail:
      "In the standard order, tests labelled Most popular come first. On category pages and the all tests page the rest follow by the provider’s test price, lowest first, before any collection fee. Category pages put add-on tests last, and a test its provider shows as sold out after the tests you can buy. The home kits page lists the rest from A to Z, and the most popular page lists them in no set order.",
  },
  {
    id: "grouped",
    title: "Category pages with a table of test types",
    standard: "Most providers first",
    choices: labels(GROUPED_SORTS),
    detail:
      "Some categories, such as thyroid and hormones, group similar test names in a table. The type sold by the most providers comes first. Inside each type, the lowest price comes first. Select a column heading to change the order.",
  },
  {
    id: "compare",
    title: "Compare page",
    standard: "Price, lowest first",
    choices: [],
    detail:
      "This is the order for a category on the compare page. A search there lists the closest matches first, as the search page does. A test its provider shows as sold out comes last. With neither, the page shows up to eight general health tests: those labelled Most popular first, then, if there are fewer than four, the lowest test prices with no more than two tests from one provider.",
  },
  {
    id: "table",
    title: "Side-by-side comparison",
    standard: labelOf(TABLE_SORTS, DEFAULT_TABLE_SORT),
    choices: labels(TABLE_SORTS),
    detail:
      "The table shows one test from each provider. In every order a test that is not available or sold out comes last.",
  },
  {
    id: "search",
    title: "Search page",
    standard: labelOf(SEARCH_SORTS, DEFAULT_SEARCH_SORT),
    choices: labels(SEARCH_SORTS),
    detail:
      "Best match lists first the providers and tests named for your words, then the tests that list them among what they measure, then the tests that mention them. In each group tests come before add-on tests and the lowest price comes first. The two price orders list every match by price. A test its provider shows as sold out comes last.",
  },
  {
    id: "test-page",
    title: "Price tables on test pages and guides",
    standard: "Price, lowest first",
    choices: [],
    detail:
      "The tables on the blood tests page leave out prices that do not cover the blood draw, and name the provider under the table.",
  },
  {
    id: "provider",
    title: "Provider pages",
    standard: "Most popular first",
    choices: [],
    detail:
      "These pages list one provider’s tests. Its best sellers come first where it publishes a list, the rest follow in no set order and add-on tests come last.",
  },
  {
    id: "medichecks",
    title: "Medichecks men’s health page",
    standard: labelOf(MEDICHECKS_SORTS, DEFAULT_MEDICHECKS_SORT),
    choices: labels(MEDICHECKS_SORTS),
    detail: "This page lists tests from Medichecks only.",
  },
  {
    id: "homepage",
    title: "Homepage",
    standard: "One test from each provider",
    choices: [],
    detail:
      "The provider order is fixed by hand and is not a ranking. We show a best seller where the provider publishes a list, and otherwise the first test by name. The comparison boxes put the lowest price first.",
  },
  {
    id: "finder",
    title: "Test finder",
    standard: "Closest match to your answers",
    choices: [],
    detail:
      "Fixed rules score how much of your request each test covers. Tests with the same score are ordered by price with the sample taken. AI then picks up to three from that shortlist, or the rules do when AI is not available.",
  },
];

const bestSellerNames = new Intl.ListFormat("en-GB").format(
  BEST_SELLER_PROVIDERS.map(({ name }) => name),
);

// The four listing rules. The owner confirmed on 02/01/2027 that every listed
// provider meets them, and that a provider with no laboratory or clinic of its
// own meets the first through the one it contracts. The paragraph under the
// list says what the site shows from the public registers.
const INCLUSION: readonly string[] = [
  "Samples processed in a UKAS-accredited ISO 15189 laboratory, or for clinic-based services, a CQC-registered facility.",
  "Lawful UK operation, complying with UK GDPR, the Data Protection Act 2018 and applicable MHRA guidance.",
  "Transparent pricing, published sample-collection methods and a documented complaints and results-query process.",
  "A clinically interpretable result, such as a doctor-reviewed report, GP-friendly PDF or biomarker reference ranges.",
];

const CADENCE: readonly Item[] = [
  {
    icon: RefreshCw,
    title: "Prices and availability",
    body: "Refreshed automatically from provider websites about every 6 hours.",
  },
  {
    icon: ListOrdered,
    title: "Most popular labels",
    body: "Read once a day from the best-seller lists that providers publish on their own websites.",
  },
  {
    icon: FileSearch,
    title: "Review scores",
    body: `The overall score a provider states on its own website, with the review platform it names there. Checked about every ${SCORE_CHECK_HOURS} hours and hidden after ${MAX_SCORE_AGE_DAYS} days without a successful check. ${SCORE_CHECKS} A score never affects how results are ordered, and scores from different platforms are not comparable.`,
  },
  {
    icon: FileSearch,
    title: "Provider profiles",
    body: "Accreditation, contact details and services re-checked at least quarterly, and on any detected change. Where a provider's page shows a UKAS or CQC entry, it gives the date we last checked that entry against the public register.",
  },
  {
    icon: Stethoscope,
    title: "Clinical explainers",
    body: "Biomarker library reviewed annually by our clinical reviewer, or sooner when UK guidance changes.",
  },
  {
    icon: Scale,
    title: "Regulatory pages",
    body: "This page, privacy and terms reviewed at least annually and version-controlled in our codebase.",
  },
];

const INDEPENDENCE: readonly Item[] = [
  {
    icon: Scale,
    title: "No pay-to-rank",
    body: "No provider can pay for a higher place in a list. Affiliate status, commission and clicks on booking links play no part in any order.",
  },
  {
    icon: ShieldCheck,
    title: "No editorial gifts",
    body: "Our clinical reviewer receives no payment, equity, free testing or in-kind benefit from any listed provider.",
  },
  {
    icon: Scale,
    title: "The same rules for every provider",
    body: "Every provider is listed by the same rules. In price order the lower price comes first. In the Most popular order a best seller comes first, even when another provider’s test costs less.",
  },
  {
    icon: FileSearch,
    title: "No sponsored places",
    body: "No list on this site has a sponsored or promoted entry. The homepage also has a Featured Partner section, which shows one provider’s tests. We choose that provider by hand, it does not pay for the section, and the section plays no part in the order of any list.",
  },
];

const SectionHeading = ({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
}) => (
  <header className="mb-8 max-w-2xl">
    <p className="font-heading text-xs font-bold uppercase tracking-[0.22em] text-[#22c0d4]">
      {eyebrow}
    </p>
    <h2 className="mt-2 type-section-title text-[#081129]">{title}</h2>
    {intro ? (
      <p className="mt-3 text-sm sm:text-base leading-relaxed text-muted-foreground">
        {intro}
      </p>
    ) : null}
  </header>
);

const TileGrid = ({ items }: { items: readonly Item[] }) => (
  <div className="grid gap-4 sm:grid-cols-2">
    {items.map(({ icon: Icon, title, body }) => (
      <div
        key={title}
        className="rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-[#22c0d4]/60"
      >
        <span className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#22c0d4]/10">
          <Icon className="h-4 w-4 text-[#0e7490]" />
        </span>
        <h3 className="type-card-title text-[#081129]">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {body}
        </p>
      </div>
    ))}
  </div>
);

/** Date of the last clinical review of this page. Update when re-reviewed. */
const LAST_REVIEWED = "October 2026";
/** Date the wording last changed. Not a clinical review. */
const TEXT_UPDATED = "02/01/2027";

const HowWeRank = () => {
  return (
    <article className="container mx-auto max-w-5xl px-4 sm:px-6 py-12 sm:py-16">
      {/* Intro */}
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-base sm:text-lg leading-relaxed text-muted-foreground">
          YourHealth Checkup is an independent UK comparison platform for
          private diagnostic tests. This page explains how we choose providers,
          how we order results, and whether any provider pays us.
        </p>
        <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-muted-foreground">
          <ShieldCheck
            className="h-3.5 w-3.5 text-[#0e7490]"
            aria-hidden="true"
          />
          <span>Last reviewed {LAST_REVIEWED}</span>
          <span aria-hidden="true">·</span>
          <Link
            to="/about/medical-review"
            className="font-semibold text-[#0e7490] underline underline-offset-2"
          >
            Reviewed by Nathanial Smith, Registered Healthcare Professional
            (HCPC reg. PA43353)
          </Link>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Text updated {TEXT_UPDATED}. The clinical review above was of the
          earlier wording.
        </p>
      </div>

      <div className="mt-14 space-y-16">
        {/* Ranking */}
        <section>
          <SectionHeading
            eyebrow="Ranking"
            title="How results are ordered"
            intro="Each list has its own standard order. You can change it where the page has a sort control. No order is a recommendation, and the cheapest test is not necessarily the right test for you."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {SURFACES.map(({ id, title, standard, choices, detail }) => (
              <div
                key={id}
                data-surface={id}
                className="rounded-2xl border border-slate-200 bg-white p-5"
              >
                <h3 className="type-card-title text-[#081129]">{title}</h3>
                <p className="mt-2 text-sm text-[#081129]">
                  Standard order:{" "}
                  <strong data-standard-order>{standard}</strong>
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {detail}
                </p>
                {choices.length > 0 ? (
                  <>
                    <p className="mt-3 text-sm font-semibold text-[#081129]">
                      You can sort by:
                    </p>
                    <ul className="mt-1 list-disc pl-5 text-sm leading-relaxed text-muted-foreground">
                      {choices.map((choice) => (
                        <li key={choice}>{choice}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">
                    There is no sort control.
                  </p>
                )}
              </div>
            ))}
          </div>

          <h3 className="mt-10 type-card-title text-[#081129]">
            What Most popular means
          </h3>
          <div className="mt-2 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
            <p>
              The provider lists the test among its own best sellers. We read
              those lists once a day from the provider’s website, and label up
              to {BEST_SELLERS_PER_PROVIDER} tests from each. We do not measure
              sales ourselves, and we do not check the provider’s list.
            </p>
            <p>
              We read a list from {BEST_SELLER_PROVIDERS.length} of the{" "}
              {providers.length} providers we compare: {bestSellerNames}. Only
              their tests can carry the label, so in the Most popular order they
              can appear above a cheaper test from another provider. Choose a
              price order to compare every provider on price.
            </p>
            <p>
              Commission, affiliate status, clicks on booking links and review
              scores do not feed the label.
            </p>
          </div>

          <h3 className="mt-10 type-card-title text-[#081129]">
            What the price includes
          </h3>
          <div className="mt-2 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
            <p>
              When you sort by price, we use the price shown for the test. It is
              the provider’s test price, plus the collection fee for the
              cheapest way of giving your sample, plus a clinical review fee if
              the provider makes the review compulsory. The card names the way
              of giving your sample that the price covers.
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                If the cheapest way is to arrange your own blood draw, the price
                does not cover the blood draw. The card says so.
              </li>
              <li>
                If the provider gives a collection fee as a starting price, we
                add that lowest fee and show the price as “From”.
              </li>
              <li>
                If the provider states no collection fee, we use the test price
                alone and say that the fee is not stated.
              </li>
              <li>
                An add-on test shows its own price. You also pay for the main
                test.
              </li>
              <li>
                An optional clinical review is not in the price. The
                side-by-side comparison shows its fee where we hold one.
              </li>
            </ul>
          </div>
        </section>

        {/* Inclusion */}
        <section>
          <SectionHeading
            eyebrow="Standards"
            title="Which providers we list"
            intro="We prioritise depth of vetting over breadth of listings. To appear on YourHealth Checkup, a provider must meet all four criteria below."
          />
          <ol className="space-y-3">
            {INCLUSION.map((item, index) => (
              <li
                key={item}
                className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#081129] font-heading text-xs font-bold text-white">
                  {index + 1}
                </span>
                <span className="text-sm leading-relaxed text-muted-foreground">
                  {item}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            We record what the UKAS and CQC public registers show for each
            provider. A provider can meet the first rule through a laboratory or
            clinic that another company runs. A test or a provider page carries
            a UKAS or CQC badge only where we hold the register reference, and
            the provider's page gives the reference and the date we checked it.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Providers that fail an accreditation check, that we cannot reach for
            verification, or that we observe making unsupported clinical claims
            are removed from comparison until the issue is resolved.
          </p>
        </section>

        {/* Independence */}
        <section className="rounded-3xl bg-[#081129] px-6 py-10 sm:px-10 sm:py-12">
          <header className="mb-8 max-w-2xl">
            <p className="font-heading text-xs font-bold uppercase tracking-[0.22em] text-[#22c0d4]">
              Independence
            </p>
            <h2 className="mt-2 type-section-title text-white">
              Payment never changes the order
            </h2>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-white/75">
              {COMMISSION.summary}
            </p>
          </header>
          <div className="grid gap-4 sm:grid-cols-2">
            {INDEPENDENCE.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-2xl border border-white/10 bg-white/5 p-5"
              >
                <span className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#22c0d4]/15">
                  <Icon className="h-4 w-4 text-[#22c0d4]" />
                </span>
                <h3 className="type-card-title text-white">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-white/70">
                  {body}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-8 border-t border-white/10 pt-6">
            <p className="text-sm leading-relaxed text-white/75">
              Pages that list tests with booking links carry this note:
            </p>
            <blockquote className="mt-3 border-l-2 border-[#22c0d4] pl-4 text-sm leading-relaxed text-white">
              {COMMISSION.note}
            </blockquote>
            <p className="mt-5 text-sm leading-relaxed text-white/75">
              {CONSUMER_GUIDANCE_AIM} Read our{" "}
              <Link
                to="/affiliate-disclosure"
                className="font-semibold text-[#22c0d4] underline underline-offset-2"
              >
                affiliate disclosure
              </Link>
              .
            </p>
          </div>
        </section>

        {/* Cadence */}
        <section>
          <SectionHeading
            eyebrow="Accuracy"
            title="How often the data is refreshed"
            intro="Different content types are checked on different schedules. Where a provider's website changes after our refresh, the provider's own site is the authoritative source."
          />
          <TileGrid items={CADENCE} />
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            Read our{" "}
            <Link
              to="/review-scores-policy"
              className="font-semibold text-[#0e7490] underline underline-offset-2"
            >
              review scores policy
            </Link>{" "}
            for when we hide a score and how to report one that looks wrong.
          </p>
        </section>

        {/* Limitations */}
        <section className="rounded-3xl border border-amber-200 bg-amber-50/60 p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div>
              <h2 className="type-section-title text-[#081129]">
                What we are not
              </h2>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
                <p>
                  This site provides comparison information only. It is not a
                  clinical service and does not constitute medical advice,
                  diagnosis or prescription. We do not own a laboratory, employ
                  phlebotomists or process diagnostic samples. Abnormal results
                  from any private test should be reviewed by a suitably
                  qualified clinician.
                </p>
                <p>
                  We do not cover every UK provider, and absence from our
                  comparison is not a comment on the safety or quality of any
                  provider we do not list.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Contact */}
        <section className="rounded-3xl border border-slate-200 bg-slate-50 p-6 sm:p-8 text-center">
          <h2 className="type-section-title text-[#081129]">
            Think a listing is wrong?
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Email{" "}
            <a
              href="mailto:support@myhealthcheckup.co.uk"
              className="font-semibold text-[#0e7490] underline underline-offset-2"
            >
              support@myhealthcheckup.co.uk
            </a>{" "}
            or raise it through our{" "}
            <Link
              to="/complaints"
              className="font-semibold text-[#0e7490] underline underline-offset-2"
            >
              feedback and complaints process
            </Link>
            . We will investigate and reply {REPLY_TIME}.
          </p>
        </section>
      </div>
    </article>
  );
};

export default HowWeRank;
