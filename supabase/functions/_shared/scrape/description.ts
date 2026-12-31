// A test's description as it is stored: the provider's own words about that
// product, or nothing. Every sync builds it here, so each one decodes
// character references the same way and none stores page furniture.
//
// The words come only from a place that belongs to the product: a feed's
// product body, the page's og:description, or the product's own record. When
// a page gives none, the description is empty and the stored one is removed.
// Until 31/12/2026 a stored description stayed for ever once written, so
// Medical Diagnosis's Stool Culture kept 3,089 characters of the site's menu.
//
// Pure: no Deno or network APIs.
import { decodeProviderText, stripTags } from "./html.ts";

/** The longest description stored. */
export const DESCRIPTION_LIMIT = 4000;

/** ".", "!" or "?", with any closing quote or bracket, before white space or the end. */
const SENTENCE_END = /[.!?]["'”’)\]]*(?=\s|$)/g;
/** A full stop after one of these ends no sentence: "e.g.", "Dr.", an initial. */
const ABBREVIATION =
  /(?:\b(?:e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|Prof|approx|incl|No|no)|\b[A-Z])\.$/;

/**
 * The text itself when it fits, else its sentences up to the last one that
 * ends within `limit`: a provider's text is never cut mid sentence. A text
 * with no sentence end within the limit is cut after its last whole word.
 * Until 31/12/2026 every long description stopped at character 4,000, mid
 * word, on all 67 Goodbody Clinic tests.
 */
export function wholeSentences(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let end = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    const after = match.index + match[0].length;
    if (after > limit) break;
    if (!ABBREVIATION.test(text.slice(0, match.index + 1))) end = after;
  }
  if (end > 0) return text.slice(0, end);
  const words = text.slice(0, limit + 1).search(/\s\S*$/);
  return text.slice(0, words > 0 ? words : limit).trimEnd();
}

const cut = (text: string): string => wholeSentences(text, DESCRIPTION_LIMIT);

/**
 * A description from text that holds no markup: a meta tag's content, a JSON
 * record's string. `keepLines` keeps the provider's line breaks.
 */
export function descriptionFromText(
  text: string | null | undefined,
  { keepLines = false } = {},
): string | null {
  const decoded = decodeProviderText(text ?? "");
  const plain = (
    keepLines ? decoded.replace(/[ \t]+/g, " ") : decoded.replace(/\s+/g, " ")
  ).trim();
  return plain ? cut(plain) : null;
}

/** A description from markup: a feed's product body, a record that holds HTML. */
export function descriptionFromHtml(
  html: string | null | undefined,
): string | null {
  return descriptionFromText(stripTags(html ?? ""));
}

type Columns = Record<string, unknown>;

/**
 * The description columns a sync writes on every read: the provider's words,
 * or empty when the page gives none, so a stored description that no longer
 * matches is replaced. The date is written only with a changed description.
 */
export function descriptionColumns(
  description: string | null,
  stamp: string,
): Columns {
  return description
    ? {
        description_scraped: description,
        description,
        description_source: "scraped_verbatim",
        description_generated_at: stamp,
      }
    : {
        description_scraped: null,
        description: null,
        description_source: null,
        description_generated_at: null,
      };
}

/** Said in a run's review items when a stored description was removed. */
export const DESCRIPTION_REMOVED =
  "The provider gives no description of this test, so the stored one was removed.";
