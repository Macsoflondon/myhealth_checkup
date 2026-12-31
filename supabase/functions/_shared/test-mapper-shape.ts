/**
 * The answer the test mapper gives, by number. Its page sends the number with
 * every request, so a page published before the function changed is told to
 * reload before the function reads the catalogue or asks Claude.
 *
 * 1: before 29/12/2026, when one press wrote matches.
 * 2: suggestions for tests with no master test (the page of 30/12/2026).
 * 3: suggestions for tests that sit alone on their master test, and one
 *    confirmed move at a time.
 *
 * Raise it whenever the answer changes in a way the page before cannot read.
 */
export const MAPPER_ANSWER_SHAPE = 3;
