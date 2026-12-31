import {
  claimsAboutReader,
  UNLISTED_SELLER,
} from "../../../supabase/functions/_shared/health-text";
import {
  namesNoOtherProvider,
  testNamesIn,
} from "../../../supabase/functions/_shared/test-match";

// Checks the assistant's words before a visitor sees them.
//
// Text is held until a sentence, or a whole line of a list or table, is
// complete. It is then shown, or left out when it states a price that no
// search returned, or tells the reader what is or is not wrong with them.
// Links that leave the site, and links to a test page that no search
// returned, keep their words and lose the address.

export interface ReplyFacts {
  /** Prices in pence that a search returned or the visitor wrote. */
  amounts: Set<number>;
  /** Test pages that a search returned. */
  pages: Set<string>;
}

/** "£49.00", "£**49**", "GBP 49" and "49 pounds". */
const AMOUNT =
  /(?:£|\bGBP)[\s*_]*(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:pounds?|GBP|quid)\b/gi;
/** "Forty nine pounds": no search writes a price in words. */
const WORDED_AMOUNT =
  /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)[ -](?:pounds?|quid)\b/i;
/** Words that offer a test, for a chat about someone under 18. */
const OFFER =
  /\b(?:order|buy|book|purchase|choose|compare)\w*\b[^.!?\n]{0,60}\b(?:tests?|kits?|profiles?|panels?)\b|\b(?:tests?|kits?|profiles?|panels?)\b[^.!?\n]{0,40}\b(?:costs?|priced?|cheap\w*|from [a-z]+ (?:health|clinic))\b/i;
/** A web address with no "https" or "www", such as shop.co.uk. */
const BARE_ADDRESS =
  /(?<![\w/.@-])(?:[a-z0-9-]+\.)+(?:com|co|org|net|uk|io|eu|info|health)\b(?:\/[^\s)<>\]]*)?/gi;
/** The site never ranks providers on quality. "Which is the best" is fine. */
const RANKING =
  /(?<!\b(?:which|who|what|there) )\b(?:is|are) (?:the |our |a )?(?:best|most trusted|leading|top|most reliable|most accurate) (?:\w+ )?(?:provider|company|clinic|lab|laboratory|test on the market)s?\b/i;
const TEST_PAGE = /\/provider\/[\w-]+\/tests\/[\w%.-]+/g;
const SITE = "https://myhealthcheckup.co.uk";

const amountsIn = (text: string): number[] =>
  [...text.matchAll(AMOUNT)].map(([, after, before]) =>
    Math.round(Number((after ?? before)?.replace(/,/g, "")) * 100),
  );

export const noFacts = (): ReplyFacts => ({
  amounts: new Set(),
  pages: new Set(),
});

/** Adds what a search answer or an earlier checked reply states. */
export function addFacts(facts: ReplyFacts, text: string): void {
  addAmounts(facts, text);
  for (const [page] of text.matchAll(TEST_PAGE)) facts.pages.add(page);
}

/** A visitor may name a price, such as a budget, but not a page. */
export function addAmounts(facts: ReplyFacts, text: string): void {
  for (const amount of amountsIn(text)) facts.amounts.add(amount);
}

function mayLinkTo(target: string, facts: ReplyFacts): boolean {
  if (!/^(?:\/|https:\/\/)/.test(target)) return false;
  let url: URL;
  try {
    url = new URL(target, SITE);
  } catch {
    return false;
  }
  if (url.hostname === "nhs.uk" || url.hostname.endsWith(".nhs.uk"))
    return true;
  if (url.origin !== SITE) return false;
  const [page] = url.pathname.match(TEST_PAGE) ?? [];
  return page === undefined || facts.pages.has(page);
}

const checkLinks = (text: string, facts: ReplyFacts): string =>
  text
    // "[1]: address" on its own line gives an address to "[words][1]" above it.
    .replace(/^[ \t]*\[[^\]\n]+\]:.*$/gm, "")
    // A picture's address could carry a visitor's words to another site.
    .replace(/!\[[^\][]*\]\([^()]*\)/g, "")
    .replace(
      /\[([^\][]*)\]\(([^()\s]*)[^()]*\)/g,
      (link: string, words: string, target: string) =>
        mayLinkTo(target, facts) ? link : words,
    )
    // What is left of a badly written link loses its address too.
    .replace(/\]\(([^\s)]*)/g, (link: string, target: string) =>
      mayLinkTo(target, facts) ? link : "] (",
    )
    .replace(/(?<![(\w/.])(?:https?:\/\/|www\.)[^\s)<>\]]+/gi, (address) =>
      mayLinkTo(/^www\./i.test(address) ? `https://${address}` : address, facts)
        ? address
        : "",
    )
    .replace(BARE_ADDRESS, (address) =>
      mayLinkTo(`https://${address}`, facts) ? address : "",
    );

/** Where the first complete sentence or line ends. 0 when none is complete. */
function pieceEnd(text: string): number {
  const line = text.indexOf("\n") + 1;
  // A list item, heading or table row is judged whole.
  if (/^\s*(?:[-*+|#>]|\d+[.)])/.test(text)) return line;
  const sentence = /[.!?][)"'\u201d\u2019*_]*\s+/.exec(text);
  const end = sentence ? sentence.index + sentence[0].length : 0;
  if (end === 0 || (line > 0 && line < end)) return line;
  // A full stop inside a link does not end the sentence around it.
  return /\[[^\]]*$|\]\([^)]*$/.test(text.slice(0, end)) ? line : end;
}

export const ADVICE_NOTE =
  "I cannot say whether you have a condition, or what a result means for you. Please speak to your GP. If you need help quickly, call NHS 111, or 999 in an emergency.";
export const PRICE_NOTE =
  "I left out a price that I could not match to our list. Please check the price on the test's own page.";
/** In place of any test when it would be for someone under 18. */
export const UNDER_AGE_NOTE =
  "I have not looked for any tests. The tests listed here are for adults. For a child or anyone under 18, a GP is the right first step.";
export const EMPTY_NOTE =
  "I can only help with YourHealth Checkup: the tests we compare, their prices, what they measure and how the site works.";

/**
 * With noTests the chat is about someone under 18: no test, no price and no
 * provider may be shown, wherever the words came from.
 */
export function replyGuard(
  facts: ReplyFacts,
  { noTests = false }: { noTests?: boolean } = {},
) {
  let held = "";
  const leftOut = { price: false, advice: false, tests: false };
  let shown = false;
  let atLineStart = true;

  const isUnsafe = (piece: string): boolean => {
    // A company the site does not list, a "best" provider, or raw HTML.
    if (
      UNLISTED_SELLER.test(piece) ||
      /<[a-z!/]/i.test(piece) ||
      RANKING.test(piece)
    )
      return true;
    if (
      noTests &&
      (amountsIn(piece).length > 0 ||
        WORDED_AMOUNT.test(piece) ||
        !namesNoOtherProvider(piece) ||
        testNamesIn(piece).length > 0 ||
        OFFER.test(piece) ||
        /\/provider\/|\/compare\b|\/find-test\b|\/tests\//.test(piece))
    )
      return (leftOut.tests = true);
    if (claimsAboutReader(piece)) return (leftOut.advice = true);
    if (WORDED_AMOUNT.test(piece)) return (leftOut.price = true);
    if (amountsIn(piece).some((amount) => !facts.amounts.has(amount)))
      return (leftOut.price = true);
    return false;
  };

  const check = (piece: string): string => {
    let text = piece;
    if (piece.trim() !== "") {
      if (isUnsafe(piece)) {
        // The line break after a dropped sentence stays, unless its line is gone.
        const [gap = ""] = /\s*$/.exec(piece) ?? [];
        text = !atLineStart && gap.includes("\n") ? gap : "";
      } else {
        shown = true;
        text = checkLinks(piece, facts);
      }
    }
    if (text) atLineStart = text.endsWith("\n");
    return text;
  };

  return {
    leftOut,
    /** Takes new text and gives back what may be shown so far. */
    push(text: string): string {
      held += text;
      let ready = "";
      for (let end = pieceEnd(held); end > 0; end = pieceEnd(held)) {
        ready += check(held.slice(0, end));
        held = held.slice(end);
      }
      return ready;
    },
    /** The last piece, once the text is complete. */
    finish(): string {
      const rest = check(held);
      held = "";
      return rest;
    },
    /** What to add at the end when something was left out. */
    closing(): string | null {
      const notes = [
        leftOut.advice ? ADVICE_NOTE : "",
        leftOut.price ? PRICE_NOTE : "",
        leftOut.tests ? UNDER_AGE_NOTE : "",
      ].filter(Boolean);
      return notes.join(" ") || (shown ? null : EMPTY_NOTE);
    },
  };
}
