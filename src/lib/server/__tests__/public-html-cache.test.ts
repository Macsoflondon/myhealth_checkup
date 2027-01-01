import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  HTML_FRESH_SECONDS,
  HTML_STALE_SECONDS,
  executableInlineScripts,
  hasCredentials,
  htmlCacheKey,
  isCacheablePublicPath,
  platformWaitUntil,
  serveWithHtmlCache,
  type HtmlCacheStore,
} from "../public-html-cache";
import {
  applySecurityHeadersForRequest,
  buildSecurityHeaders,
} from "../../security-headers";

const HOST = "myhealthcheckup.co.uk";
const NONCE = "AAAAAAAAAAAAAAAAAAAAAA==";

const page = (marker: string, nonce = NONCE) =>
  `<!DOCTYPE html><html><head>` +
  `<script nonce="${nonce}" type="application/ld+json">{"@type":"WebPage"}</script>` +
  `<link rel="modulepreload" nonce="${nonce}" href="/assets/a.js"/>` +
  `<script nonce="${nonce}">window.first=1;\r\nwindow.second=2;</script>` +
  `</head><body><h1>${marker}</h1>` +
  `<script nonce="${nonce}" data-tsr-stream-part="">$_TSR.router={page:"${marker}",key:"a\0b"}</script>` +
  `<script nonce="${nonce}" type="module" async="" src="/assets/index.js"></script>` +
  `<script nonce="${nonce}">document.currentScript.remove()</script>` +
  `</body></html>`;

const rendered = (
  marker: string,
  path = "/",
  extra: Record<string, string> = {},
  status = 200,
) =>
  new Response(page(marker), {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...buildSecurityHeaders(HOST, path, NONCE),
      "cache-control": "private, no-cache, max-age=0",
      ...extra,
    },
  });

function harness() {
  const pages = new Map<
    string,
    { body: string; headers: [string, string][] }
  >();
  const store: HtmlCacheStore = {
    match: async (url) => {
      const hit = pages.get(url);
      return hit ? new Response(hit.body, { headers: hit.headers }) : undefined;
    },
    put: async (url, response) => {
      pages.set(url, {
        body: await response.text(),
        headers: [...response.headers],
      });
    },
  };
  let now = 1_800_000_000_000;
  const pending: Promise<unknown>[] = [];
  let renders = 0;
  const serve = async (
    request: Request,
    make: (count: number) => Response = (count) => rendered(`render ${count}`),
    buildId = "build-1",
  ) => {
    const result = await serveWithHtmlCache(
      request,
      async () => make(++renders),
      {
        store,
        buildId,
        now: () => now,
        waitUntil: (work) => void pending.push(work),
      },
    );
    const body = await result.response.text();
    await Promise.all(pending.splice(0));
    return { ...result, body };
  };
  return {
    pages,
    serve,
    renders: () => renders,
    advance: (seconds: number) => void (now += seconds * 1000),
  };
}

const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://${HOST}${path}`, { headers });

const sha256 = (text: string) =>
  `sha256-${createHash("sha256").update(text, "utf8").digest("base64")}`;

const scriptSrc = (response: Response) =>
  /script-src ([^;]*)/.exec(
    response.headers.get("content-security-policy") ?? "",
  )?.[1] ?? "";

describe("public page cache: who is served from it", () => {
  it("serves a signed-out visitor from the stored page", async () => {
    const h = harness();
    expect((await h.serve(get("/"))).status).toBe("MISS");
    const second = await h.serve(get("/"));
    expect(second.status).toBe("HIT");
    expect(second.body).toContain("render 1");
    expect(h.renders()).toBe(1);
  });

  it("never serves or stores a page for a signed-in request", async () => {
    const h = harness();
    const signedIn: Record<string, string>[] = [
      { cookie: "sb-clvuioagsgfadynuvodj-auth-token=abc" },
      { cookie: "CookieConsent=1; sb-clvuioagsgfadynuvodj-auth-token.0=abc" },
      { authorization: "Bearer abc" },
      { cookie: "session=abc" },
    ];
    // Nothing is stored when the signed-in request comes first.
    for (const headers of signedIn)
      expect((await h.serve(get("/", headers))).status).toBe("BYPASS");
    expect(h.pages.size).toBe(0);
    // And a stored page is never used to answer one.
    await h.serve(get("/"));
    expect(h.pages.size).toBe(1);
    const before = h.renders();
    for (const headers of signedIn) {
      const result = await h.serve(get("/", headers));
      expect(result.status).toBe("BYPASS");
      expect(result.response.headers.get("x-mhc-cache")).toBeNull();
      expect(result.response.headers.get("content-security-policy")).toContain(
        `'nonce-${NONCE}'`,
      );
    }
    expect(h.renders()).toBe(before + signedIn.length);
    expect(hasCredentials(new Headers({ cookie: "CookieConsent=1" }))).toBe(
      false,
    );
  });

  it("never caches admin, account, API, server-function or sign-in paths", async () => {
    const h = harness();
    const paths = [
      "/admin",
      "/admin/login",
      "/control",
      "/control/scrapers",
      "/api/public/assistant",
      "/_serverFn/abc",
      "/account",
      "/portal",
      "/dashboard",
      "/health-dashboard",
      "/profile",
      "/auth",
      "/reset-password",
      "/notification-history",
      "/.lovable/oauth/consent",
      "/sitemap.xml",
    ];
    for (const path of paths) {
      expect(isCacheablePublicPath(path), path).toBe(false);
      await h.serve(get(path), () => rendered("private", path));
      expect((await h.serve(get(path))).status, path).toBe("BYPASS");
    }
    expect(h.pages.size).toBe(0);
    for (const path of ["/", "/tests/cancer", "/wellness", "/compare"])
      expect(isCacheablePublicPath(path), path).toBe(true);
  });

  it("only caches GET on production hosts, and separates builds", async () => {
    expect(
      htmlCacheKey(new Request(`https://${HOST}/`, { method: "POST" }), "b"),
    ).toBeNull();
    expect(
      htmlCacheKey(new Request("https://id-preview--abc.lovable.app/"), "b"),
    ).toBeNull();
    expect(htmlCacheKey(get("/", { range: "bytes=0-1" }), "b")).toBeNull();
    expect(htmlCacheKey(get("/"), "b1")).not.toBe(htmlCacheKey(get("/"), "b2"));
    // Campaign tags share one copy; a real filter gets its own.
    expect(htmlCacheKey(get("/?utm_source=x&gclid=1"), "b")).toBe(
      htmlCacheKey(get("/"), "b"),
    );
    expect(htmlCacheKey(get("/wellness?subcategory=sleep"), "b")).not.toBe(
      htmlCacheKey(get("/wellness"), "b"),
    );
    const h = harness();
    await h.serve(get("/"), undefined, "build-1");
    expect((await h.serve(get("/"), undefined, "build-2")).status).toBe("MISS");
  });

  it("does not store errors, redirects, cookies, no-store or failed-catalogue pages", async () => {
    const h = harness();
    const cases: Array<() => Response> = [
      () => rendered("x", "/", {}, 404),
      () => rendered("x", "/", {}, 500),
      () => rendered("x", "/", { "set-cookie": "a=1" }),
      () => rendered("x", "/", { "cache-control": "private, no-store" }),
      () => rendered("x", "/", { "x-mhc-degraded": "1" }),
      () =>
        new Response("{}", { headers: { "content-type": "application/json" } }),
      () =>
        new Response("<html></html>", {
          headers: { "content-type": "text/html" },
        }),
    ];
    for (const make of cases) await h.serve(get("/"), make);
    expect(h.pages.size).toBe(0);
  });
});

describe("public page cache: script policy of a stored page", () => {
  it("lists exactly the hashes of the inline scripts in the body it serves", async () => {
    const h = harness();
    const miss = await h.serve(get("/"));
    // The visitor who triggered the render still gets the nonce policy.
    expect(scriptSrc(miss.response)).toContain(`'nonce-${NONCE}'`);
    expect(miss.body).toContain(`nonce="${NONCE}"`);

    const hit = await h.serve(get("/"));
    expect(hit.body).not.toContain("nonce=");
    const policy = scriptSrc(hit.response);
    expect(policy).not.toContain("nonce-");
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("strict-dynamic");

    const inline = executableInlineScripts(hit.body);
    // Three scripts run; the JSON-LD block and the src script need no hash.
    expect(inline).toHaveLength(3);
    const expected = inline.map(sha256);
    const listed = policy.match(/'sha256-[^']+'/g) ?? [];
    expect(listed.sort()).toEqual(expected.map((hash) => `'${hash}'`).sort());
    // Hashed as the browser's parser sees it: CRLF becomes LF and a NUL
    // character (the router's state contains one) becomes U+FFFD.
    expect(expected).toContain(sha256("window.first=1;\nwindow.second=2;"));
    expect(expected).toContain(
      sha256('$_TSR.router={page:"render 1",key:"a\uFFFDb"}'),
    );
    expect(policy.startsWith("'self' 'sha256-")).toBe(true);
    expect(policy).toContain("https://consent.cookiebot.com");
  });

  it("ends an inline script where a browser does, whatever its end tag holds", () => {
    expect(
      executableInlineScripts(
        "<script>one()</script\t\n bar><p>between</p>" +
          "<script>two()</script/><script>three()</script >",
      ),
    ).toEqual(["one()", "two()", "three()"]);
    // "</scripty>" is not an end tag, so the script runs on to the next one.
    expect(
      executableInlineScripts("<script>a()</scripty>b()</script>"),
    ).toEqual(["a()</scripty>b()"]);
  });

  it("does not hash an injected script that lacked the response nonce", async () => {
    const h = harness();
    const authorised = "window.authorised=1;";
    const injected = "window.injected=1;";
    const html =
      `<!DOCTYPE html><html><head>` +
      `<script nonce="${NONCE}">${authorised}</script>` +
      `<script>${injected}</script>` +
      `</head><body>safe</body></html>`;
    const make = () =>
      new Response(html, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...buildSecurityHeaders(HOST, "/", NONCE),
          "cache-control": "private, no-cache, max-age=0",
        },
      });

    expect((await h.serve(get("/"), make)).status).toBe("MISS");
    const hit = await h.serve(get("/"), make);
    expect(hit.status).toBe("HIT");
    const listed = scriptSrc(hit.response).match(/'sha256-[^']+'/g) ?? [];
    expect(listed).toEqual([`'${sha256(authorised)}'`]);
    expect(listed).not.toContain(`'${sha256(injected)}'`);
    // The unauthorised text remains in the page, but its policy has no hash.
    expect(hit.body).toContain(injected);
    expect(hit.body).not.toContain(`nonce="${NONCE}"`);
  });

  it("keeps every security header on a page served from the cache", async () => {
    const h = harness();
    await h.serve(get("/tests/cancer"), () => rendered("c", "/tests/cancer"));
    const request = get("/tests/cancer");
    const hit = await h.serve(request);
    expect(hit.status).toBe("HIT");
    // src/server.ts passes every response through this once more.
    const out = applySecurityHeadersForRequest(hit.response, request);
    const header = (name: string) => out.headers.get(name) ?? "";
    expect(header("content-security-policy")).toContain("'sha256-");
    expect(header("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
    expect(header("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
    expect(header("x-frame-options")).toBe("DENY");
    expect(header("x-content-type-options")).toBe("nosniff");
    expect(header("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(header("permissions-policy")).toContain("camera=()");
    // Browsers and any proxy in between never keep the page themselves.
    expect(header("cache-control")).toBe("private, no-cache, max-age=0");
    expect(header("x-mhc-rendered-at")).toBe("");
  });

  it("ignores script hashes on admin surfaces and malformed hashes", () => {
    const good = `sha256-${"A".repeat(43)}=`;
    const csp = (path: string, hashes: string[]) =>
      buildSecurityHeaders(HOST, path, undefined, hashes)[
        "Content-Security-Policy"
      ] ?? "";
    expect(csp("/", [good])).toContain(`'${good}'`);
    expect(csp("/control", [good])).not.toContain("sha256-");
    const scripts = (policy: string) =>
      /script-src ([^;]*)/.exec(policy)?.[1] ?? "";
    for (const bad of ["sha256-x' 'unsafe-inline", "'unsafe-inline'", "*"])
      expect(scripts(csp("/", [bad]))).toBe(
        "'self' https://consent.cookiebot.com https://consentcdn.cookiebot.com",
      );
  });
});

describe("public page cache: freshness", () => {
  it("is fresh for five minutes, then serves the old page while it refreshes", async () => {
    const h = harness();
    await h.serve(get("/"));
    h.advance(HTML_FRESH_SECONDS - 1);
    expect((await h.serve(get("/"))).status).toBe("HIT");
    expect(h.renders()).toBe(1);

    h.advance(1);
    const stale = await h.serve(get("/"));
    expect(stale.status).toBe("STALE");
    expect(stale.body).toContain("render 1");
    // The refresh ran in the background and replaced the stored page.
    expect(h.renders()).toBe(2);
    const next = await h.serve(get("/"));
    expect(next.status).toBe("HIT");
    expect(next.body).toContain("render 2");
    // Its policy matches the new body, not the old one.
    expect(scriptSrc(next.response)).toContain(
      sha256('$_TSR.router={page:"render 2",key:"a\uFFFDb"}'),
    );
  });

  it("keeps the old page when the refresh fails, and renders again after six hours", async () => {
    expect(HTML_STALE_SECONDS).toBe(6 * 60 * 60);
    const h = harness();
    await h.serve(get("/"));
    h.advance(HTML_FRESH_SECONDS + 10);
    const stale = await h.serve(get("/"), () =>
      rendered("broken", "/", {}, 500),
    );
    expect(stale.status).toBe("STALE");
    expect(stale.body).toContain("render 1");
    h.advance(HTML_STALE_SECONDS);
    const expired = await h.serve(get("/"));
    expect(expired.status).toBe("MISS");
    expect(expired.body).toContain("render 3");
  });

  it("renders normally when the cache is unavailable or broken", async () => {
    const render = vi.fn(async () => rendered("plain"));
    const off = await serveWithHtmlCache(get("/"), render, {
      store: null,
      buildId: "b",
      now: Date.now,
      waitUntil: () => undefined,
    });
    expect(off.status).toBe("BYPASS");
    const broken: HtmlCacheStore = {
      match: async () => {
        throw new Error("cache down");
      },
      put: async () => {
        throw new Error("cache down");
      },
    };
    const pending: Promise<unknown>[] = [];
    const result = await serveWithHtmlCache(get("/"), render, {
      store: broken,
      buildId: "b",
      now: Date.now,
      waitUntil: (work) => void pending.push(work),
    });
    expect(result.status).toBe("MISS");
    expect(await result.response.text()).toContain("plain");
    await Promise.all(pending);
  });
});

describe("responses that are never cached anywhere", () => {
  it("answers /control and account pages with private, no-store", () => {
    for (const path of [
      "/control",
      "/control/scrapers",
      "/admin/login",
      "/portal",
    ]) {
      const out = applySecurityHeadersForRequest(
        new Response("<html></html>", {
          headers: { "content-type": "text/html" },
        }),
        get(path),
        NONCE,
      );
      expect(out.headers.get("cache-control"), path).toBe("private, no-store");
    }
  });

  it("defaults API routes and server functions to private, no-store", () => {
    const api = applySecurityHeadersForRequest(
      new Response("{}", { headers: { "content-type": "application/json" } }),
      get("/api/public/assistant"),
    );
    expect(api.headers.get("cache-control")).toBe("private, no-store");
    const fn = applySecurityHeadersForRequest(
      new Response("{}"),
      get("/_serverFn/abc"),
    );
    expect(fn.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("public page cache: what became of a store", () => {
  const outcomes = async (store: HtmlCacheStore, html?: string) => {
    const seen: string[] = [];
    const work: Promise<unknown>[] = [];
    const { response } = await serveWithHtmlCache(
      get("/"),
      async () => {
        const page = rendered("one");
        return html === undefined ? page : new Response(html, page);
      },
      {
        store,
        buildId: "b",
        now: () => 0,
        waitUntil: (promise) => void work.push(promise),
        onStore: (outcome) => void seen.push(outcome),
      },
    );
    await response.text();
    await Promise.all(work);
    return seen;
  };
  const empty = { match: async () => undefined };

  it("tells a stored page from a refused one and an unusable one", async () => {
    expect(await outcomes({ ...empty, put: async () => undefined })).toEqual([
      "stored",
    ]);
    expect(
      await outcomes({
        ...empty,
        put: async () => Promise.reject(new Error("no")),
      }),
    ).toEqual(["refused"]);
    expect(
      await outcomes(
        { ...empty, put: async () => undefined },
        "<html>cut short",
      ),
    ).toEqual(["unusable"]);
  });
});

describe("public page cache: the store finishes on every host", () => {
  const memoryStore = (delayMs = 0) => {
    const pages = new Map<string, Response>();
    const store: HtmlCacheStore = {
      match: async (url) => pages.get(url)?.clone(),
      put: async (url, response) => {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        pages.set(url, response);
      },
    };
    return { pages, store };
  };

  it("finds waitUntil on the context, on the request, or on its runtime", () => {
    const work = Promise.resolve();
    const make = () => {
      const seen: unknown[] = [];
      const owner = {
        seen,
        waitUntil(this: { seen: unknown[] }, p: Promise<unknown>) {
          this.seen.push(p);
        },
      };
      return owner;
    };
    const ctx = make();
    platformWaitUntil(get("/"), ctx)?.(work);
    expect(ctx.seen).toEqual([work]);

    // What Nitro's Cloudflare handler does: waitUntil goes on the request and
    // the server entry is called with nothing else.
    const seen: unknown[] = [];
    const onRequest = Object.assign(get("/"), {
      waitUntil: (p: Promise<unknown>) => void seen.push(p),
    });
    platformWaitUntil(onRequest, undefined)?.(work);
    expect(seen).toEqual([work]);

    const context = make();
    const onRuntime = Object.assign(get("/"), {
      waitUntil: undefined,
      runtime: { name: "cloudflare", cloudflare: { context } },
    });
    platformWaitUntil(onRuntime, undefined)?.(work);
    expect(context.seen).toEqual([work]);

    expect(platformWaitUntil(get("/"), undefined)).toBeNull();
    expect(platformWaitUntil(get("/"), {})).toBeNull();
  });

  it("stores the page before the response ends when nothing keeps work alive", async () => {
    const { pages, store } = memoryStore(20);
    const deps = {
      store,
      buildId: "b",
      now: () => 0,
      waitUntil: null,
    };
    const first = await serveWithHtmlCache(
      get("/"),
      async () => rendered("one"),
      deps,
    );
    // The page itself is not held back: its bytes arrive before the store.
    const reader = first.response.body!.getReader();
    const chunk = await reader.read();
    expect(new TextDecoder().decode(chunk.value)).toContain("one");
    expect(pages.size).toBe(0);
    expect((await reader.read()).done).toBe(true);
    // The host may drop everything from here on.
    expect(pages.size).toBe(1);
    const second = await serveWithHtmlCache(
      get("/"),
      async () => rendered("two"),
      deps,
    );
    expect(second.status).toBe("HIT");
  });

  it("ends the response within a second or so when the cache never answers", async () => {
    vi.useFakeTimers();
    try {
      const { response } = await serveWithHtmlCache(
        get("/"),
        async () => rendered("one"),
        {
          store: {
            match: async () => undefined,
            put: () => new Promise<void>(() => undefined),
          },
          buildId: "b",
          now: () => 0,
          waitUntil: null,
        },
      );
      const text = response.text();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await text).toContain("one");
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders an old page again when nothing could refresh it afterwards", async () => {
    const { store } = memoryStore();
    let now = 0;
    const visit = async (marker: string) => {
      const result = await serveWithHtmlCache(
        get("/"),
        async () => rendered(marker),
        { store, buildId: "b", now: () => now, waitUntil: null },
      );
      return { status: result.status, body: await result.response.text() };
    };
    await visit("one");
    now = (HTML_FRESH_SECONDS + 1) * 1000;
    const later = await visit("two");
    expect(later.status).toBe("MISS");
    expect(later.body).toContain("two");
    expect((await visit("three")).body).toContain("two");
  });

  it("stores no header that makes a cache refuse or skip the copy", async () => {
    const { pages, store } = memoryStore();
    const { response } = await serveWithHtmlCache(
      get("/"),
      async () =>
        rendered("one", "/", {
          vary: "*",
          expires: "0",
          pragma: "no-cache",
          "cdn-cache-control": "no-store",
          "surrogate-control": "no-store",
        }),
      { store, buildId: "b", now: () => 0, waitUntil: null },
    );
    await response.text();
    const [entry] = [...pages.values()];
    expect(entry?.status).toBe(200);
    expect(entry?.headers.get("cache-control")).toBe(
      `public, max-age=${HTML_STALE_SECONDS}`,
    );
    for (const name of [
      "vary",
      "set-cookie",
      "expires",
      "pragma",
      "cdn-cache-control",
      "surrogate-control",
    ])
      expect(entry?.headers.has(name), name).toBe(false);
  });

  it("gives two visitors with different headers one key", () => {
    const plain = htmlCacheKey(get("/faqs"), "b");
    expect(plain).not.toBeNull();
    for (const headers of [
      { "user-agent": "a", "accept-language": "fr" },
      { "accept-encoding": "br", cookie: "CookieConsent=1; __cf_bm=x" },
      { "cf-ray": "1-LHR", "cf-connecting-ip": "192.0.2.1" },
      { "x-forwarded-host": `${HOST}, inner.example` },
    ] as Record<string, string>[])
      expect(htmlCacheKey(get("/faqs", headers), "b")).toBe(plain);
    expect(htmlCacheKey(get("/faqs?utm_source=x&gclid=1"), "b")).toBe(plain);
  });

  it("says a page that may not be stored was skipped", async () => {
    const seen: string[] = [];
    await serveWithHtmlCache(
      get("/"),
      async () => rendered("one", "/", { "x-mhc-degraded": "1" }),
      {
        store: memoryStore().store,
        buildId: "b",
        now: () => 0,
        waitUntil: null,
        onStore: (outcome) => void seen.push(outcome),
      },
    );
    expect(seen).toEqual(["skipped"]);
  });
});

describe("the live host's calling convention", () => {
  // If a Nitro update starts passing the context, or stops putting waitUntil
  // on the request, platformWaitUntil must be read again.
  it("Nitro puts waitUntil on the request and passes the request alone", () => {
    const read = (path: string) =>
      readFileSync(`node_modules/nitro/dist/${path}`, "utf8");
    expect(read("presets/cloudflare/runtime/_module-handler.mjs")).toContain(
      "req.waitUntil = ctx.context?.waitUntil.bind(ctx.context)",
    );
    expect(read("runtime/internal/vite/ssr-renderer.mjs")).toContain(
      'fetchViteEnv("ssr", req)',
    );
  });
});

describe("what a visitor typed or picked", () => {
  const key = (address: string) =>
    htmlCacheKey(new Request(`https://${HOST}${address}`), "b");

  it("is never kept in the page cache", () => {
    for (const address of [
      "/search?q=hiv+test",
      "/compare?search=ferritin",
      "/compare?category=thyroid&search=ferritin",
      "/compare/results?ids=ef460159-82b6-4407-bca1-467ebad44d1f",
      "/contact?test=ef460159-82b6-4407-bca1-467ebad44d1f",
      "/faqs?anything=1",
      "/faqs?mytype=hiv",
      "/compare?categoryname=hiv",
    ])
      expect(key(address), address).toBeNull();
  });

  it("leaves the pages the site links to in the cache", () => {
    for (const address of [
      "/tests/heart?subcategory=cholesterol",
      "/compare?category=liver",
      "/compare/results?panel=thyroid",
      "/faqs?utm_source=newsletter",
    ])
      expect(key(address), address).not.toBeNull();
  });
});
