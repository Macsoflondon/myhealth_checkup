/** Shared by the dev server's preload and the test fixture. */
export const LOG = "test-results/missing-objects.jsonl";
export const TEST_COOKIE = "e2e-test";
export const ANNOTATION = "needs the migrations";

/** Postgres and PostgREST codes for a missing function, table or column. */
const NOT_THERE = new Set([
  "PGRST200",
  "PGRST202",
  "PGRST204",
  "PGRST205",
  "42883",
  "42P01",
  "42703",
]);

/**
 * The database's own sentence about an object it does not have, or null for
 * every other answer: a refusal, a timeout or an outage is not excused.
 *
 * @param {string} url
 * @param {number} status
 * @param {() => Promise<string>} body
 * @returns {Promise<string | null>}
 */
export async function missingObject(url, status, body) {
  if (!url.includes("/rest/v1/") || (status !== 400 && status !== 404))
    return null;
  try {
    const { code, message } = JSON.parse(await body());
    return NOT_THERE.has(code) ? `${code} ${message}` : null;
  } catch {
    return null;
  }
}
