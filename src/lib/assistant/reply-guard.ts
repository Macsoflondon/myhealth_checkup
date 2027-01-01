import {
  claimsAChecker,
  claimsAnOffer,
  foldText,
  hidesWords,
  namesUnlistedSeller,
  offSubject,
} from "../../../supabase/functions/_shared/ai-words";
import { claimsAboutReader } from "../../../supabase/functions/_shared/health-text";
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
  /** Prices in pence that a search returned. */
  amounts: Set<number>;
  /** Amounts in pence that the visitor wrote, such as a budget. */
  said: Set<number>;
  /** Test pages that a search returned. */
  pages: Set<string>;
  /** Result times a search returned, such as "2 day" and "48 hour". */
  times: Set<string>;
}

/** "£49.00", "£**49**", "GBP 49" and "49 pounds". */
const AMOUNT =
  /(?:£|\bGBP)[\s*_]*(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:pounds?|GBP|quid)\b/gi;
const NUMBER_WORD =
  "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)";
/** "Forty nine pounds", "it costs fifty": no search writes a price in words. */
const WORDED_AMOUNT = new RegExp(
  `\\b(?:an?|${NUMBER_WORD})[ -](?:pounds?|quid)\\b|£\\s*[a-z]|\\b(?:cheapest|kit|test|yours|comes in) (?:is |at |for )+${NUMBER_WORD}(?! (?:of|or|to|tests?|kits?|markers?|biomarkers?|days?|weeks?|hours?))\\b|\\d+ ?p\\b|\\b(?:costs?|pay|priced at|price is|charges?) (?:you )?(?:just |only |about |around )?(?!one\\b)${NUMBER_WORD}\\b`,
  "i",
);
/** "It costs 49", "the price is 49": a price with no sign. */
const BARE_AMOUNT =
  /\b(?:costs?|pay|priced (?:at|from)|yours for|as little as|takes|comes? in at|cheapest at|prices? (?:is|are|starts? at)|charges?) (?:you )?(?:just |only |about |around |from )?(\d[\d,]*(?:\.\d{1,2})?)\b(?! ?(?:%|per ?cent|hours?|days?|weeks?|months?|times|tests?|markers?|biomarkers?))|(?<![\d.£])(?=\d+\.\d\d\b)(\d+\.\d{2})\b/gi;
/** The site's prices are in pounds. */
const OTHER_MONEY = /(?!£)\p{Sc}|\b(?:euros?|dollars?)\b/iu;
/** A sentence about how long results take. */
const ABOUT_TIMES =
  /\bresults?\b|\bturnaround\b|\bhear back\b|\breports? back\b|\bexpress\b|\blab(?:oratory)? takes?\b|\bget(?:s|ting)? back to you\b|\bdeliver(?:y|ed|s)?\b|\bkits?\b[^.!?]{0,20}\b(?:arrives?|comes?|lands?|reach(?:es)?|with you)\b|\bdispatch\w*|\bturn(?:s|ed|ing)? (?:\w+ ){0,3}(?:round|around)\b|\binbox\b/i;
const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
const TIME =
  /\b(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)(?:(?: ?- ?| to | or | and )(\d+|one|two|three|four|five|six|seven|eight|nine|ten))?[ -]?(?:working |business |calendar )?(hour|hr|day|week)s?\b|\bwithin the (?:day|week)\b|\b\d+h\b|\b(?:in|within) (?:hours|days|minutes|no time)\b|\b(?:next|same|this)[ -](?:(?:working |business )?day|week)\b|\b(?:tomorrow|tonight|(?:the )?(?:morning|day) after|by (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/gi;
/** Words that offer a test, for a chat about someone under 18. */
const OFFER =
  /\b(?:order|buy|book|purchase|choose|compare)\w*\b[^.!?\n]{0,60}\b(?:tests?|kits?|profiles?|panels?)\b|\b(?:tests?|kits?|profiles?|panels?)\b[^.!?\n]{0,40}\b(?:costs?|priced?|cheap\w*|from [a-z]+ (?:health|clinic))\b/i;
/** A web address with no "https" or "www", such as shop.co.uk. */
const WORDED_ADDRESS =
  /\b\w+ (?:dot|\(dot\)|\[dot\]) \w+|\bwww (?:\.|dot)|\w \. ?(?:com|co|org|net|uk)\b/i;
const OTHER_ADDRESS =
  /(?<![\w/.@-])(?:[A-Za-z0-9-]{2,}\.)+[a-z]{2,}\b(?:\/[^\s)<>\]]*)?/g;
const BARE_ADDRESS =
  /(?<![\w/.@-])(?:[a-z0-9-]+\.)+(?:com|co|org|net|uk|io|eu|info|health)\b(?:\/[^\s)<>\]]*)?/gi;
/** The site never ranks providers on quality. "Which is the best" is fine. */
const RANKING =
  /(?<!\b(?:which|who|what|there) )\b(?:is|are) (?:the |our |a )?(?:best|most trusted|leading|top|most reliable|most accurate) (?:\w+ )?(?:provider|company|clinic|lab|laboratory|test on the market)s?\b|\b(?:has|have|offers?) the best\b|\bbest (?:value|deals?)\b|\bis the (?:quickest|fastest|slowest)\b|\bis (?:the|a) better (?:choice|option|provider|company)\b|\b(?:faster|quicker|slower|better|worse|more (?:accurate|reliable|thorough)) than (?:the )?(?:other|most|any|all)\b/i;
/** The same without "best": a pick, a favourite, a crowd, a race. */
const FAVOURITE =
  /\b(?:i would|i'd|i|we|we'd) (?:go with|pick|choose|recommend|suggest) (?!you\b|that\b|your\b|a (?:gp|doctor)\b|(?:the |our )?(?:compare|faqs?|page)|\w+ing\b)|\bso go with\b|\bgo with (?:them|this one|that one)\b|^(?:pick|choose|go with) (?!(?:a|the|your|which|how|whether|between|from|one|any) )|\bmarket leaders?\b|\bcomes? out (?:on top|ahead|best)\b|\bhas the edge\b|\b(?:customers?|people|users?|patients?) (?:rate|prefer|love|trust|pick|choose|favour)\b|\bmost (?:popular|people (?:pick|choose|buy|go))\b|\b(?:known|famous|respected) for (?:its|their)\b|\b(?:strongest|finest|top|standout|winning) (?:\w+ )?(?:test|kit|choice|option|provider)\b|\b(?:for|return on) your money\b|\b(?:nobody|no one|nothing) beats\b|\bcare about quality\b|\binvented\b/i;
const TEST_PAGE = /\/provider\/[\w-]+\/tests\/[\w%.-]+/g;
const SITE = "https://myhealthcheckup.co.uk";

/**
 * Words that speak of a visitor's own figure. "I found no test under £40" and
 * "your budget of £40" pass. "Yes, it costs £40" does not: no search said so.
 */
const OF_A_BUDGET =
  /\b(?:budget|limit|spend|under|over|below|above|up to|within|less than|more than|between|you (?:said|mentioned|asked|gave|wrote))\b/i;

const amountsIn = (text: string): number[] =>
  [...text.matchAll(AMOUNT), ...text.matchAll(BARE_AMOUNT)].map(
    ([, after, before]) =>
      Math.round(Number((after ?? before)?.replace(/,/g, "")) * 100),
  );

/** "2 to 4 working days" as "2 day" and "4 day". */
const timesIn = (text: string): string[] =>
  [...foldText(text).matchAll(TIME)].flatMap(([whole, from, to, unit]) =>
    unit
      ? [from, to].flatMap((n) =>
          n
            ? [
                `${NUMBERS[n.toLowerCase()] ?? Number(n)} ${unit.toLowerCase().replace("hr", "hour")}`,
              ]
            : [],
        )
      : [whole.toLowerCase().replace(/\W+/g, " ")],
  );

export const noFacts = (): ReplyFacts => ({
  amounts: new Set(),
  said: new Set(),
  pages: new Set(),
  times: new Set(),
});

/** Adds what a search answer or an earlier checked reply states. */
export function addFacts(facts: ReplyFacts, text: string): void {
  for (const amount of amountsIn(text)) facts.amounts.add(amount);
  for (const time of timesIn(text)) facts.times.add(time);
  for (const [page] of text.matchAll(TEST_PAGE)) facts.pages.add(page);
}

/** A visitor may name a price, such as a budget, but not a page. */
export function addSaidAmounts(facts: ReplyFacts, text: string): void {
  for (const amount of amountsIn(text)) facts.said.add(amount);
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
    )
    .replace(OTHER_ADDRESS, (address) =>
      mayLinkTo(`https://${address}`, facts) ? address : "",
    );

/**
 * Where the first line ends that the next one does not carry on. A line break
 * inside a paragraph or a list item is a space to the reader, so the words on
 * both sides are judged together. 0 while the next line is not known.
 */
function lineEnd(text: string): number {
  const alone = /^\s*[#|]/.test(text);
  for (const { index } of text.matchAll(/\n/g)) {
    const before = text.slice(0, index).trimEnd();
    if (alone || before === "" || /[.!?:|][)"'\u201d\u2019*_]*$/.test(before))
      return index + 1;
    const next = /^[ \t]*(\S{1,3}[ .)]?|\n)/.exec(text.slice(index + 1));
    if (!next) return 0;
    if (/^(?:\n|[-*+#>|]|\d{1,2}[.)]|\[)/.test(next[1] ?? "")) return index + 1;
  }
  return 0;
}

/** Where the first complete sentence or line ends. 0 when none is complete. */
function pieceEnd(text: string): number {
  const line = lineEnd(text);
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
export const CHECKER_NOTE =
  "I cannot say who checks a laboratory, a provider or a result. Where we hold a record of that, the test's page shows it.";
export const TIME_NOTE =
  "I left out a result time that I could not match to our list. Please check the test's own page.";
export const PRICE_NOTE =
  "I left out a price that I could not match to our list. Please check the price on the test's own page.";
/** A count or a list above it may no longer be whole: "I found three". */
export const GAP_NOTE =
  "Part of this answer is not shown, so a list or a count in it may not be complete. The compare page shows every test.";
/** In place of any test when it would be for someone under 18. */
export const UNDER_AGE_NOTE =
  "I have not looked for any tests. The tests listed here are for adults. For a child or anyone under 18, a GP is the right first step. To look for a test for an adult, start a new conversation.";
export const EMPTY_NOTE =
  "I can only help with YourHealth Checkup: the tests we compare, their prices, what they measure and how the site works.";

/** "It also lists iron": nothing says what "it" is once the sentence before is gone. */
const LEANS =
  /^\s*(?:(?:and|but|so|also|however|still|then),? )?(?:(?:it|they|its|their|neither|each|the (?:other|first|second) (?:one )?)\b(?!(?: is|'s) (?:best|important|worth|a good idea|not possible)\b| (?:depends|helps to)\b)|(?:both|these|those|this|that)\b(?! (?:site|website|page|service|tests?|kits?|markers?|lists?)\b))/i;
/** "But", "However": a turn against a sentence that is gone. */
const TURNS =
  /^(\s*)(?:and|but|so|also|however|instead|then|still|otherwise|therefore),? +(\S)/i;
const LIST_ROW = /^\s*(?:[-*+|]|\d+[.)])\s*[^\s|:-]/;

/**
 * With noTests the chat is about someone under 18: no test, no price and no
 * provider may be shown, wherever the words came from.
 */
export function replyGuard(
  facts: ReplyFacts,
  { noTests = false }: { noTests?: boolean } = {},
) {
  let held = "";
  const leftOut = {
    price: false,
    advice: false,
    tests: false,
    time: false,
    /** Who accredits or inspects a laboratory or a provider. */
    checker: false,
    /** A sentence about nothing the assistant is for, or naming a company or an address it may not. */
    other: false,
  };
  /** How many sentences each rule left out, by a short name, for the log. */
  const rules: Record<string, number> = {};
  const drop = (flag: keyof typeof leftOut, rule: string): true => {
    rules[rule] = (rules[rule] ?? 0) + 1;
    return (leftOut[flag] = true);
  };
  let shown = false;
  let atLineStart = true;
  /** The sentence before this one, in the same paragraph, was left out. */
  let lost = false;
  let rowLost = false;

  const isUnsafe = (written: string): boolean => {
    // One line, so a phrase broken over two lines is read as one.
    // A listed test's own name is the provider's, not a claim: "Root Cause Test".
    const piece = foldText(
      written.replace(
        /\[([^\][]*)\]\(([^()\s]*)\)/g,
        (link: string, _: string, target: string) =>
          [...facts.pages].some((page) => target.endsWith(page))
            ? `[this test](${target})`
            : link,
      ),
    );
    // A company the site does not list, a "best" provider, letters that hide
    // a word, or raw HTML.
    if (namesUnlistedSeller(piece)) return drop("other", "unlisted");
    if (hidesWords(written.replace(/[*_~]/g, "")))
      return drop("other", "hidden");
    if (/<[a-z!/]/i.test(piece)) return drop("other", "markup");
    if (RANKING.test(piece) || FAVOURITE.test(piece))
      return drop("other", "ranking");
    if (
      noTests &&
      (amountsIn(piece).length > 0 ||
        WORDED_AMOUNT.test(piece) ||
        !namesNoOtherProvider(piece) ||
        testNamesIn(piece).length > 0 ||
        OFFER.test(piece) ||
        /\/provider\/|\/compare\b|\/find-test\b|\/tests\//.test(piece))
    )
      return drop("tests", "child");
    if (claimsAChecker(piece)) return drop("checker", "checker");
    if (claimsAnOffer(piece)) return drop("price", "offer");
    if (claimsAboutReader(piece)) return drop("advice", "claim");
    if (WORDED_AMOUNT.test(piece)) return drop("price", "price_in_words");
    if (OTHER_MONEY.test(piece)) return drop("price", "other_money");
    if (
      amountsIn(piece).some(
        (amount) =>
          !facts.amounts.has(amount) &&
          !(facts.said.has(amount) && OF_A_BUDGET.test(piece)),
      )
    )
      return drop("price", "price_not_found");
    if (
      ABOUT_TIMES.test(piece) &&
      timesIn(piece).some((time) => !facts.times.has(time))
    )
      return drop("time", "time_not_found");
    if (WORDED_ADDRESS.test(piece)) return drop("other", "address");
    if (offSubject(piece)) return drop("other", "off_subject");
    return false;
  };

  const check = (piece: string): string => {
    let text = piece;
    if (piece.trim() !== "") {
      if (
        isUnsafe(piece) ||
        (lost && LEANS.test(piece) && drop("other", "no_subject"))
      ) {
        // The line break after a dropped sentence stays, unless its line is gone.
        const [gap = ""] = /\s*$/.exec(piece) ?? [];
        text = !atLineStart && gap.includes("\n") ? gap : "";
        lost = true;
        rowLost ||= LIST_ROW.test(piece);
      } else {
        shown = true;
        text = checkLinks(
          lost
            ? piece.replace(
                TURNS,
                (_, space: string, first: string) =>
                  space + first.toUpperCase(),
              )
            : piece,
          facts,
        );
        lost = false;
      }
    }
    if (piece.includes("\n")) lost = false;
    if (text) atLineStart = text.endsWith("\n");
    return text;
  };

  return {
    leftOut,
    rules,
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
        leftOut.time ? TIME_NOTE : "",
        leftOut.checker ? CHECKER_NOTE : "",
        leftOut.tests ? UNDER_AGE_NOTE : "",
        shown && !leftOut.tests && (leftOut.other || rowLost) ? GAP_NOTE : "",
      ].filter(Boolean);
      return notes.join(" ") || (shown ? null : EMPTY_NOTE);
    },
  };
}
