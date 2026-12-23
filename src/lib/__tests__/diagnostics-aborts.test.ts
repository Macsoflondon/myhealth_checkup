import { describe, expect, it } from "vitest";
import { handleAbortDiagnostics } from "@/routes/api/public/diagnostics.aborts";
import {
  beginRequest,
  endRequest,
  withoutQuery,
} from "@/lib/abort-diagnostics";
import { secretsMatch } from "@/lib/server/secrets-match";

const URL_BASE = "https://myhealthcheckup.co.uk/api/public/diagnostics/aborts";
const TOKEN = "a-long-diagnostics-token-for-tests";

const get = (url: string, headers: Record<string, string> = {}) =>
  new Request(url, { headers });

describe("abort diagnostics endpoint", () => {
  it("answers 404 when no token is configured, even with a header", async () => {
    const res = await handleAbortDiagnostics(
      get(URL_BASE, { "x-diagnostics-token": TOKEN }),
      undefined,
    );
    expect(res.status).toBe(404);
  });

  it("answers 404 without the header", async () => {
    const res = await handleAbortDiagnostics(get(URL_BASE), TOKEN);
    expect(res.status).toBe(404);
  });

  it("ignores a token sent in the query string", async () => {
    const res = await handleAbortDiagnostics(
      get(`${URL_BASE}?token=${TOKEN}`),
      TOKEN,
    );
    expect(res.status).toBe(404);
  });

  it("answers 404 for a wrong token", async () => {
    const res = await handleAbortDiagnostics(
      get(URL_BASE, { "x-diagnostics-token": `${TOKEN}x` }),
      TOKEN,
    );
    expect(res.status).toBe(404);
  });

  it("returns the trace, uncached, for the right header", async () => {
    const res = await handleAbortDiagnostics(
      get(URL_BASE, { "x-diagnostics-token": TOKEN }),
      TOKEN,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toHaveProperty("inFlight");
    expect(body).toHaveProperty("recentAborts");
  });
});

describe("abort diagnostics recording", () => {
  it("keeps origin and path but drops query strings and fragments", () => {
    expect(
      withoutQuery("https://myhealthcheckup.co.uk/search?q=thyroid#top"),
    ).toBe("https://myhealthcheckup.co.uk/search");
    expect(withoutQuery(null)).toBeUndefined();
    expect(withoutQuery("not a url")).toBeUndefined();
  });

  it("records in-flight requests without their query strings", async () => {
    const id = beginRequest(
      new Request(
        "https://myhealthcheckup.co.uk/auth/callback?code=secret-code",
        {
          headers: {
            referer: "https://myhealthcheckup.co.uk/search?q=email@example.com",
          },
        },
      ),
    );
    try {
      const res = await handleAbortDiagnostics(
        get(URL_BASE, { "x-diagnostics-token": TOKEN }),
        TOKEN,
      );
      const text = await res.text();
      expect(text).not.toContain("secret-code");
      expect(text).not.toContain("email@example.com");
      expect(text).toContain("/auth/callback");
    } finally {
      endRequest(id);
    }
  });
});

describe("secretsMatch", () => {
  it("matches only identical secrets", async () => {
    expect(await secretsMatch("abc", "abc")).toBe(true);
    expect(await secretsMatch("abc", "abd")).toBe(false);
    expect(await secretsMatch("abc", "abcd")).toBe(false);
    expect(await secretsMatch("", "abc")).toBe(false);
  });
});
