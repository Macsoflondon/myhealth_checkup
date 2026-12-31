/**
 * The one way a visitor's words reach a PostgREST `or=` filter. It strips the
 * characters that carry meaning there: a comma or bracket ends a condition, a
 * quote or backslash makes the filter unreadable, and `%` or `*` matches
 * everything. An empty answer means there is nothing to search for.
 */
export function sanitiseSearchTerm(term: string): string {
  return term
    .replace(/[,()*%"{}\\:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim();
}
