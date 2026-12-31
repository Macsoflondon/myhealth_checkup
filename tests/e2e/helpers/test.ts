import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";
export type { ConsoleMessage, Page } from "@playwright/test";

/** One grey pixel. The page sets the size of every picture it shows. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGPYAgAAtgC1GKYl5AAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * The `test` every spec here uses. For each page of a test's own context:
 *
 * - Pictures on Lovable's asset host are a grey pixel. The files are not in
 *   this repository, so a dev server answers 404, and the site then loads the
 *   page once more for each missing picture (src/lib/stale-asset-guard.ts).
 *   That second load closed a dialog a test had just opened.
 * - No call reaches an edge function: it gets "not available". A spec that
 *   needs an answer gives its own with `page.route`, which goes first.
 */
export const test = base.extend<{ standIns: void }>({
  standIns: [
    async ({ context }, use) => {
      await context.route(
        /\/__l5e\/assets-v1\/.*\.(?:avif|webp|png|jpe?g|gif|svg)(?:\?|$)/i,
        (route) => route.fulfill({ contentType: "image/png", body: PIXEL }),
      );
      await context.route("**/functions/v1/**", (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
          },
          body: JSON.stringify({ error: "Not available in browser tests" }),
        }),
      );
      await use();
    },
    { auto: true },
  ],
});
