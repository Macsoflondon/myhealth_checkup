import { describe, expect, it } from "vitest";
import {
  CSP_FIELD_MAX,
  sanitiseCspDirective,
  sanitiseCspText,
  sanitiseCspUri,
  summariseCspReports,
} from "../../../../supabase/functions/_shared/csp-sanitise";

describe("CSP report sanitising", () => {
  it("keeps scheme, host and path and drops query strings and fragments", () => {
    expect(
      sanitiseCspUri(
        "https://myhealthcheckup.co.uk/compare/results?ids=a,b&token=secret#frag",
      ),
    ).toBe("https://myhealthcheckup.co.uk/compare/results");
    expect(sanitiseCspUri("https://user:pass@evil.test:8443/p?q=1")).toBe(
      "https://evil.test:8443/p",
    );
  });

  it("replaces email addresses, encoded or not, with [email]", () => {
    expect(sanitiseCspUri("https://x.test/u/jane.doe@example.co.uk/p")).toBe(
      "https://x.test/u/[email]/p",
    );
    expect(sanitiseCspUri("https://x.test/u/jane%40example.com")).toBe(
      "https://x.test/u/[email]",
    );
    expect(sanitiseCspText("img-src jane@example.com")).toBe("img-src [email]");
    expect(sanitiseCspUri("jane@example.com?x=1")).toBe("[email]");
  });

  it("keeps a directive's name and turns invented text into one value", () => {
    expect(sanitiseCspDirective("script-src-elem")).toBe("script-src-elem");
    expect(sanitiseCspDirective("  IMG-SRC  ")).toBe("img-src");
    // Older browsers send the whole policy line.
    expect(
      sanitiseCspDirective("script-src 'self' https://consent.cookiebot.com"),
    ).toBe("script-src");
    // Each invented directive used to open an incident of its own.
    for (const text of [
      "made-up-1",
      "made-up-2",
      "jane@example.com",
      "x".repeat(900),
    ])
      expect(sanitiseCspDirective(text)).toBe("other");
    expect(sanitiseCspDirective("")).toBeNull();
    expect(sanitiseCspDirective(undefined)).toBeNull();
    expect(
      summariseCspReports({
        "csp-report": { "violated-directive": "anything-goes" },
      })[0]?.directive,
    ).toBe("other");
  });

  it("caps every field at 300 characters", () => {
    const long = `https://x.test/${"a".repeat(2000)}`;
    expect(sanitiseCspUri(long)?.length).toBe(CSP_FIELD_MAX);
    expect(sanitiseCspText("d".repeat(2000))?.length).toBe(CSP_FIELD_MAX);
  });

  it("keeps opaque schemes and browser keywords without payloads", () => {
    expect(sanitiseCspUri("data:text/html;base64,AAAA")).toBe("data:");
    expect(sanitiseCspUri("inline")).toBe("inline");
    expect(sanitiseCspUri("")).toBeNull();
    expect(sanitiseCspUri(42)).toBeNull();
  });

  it("summarises both report formats from sanitised fields only", () => {
    const legacy = {
      "csp-report": {
        "document-uri": "https://site.test/page?email=a@b.com",
        "blocked-uri": "https://cdn.test/x.png?v=1",
        "violated-directive": "img-src",
      },
    };
    const modern = [
      {
        type: "csp-violation",
        url: "https://site.test/other?x=1",
        body: {
          blockedURL: "https://cdn.test/y.js#h",
          effectiveDirective: "script-src-elem",
          disposition: "enforce",
        },
      },
      { type: "deprecation", body: {} },
    ];
    expect(summariseCspReports(legacy)).toEqual([
      {
        directive: "img-src",
        blockedUri: "https://cdn.test/x.png",
        documentUri: "https://site.test/page",
        disposition: null,
      },
    ]);
    expect(summariseCspReports(modern)).toEqual([
      {
        directive: "script-src-elem",
        blockedUri: "https://cdn.test/y.js",
        documentUri: "https://site.test/other",
        disposition: "enforce",
      },
    ]);
    expect(JSON.stringify(summariseCspReports(legacy))).not.toContain(
      "a@b.com",
    );
  });
});
