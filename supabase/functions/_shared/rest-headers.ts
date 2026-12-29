/**
 * Headers for a REST call with a project key. A new-style key ("sb_...") is
 * not a token and is refused as a bearer, so it goes in the apikey header
 * alone.
 */
export function restHeaders(key: string): Record<string, string> {
  return key.startsWith("sb_")
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };
}
