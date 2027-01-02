/**
 * The one way a visitor's words reach a PostgREST `or=` filter. It strips the
 * characters that carry meaning there: a comma or bracket ends a condition, a
 * quote or backslash makes the filter unreadable, `%` or `*` matches
 * everything and `_` any one character. An empty answer means there is nothing
 * to search for.
 */
export function sanitiseSearchTerm(term: string): string {
  return term
    .replace(/[,()*%_"{}\\:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim();
}

/** Any signs between two words: "anti tpo" finds "Anti-TPO". */
const GAP = "[^a-z0-9]+";

/**
 * A Postgres pattern for these words where a word starts: "ALT" is not
 * "Cobalt". A space, a dash or a bracket between two words stands for any
 * signs, so "lipoprotein a" finds "Lipoprotein(a)" and "omega-3" finds "Omega
 * 3". Every other sign is matched as typed. Empty when no letter or digit is
 * left, because an empty pattern matches every test.
 */
export function wordStartPattern(words: string): string {
  const parts = words
    .trim()
    .slice(0, 80)
    .split(/[\s()[\]{},:;/\u2010-\u2015-]+/)
    .filter(Boolean)
    .map((part) => part.replace(/[\\^$.|?*+]/g, "\\$&"));
  if (!/[\p{L}\p{N}]/u.test(parts.join(""))) return "";
  return `${/^[a-z0-9]/i.test(parts[0]!) ? "\\m" : ""}${parts.join(GAP)}`;
}

/** Whether a text holds the words, by the rule of wordStartPattern(). */
export function holdsWords(text: string, words: string): boolean {
  const pattern = wordStartPattern(words);
  if (!pattern) return false;
  return new RegExp(pattern.replace(/^\\m/, "(?:^|[^a-z0-9_])"), "i").test(
    text,
  );
}

/** Where the site looks for a visitor's words. */
const SEARCHED = ["test_name", "description", "category", "canonical_category"];

/**
 * The `or=` filters of a test search, the better one first: the words where a
 * word starts, then anywhere. A search asks the second only when the first
 * finds nothing. "Female" holds "male" and "environment" holds "iron", so with
 * any match counted the link to male hormone tests opened on a progesterone
 * test and 20 of its 34 tests named only female hormones (01/01/2027). Empty
 * when there is nothing to search for.
 */
export function searchFilters(term: string): string[] {
  const safe = sanitiseSearchTerm(term);
  if (!safe) return [];
  const pattern = wordStartPattern(safe);
  const anywhere = `ilike.%${safe}%`;
  return (pattern ? [`imatch.${pattern}`, anywhere] : [anywhere]).map((match) =>
    SEARCHED.map((column) => `${column}.${match}`).join(","),
  );
}
