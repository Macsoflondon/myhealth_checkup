/**
 * Whether a signed-in session is kept in this browser.
 *
 * supabase-js stores the access and refresh tokens in localStorage under
 * "sb-<project>-auth-token". localStorage belongs to the whole origin, so
 * every script on every page of the site can read them, not only the pages
 * behind the sign-in. This reads the key names and never the tokens.
 */

/** Long tokens are split over ".0", ".1". The code verifier is no session. */
const SESSION_KEY = /^sb-[a-z0-9-]+-auth-token(\.\d+)?$/i;

export const isSessionKey = (key: string | null): boolean =>
  key !== null && SESSION_KEY.test(key);

export function hasStoredSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const { localStorage } = window;
    for (let at = 0; at < localStorage.length; at++) {
      const key = localStorage.key(at);
      if (key !== null && isSessionKey(key) && localStorage.getItem(key))
        return true;
    }
  } catch {
    // Storage is switched off, so no session can be kept in it.
  }
  return false;
}
