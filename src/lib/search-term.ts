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
  // A gap between two words stands for any signs between them, so the name
  // "Vitamin B12 (Total)" finds its test. With the signs out and the gap left
  // plain, 179 of the 180 listed names that hold such a sign found nothing.
  // The backslash is in the list although the step above has taken every one
  // out: an escape that leaves the escape sign itself alone is safe only
  // while another function holds, and GitHub's code scan refuses it.
  const pattern = safe
    .replace(/[\\.+?^$|[\]]/g, "\\$&")
    .replaceAll(" ", "[^a-z0-9]+");
  return [`imatch.\\m${pattern}`, `ilike.%${safe}%`].map((match) =>
    SEARCHED.map((column) => `${column}.${match}`).join(","),
  );
}
