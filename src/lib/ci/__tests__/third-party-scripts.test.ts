/**
 * A script from another company can read the sign-in tokens this origin keeps
 * in localStorage. So such a script is added in one place, which asks
 * mayLoadThirdPartyScript() first, and an admin or account page opens no
 * connection to its host.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (directory: string): string[] =>
  readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec)\./.test(file))
    .map((file) => join(directory, file).replaceAll("\\", "/"));

/** Code that adds a script element, or renders one with an outside address. */
const addsScript = (source: string): boolean =>
  /createElement(?:NS)?\(\s*(?:"[^"]*",\s*)?["'`]script["'`]/.test(source) ||
  // The word kept in a constant first.
  (/=\s*["'`]script["'`]/.test(source) &&
    /createElement\(\s*\w/.test(source)) ||
  /<script\b[^>]*\bsrc=(?:\{|["'](?:https?:)?\/\/)/.test(source) ||
  /\bsrc:\s*["'`](?:https?:)?\/\/[^"'`]*\.js\b/.test(source) ||
  /\bimport\(\s*(?:\/\*[^*]*\*\/\s*)?["'`]https?:/.test(source);

describe("scripts from other hosts", () => {
  it("the guard sees each way of adding one", () => {
    for (const source of [
      'document.createElement("script")',
      'const T = "script"; document.createElement(T)',
      '<script async src="https://x.test/a.js" />',
      "<script src={url} />",
      '{ src: "https://x.test/tag.js", async: true }',
      'await import("https://x.test/a.js")',
    ])
      expect(addsScript(source), source).toBe(true);
    expect(addsScript('<script type="application/ld+json">')).toBe(false);
  });

  it("only the consent banner is added, behind the session check", () => {
    expect(
      files("src").filter((file) => addsScript(readFileSync(file, "utf8"))),
    ).toEqual(["src/lib/consent.ts"]);
    const loader = readFileSync("src/lib/consent.ts", "utf8");
    const body = loader.slice(loader.indexOf("function loadCookiebot(): void"));
    const asks = body.indexOf("mayLoadThirdPartyScript(");
    expect(asks).toBeGreaterThan(0);
    expect(asks).toBeLessThan(body.indexOf('createElement("script")'));
  });

  it("admin and account pages open no connection to its host and show no assistant", () => {
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    const links = root.slice(
      root.indexOf("links: ["),
      root.indexOf("scripts: ["),
    );
    expect(links).toMatch(
      /\.\.\.\(isTrackingFreePath\(matches\.at\(-1\)[^)]*\)\s*\?\s*\[\]\s*:\s*\[[^\]]*cookiebot[^\]]*\]\)/,
    );
    expect(links.match(/cookiebot\.com/g)).toHaveLength(2);
    expect(root).toContain("{showsAssistant && <SiteAssistant />}");
    // One rule for what an admin page is, whatever the case of the address.
    expect(root).toContain("isAdminSurfacePath(s.location.pathname)");
    expect(root).not.toMatch(/\(control\|admin\)/);
  });
});
