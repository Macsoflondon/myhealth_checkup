#!/usr/bin/env node
/**
 * Test-card external-link honesty audit.
 *
 * Card contract rule (.claude/skills/mhc-audit-loop/references/card-contract.md,
 * "Link rules"): the primary click target of a test card is our own internal
 * test-detail page, never the provider's external URL. The provider's URL may
 * appear only on an explicit, separately labelled booking action.
 *
 * This script scans the known card-rendering surfaces for every known way an
 * external navigation gets wired up — `target="_blank"`, `window.open(`, the
 * `...externalLinkProps` spread, and the `openAffiliateUrl(` helper that
 * replaced a direct `window.open()` call in `UniversalTestCard.tsx` on
 * 2026-10-?? — and requires each one to sit near the word "book" (an
 * aria-label, visible button text, or a `handleBook`-style identifier), the
 * one honest label for "this leaves the site to buy something". Anything
 * else is flagged: it's either an unlabelled external link (the
 * DreamHealthShowcase filmstrip bug, fixed 2026-09-14) or a mislabelled one
 * (the TestListCard "View details" bug, fixed the same day).
 *
 * TEND THIS LIST (2026-10-20 note): `EXTERNAL_NAV_PATTERNS` found only 2
 * matches on a pass-3 re-check where it previously found 4 — not because
 * anything got more honest, but because `handleBook` had been refactored
 * from a literal `window.open(test.url, ...)` to `openAffiliateUrl(test.url,
 * ...)` (a legitimate change — centralises affiliate-tracking attribution,
 * confirmed by reading `src/lib/affiliate/affiliate-tracking.ts` that it
 * still ends in `window.open(target, "_blank", ...)`), and the literal string
 * `window.open(` no longer appears in the card file at all. A drift guard
 * built on literal text match is only as good as its pattern list — when a
 * card surface starts routing through a new shared helper, add that helper's
 * call-site text here too, the same day, or this script quietly stops
 * checking anything that goes through it.
 *
 * This is a scoped, high-signal check over the card surfaces specifically —
 * not a repo-wide external-link auditor. Legitimate external links elsewhere
 * (footer, legal, admin tooling, tel:/mailto:) are out of scope on purpose.
 *
 * Exit 0 when every match is honestly labelled. Exit 1 otherwise, printing
 * file:line and the surrounding context that failed to justify it.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const CARD_SURFACES = [
  "src/components/cards/UniversalTestCard.tsx",
  "src/components/cards/UnifiedTestCard.tsx",
  "src/components/providers/ProviderTestCard.tsx",
  "src/components/providers/ProviderTestsGrid.tsx",
  "src/components/sections/FeaturedPartnerWheel.tsx",
  "src/components/category/CategoryPageLayout.tsx",
  "src/components/sections/HeroPopularTests.tsx",
  "src/components/sections/DreamHealthShowcase.tsx",
  "src/components/compare/RecommendedTestsCarousel.tsx",
  "src/components/compare/EnhancedComparisonTable.tsx",
  "src/components/compare/GroupedTestsTable.tsx",
  "src/components/compare/ProviderComparisonTable.tsx",
  "src/pages/CancerComparisonPage.tsx",
  "src/components/search/IntelligentSearch.tsx",
  "src/components/ai/RecommendationEngine.tsx",
  "src/components/tests/SimilarTestsSection.tsx",
  "src/pages/CompareTests.tsx",
  "src/pages/MedichecksMensHealthPage.tsx",
  "src/pages/ProviderComparisonPage.tsx",
];

const EXTERNAL_NAV_PATTERNS = [
  /target=["']_blank["']/,
  /window\.open\(/,
  /\.\.\.externalLinkProps/, // src/utils/urlTracking.ts — sets target="_blank" via spread
  /openAffiliateUrl\(/, // src/lib/affiliate/affiliate-tracking.ts — wraps window.open() for button-triggered bookings
];
const BOOK_WORD_RE = /book/i;

// The booking link of the test page and its price table. Its own name holds
// "Booking", so the word near it proves nothing: read what the link says. It is
// looked for in every page and component, not only in the list above.
const BOOKING_LINK_RE =
  /<ProviderBookingLink\b([\s\S]*?)(?:\/>|<\/ProviderBookingLink>)/g;

// The one place that words a booking control (src/lib/booking-words.ts). Its
// unit test holds both wordings: "Book ..." and "See this add-on at ...". The
// text and the name must both come from it.
const SHARED_TEXT_RE = /\{\w*words\.text\}/i;
const SHARED_NAME_RE = /aria-label=\{\w*words\.name\}/i;
const usesSharedWords = (text, element) =>
  /from ["']@\/lib\/booking-words["']/.test(text) &&
  /\bbookingWords\(/.test(text) &&
  SHARED_TEXT_RE.test(element) &&
  SHARED_NAME_RE.test(element);

/** What a visitor reads or hears: the text inside, or an aria-label. */
function linkWords(element) {
  const label = /aria-label=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(element);
  if (label) return label[1] ?? label[2];
  // The children start after the first line that holds only ">".
  const children = element.split(/^\s*>\s*$/m)[1] ?? element.split(">")[1];
  return (children ?? "").replace(/<[^>]*>/g, " ").replace(/\{[^}]*\}/g, " ");
}

function componentFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return componentFiles(path);
    return /\.tsx$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)
      ? [path]
      : [];
  });
}

// Known limitation: the "book" check is a best-effort static proxy. A helper
// name like `buildProviderBookingUrl` contains "book" too, so this can pass
// a match whose *visible* label is still wrong even though something nearby
// mentions booking. This script catches the unlabelled case reliably (the
// DreamHealthShowcase filmstrip bug it was written for); it does not replace
// an actual render/E2E check of the on-screen text (the TestListCard
// mislabelled-button bug this same audit found had to be caught by hand).
const CONTEXT_WINDOW = 25; // lines of context checked before/after a match —
// generous because this codebase's inline `style={{...}}` objects routinely
// run 15-20 lines between a tag's opening attributes and its visible text

let failures = 0;
let checked = 0;

for (const relPath of CARD_SURFACES) {
  let text;
  try {
    text = readFileSync(relPath, "utf8");
  } catch {
    // A renamed card would go unread for good, so this is a failure.
    failures++;
    console.error(
      `FAIL ${relPath} is not there: name the file it became in CARD_SURFACES, or take it out.`,
    );
    continue;
  }

  const lines = text.split("\n");

  lines.forEach((line, idx) => {
    const isExternalNav = EXTERNAL_NAV_PATTERNS.some((re) => re.test(line));
    if (!isExternalNav) return;

    checked++;
    const start = Math.max(0, idx - CONTEXT_WINDOW);
    const end = Math.min(lines.length, idx + CONTEXT_WINDOW + 1);
    const context = lines.slice(start, end).join("\n");

    if (!BOOK_WORD_RE.test(context)) {
      failures++;
      console.error(
        `FAIL ${relPath}:${idx + 1} — external navigation with no "book" label nearby (±${CONTEXT_WINDOW} lines):\n` +
          `    ${line.trim()}\n`,
      );
    }
  });
}

let bookingLinks = 0;
for (const path of componentFiles("src")) {
  const text = readFileSync(path, "utf8");
  for (const match of text.matchAll(BOOKING_LINK_RE)) {
    bookingLinks++;
    if (usesSharedWords(text, match[1])) continue;
    if (/\bbook\b/i.test(linkWords(match[1]))) continue;
    failures++;
    const line = text.slice(0, match.index).split("\n").length;
    console.error(
      `FAIL ${path}:${line} a booking link that does not say "Book".`,
    );
  }
}
checked += bookingLinks;
if (checked === 0 || bookingLinks === 0) {
  failures++;
  console.error(
    "FAIL no booking link was found, so nothing was checked. Bring the patterns in this script up to date.",
  );
}

console.log(
  `\nCard external-link audit: ${checked} external navigation(s) checked, ${failures} fault(s).`,
);

if (failures > 0) {
  console.error(
    '\nAn external navigation on a test-card surface needs a "book" label. ' +
      "Per the card contract, the provider's URL may only appear on an explicit, " +
      "separately labelled booking action — never as an unlabelled or mislabelled " +
      "primary link. See .claude/skills/mhc-audit-loop/references/card-contract.md.",
  );
  process.exit(1);
}

process.exit(0);
