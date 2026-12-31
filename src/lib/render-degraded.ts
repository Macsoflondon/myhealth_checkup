import { createIsomorphicFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

/**
 * Tells the edge page cache (src/lib/server/public-html-cache.ts) not to keep
 * this render: a catalogue read failed, so the page shows an unavailable
 * state that the next visitor should not inherit. The router calls it for any
 * failed query, and a loader that reads outside the query cache calls it
 * itself. It does nothing in a browser.
 */
export const markRenderDegraded = createIsomorphicFn()
  .server(() => {
    try {
      setResponseHeader("x-mhc-degraded", "1");
    } catch {
      // Outside a request there is no response to mark.
    }
  })
  .client(() => undefined);
