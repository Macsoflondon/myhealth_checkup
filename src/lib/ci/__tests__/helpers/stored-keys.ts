/**
 * Reads the keys a source file writes to browser storage. The cookie policy
 * lists every one (src/lib/legal/browser-storage.ts), and two guards use this:
 * policy-pages.test.tsx holds the list equal to the code, and
 * legal-pages.test.ts checks what the list cannot show.
 */

/** Keys that reach setItem through a parameter, and where they come from. */
export const PASSED_IN: Record<string, readonly string[]> = {
  "src/hooks/useIdleSessionTimeout.ts": [
    "mhc.session.startedAt",
    "mhc.session.lastActivity",
  ],
  // One key for each account: the list shows them as "myhealthcheckup-…".
  "src/services/UserPreferencesService.ts": [
    "myhealthcheckup-favorite-order-<account>",
    "myhealthcheckup-order-sort-<account>",
  ],
};

/** The keys a source writes to browser storage. "?" for one it cannot name. */
export const keysWritten = (source: string): string[] =>
  [...source.matchAll(/\.setItem\(([^,]+),/g)].map(([, argument = ""]) => {
    const key = argument.trim();
    const literal = /^["'`]([^"'`$]+)["'`]$/.exec(key);
    if (literal) return literal[1]!;
    if (!/^\w+$/.test(key)) return "?";
    const held = new RegExp(`\\bconst ${key}\\s*=\\s*["'\`]([^"'\`$]+)["'\`]`);
    return held.exec(source)?.[1] ?? "?";
  });

/**
 * The same, with a passed-in key named from PASSED_IN. A key that nothing
 * names comes back as "<file>: unknown key", which no list holds.
 */
export const keysStoredBy = (file: string, source: string): string[] => [
  ...new Set(
    keysWritten(source).flatMap((key) =>
      key === "?" ? (PASSED_IN[file] ?? [`${file}: unknown key`]) : [key],
    ),
  ),
];
