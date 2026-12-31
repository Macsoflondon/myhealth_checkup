/**
 * Preloaded into the dev server in CI (NODE_OPTIONS=--import, see e2e.yml).
 *
 * The dev server reads the live database. A pull request that adds a column
 * makes its pages ask for something the live database gets only when the
 * pull request is merged. This writes down each such answer beside the test
 * that caused it, so a failure for that reason can be told from any other.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { appendFileSync, mkdirSync } from "node:fs";
import { Server } from "node:http";
import { LOG, TEST_COOKIE, missingObject } from "./missing-objects-shared.mjs";

const tests = new AsyncLocalStorage();
const emit = Server.prototype.emit;
Server.prototype.emit = function (event, request, ...rest) {
  if (event !== "request") return emit.call(this, event, request, ...rest);
  const cookie = request.headers.cookie ?? "";
  const test = new RegExp(`(?:^|; )${TEST_COOKIE}=([\\w-]+)`).exec(cookie)?.[1];
  return tests.run(test, () => emit.call(this, event, request, ...rest));
};

mkdirSync("test-results", { recursive: true });
const ask = globalThis.fetch;
globalThis.fetch = async (...args) => {
  const response = await ask(...args);
  if (!response.ok) {
    const what = await missingObject(response.url, response.status, () =>
      response.clone().text(),
    );
    if (what) {
      const line = JSON.stringify({ test: tests.getStore() ?? null, what });
      // Playwright empties the folder when it starts.
      mkdirSync("test-results", { recursive: true });
      appendFileSync(LOG, `${line}\n`);
    }
  }
  return response;
};
