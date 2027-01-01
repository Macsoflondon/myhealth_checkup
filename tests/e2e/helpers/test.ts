import { existsSync, readFileSync } from "node:fs";
import { test as base, type Response } from "@playwright/test";
import {
  ANNOTATION,
  LOG,
  missingObject,
  TEST_COOKIE,
} from "./missing-objects-shared.mjs";

export { expect } from "@playwright/test";
export type { ConsoleMessage, Locator, Page } from "@playwright/test";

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
 * - A test that fails after the live database said it has no such column,
 *   table or function carries a note with the database's words. Only
 *   scripts/browser-test-verdict.mjs reads it: the test stays failed.
 */
export const test = base.extend<{ standIns: void }>({
  standIns: [
    async ({ context, baseURL }, use, testInfo) => {
      const missing = new Set<string>();
      const reads: Promise<void>[] = [];
      context.on("response", (response: Response) => {
        reads.push(
          missingObject(response.url(), response.status(), () =>
            response.text(),
          ).then((what) => void (what && missing.add(what))),
        );
      });
      // Names the test to the dev server, which writes down its own reads.
      const id = `${testInfo.testId}-${testInfo.retry}`;
      if (baseURL)
        await context.addCookies([
          { name: TEST_COOKIE, value: id, url: baseURL },
        ]);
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

      if (testInfo.status === testInfo.expectedStatus) return;
      await Promise.all(reads);
      for (const line of existsSync(LOG)
        ? readFileSync(LOG, "utf8").split("\n").filter(Boolean)
        : []) {
        const entry = JSON.parse(line) as { test: string | null; what: string };
        if (entry.test === id) missing.add(entry.what);
      }
      for (const description of missing)
        testInfo.annotations.push({ type: ANNOTATION, description });
    },
    { auto: true },
  ],
});
