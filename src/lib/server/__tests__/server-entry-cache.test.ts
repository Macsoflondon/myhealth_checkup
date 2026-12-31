import { expect, it, vi } from "vitest";
import { buildSecurityHeaders } from "../../security-headers";

const NONCE = "AAAAAAAAAAAAAAAAAAAAAA==";
let renders = 0;

vi.mock("@tanstack/react-start/server-entry", () => ({
  default: {
    fetch: async () =>
      new Response(`<html><body>render ${++renders}</body></html>`, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...buildSecurityHeaders("myhealthcheckup.co.uk", "/faqs", NONCE),
        },
      }),
  },
}));

type Entry = {
  fetch: (request: Request, env?: unknown, ctx?: unknown) => Promise<Response>;
};

const request = (path: string) =>
  new Request(`https://myhealthcheckup.co.uk${path}`);

// The live host calls the entry with the request only, and its waitUntil is on
// that request. Until 31/12/2026 the entry looked for it on a second argument
// nobody passed, so every store was dropped and no page was ever a HIT.
it("hands the store to the waitUntil the host put on the request", async () => {
  const { default: server } = (await import("../../../server")) as unknown as {
    default: Entry;
  };
  const kept: Promise<unknown>[] = [];
  const first = await server.fetch(
    Object.assign(request("/faqs"), {
      waitUntil: (work: Promise<unknown>) => void kept.push(work),
    }),
  );
  expect(first.headers.get("x-mhc-cache")).toBe("MISS");
  expect(kept).toHaveLength(1);
  await first.text();
  await Promise.all(kept);
  const second = await server.fetch(request("/faqs"));
  expect(second.headers.get("x-mhc-cache")).toBe("HIT");
  expect(second.headers.get("server-timing")).toContain('store;desc="stored"');
});

it("stores before the response ends when the host gives no waitUntil", async () => {
  const { default: server } = (await import("../../../server")) as unknown as {
    default: Entry;
  };
  await (await server.fetch(request("/compare"))).text();
  const second = await server.fetch(request("/compare"));
  expect(second.headers.get("x-mhc-cache")).toBe("HIT");
});
