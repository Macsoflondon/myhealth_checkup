import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every internal address written into the code must be a route that exists
 * or a file in public/. Found on 30/12/2026: a menu that linked to /book/<id>
 * (no such route), a table that linked to /<provider>/<test name>, and a
 * helper that built a "not found" address for one provider.
 *
 * The check reads link positions only (to=, href=, navigate(...), redirect
 * and the like), with a literal or a template string that starts with "/".
 * A placeholder stands for one path segment.
 */
const ROOT = process.cwd();

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });

const escapeRe = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ESCAPED_DOT = "\u0000";
const routePatterns: RegExp[] = walk(join(ROOT, "src/routes"))
  .map((file) => relative(join(ROOT, "src/routes"), file))
  .filter((file) => /\.tsx?$/.test(file) && !file.startsWith("__root"))
  .map((file) => {
    const segments = file
      .replace(/\.tsx?$/, "")
      .replace(/\[\.\]/g, ESCAPED_DOT)
      .split(/[./]/)
      .map((s) => s.replaceAll(ESCAPED_DOT, "."))
      .filter((s) => s !== "index" && !s.startsWith("_"));
    const body = segments
      .map((s) =>
        s === "$" ? ".+" : s.startsWith("$") ? "[^/]+" : escapeRe(s),
      )
      .join("/");
    return new RegExp(`^/${body}/?$`);
  });

const publicFiles = new Set(
  walk(join(ROOT, "public")).map(
    (file) => `/${relative(join(ROOT, "public"), file)}`,
  ),
);

/** Addresses that cannot be checked from the text, each with its reason. */
const ALLOWED: Record<string, string> = {
  "src/lib/affiliate/affiliate-tracking.ts|/${path}":
    "rebuilds the address of the page the visitor is on",
  "src/routes/assisted-test-finder.tsx|/find-test${location.searchStr}":
    "/find-test with the visitor's own query string",
  "src/pages/Dashboard.tsx|/health-dashboard${location.search}":
    "/health-dashboard with the visitor's own query string",
};

const LINK =
  /\b(?:to|href|path|url|link|redirectTo|navigate|redirect)\s*(?:=|:|\()\s*\{?\s*(["'`])(\/[^"'`\s]*)\1/g;
const ASSET =
  /\.(png|jpe?g|webp|avif|svg|gif|ico|mp4|webm|pdf|xml|txt|json|css|js|woff2?)$/;
const PLACEHOLDER = "\u0001";

interface Broken {
  file: string;
  line: number;
  target: string;
}

function brokenLinks(): Broken[] {
  const broken: Broken[] = [];
  const sources = walk(join(ROOT, "src")).filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      !/\.test\.|\.spec\.|__tests__|routeTree\.gen|\/integrations\//.test(file),
  );
  for (const file of sources) {
    const text = readFileSync(file, "utf8");
    const name = relative(ROOT, file);
    for (const match of text.matchAll(LINK)) {
      const raw = match[2];
      if (raw.startsWith("//")) continue;
      if (ALLOWED[`${name}|${raw}`]) continue;
      const path =
        raw
          .replace(/\$\{[^}]*\}/g, PLACEHOLDER)
          .split("?")[0]
          .split("#")[0] || "/";
      const line = text.slice(0, match.index).split("\n").length;
      if (ASSET.test(path)) {
        if (
          !path.includes(PLACEHOLDER) &&
          !publicFiles.has(path) &&
          !path.startsWith("/assets/") &&
          !path.startsWith("/src/")
        )
          broken.push({ file: name, line, target: raw });
        continue;
      }
      // A placeholder as the first segment could be anything: not checkable.
      if (path.startsWith(`/${PLACEHOLDER}`)) {
        broken.push({ file: name, line, target: raw });
        continue;
      }
      const candidate = path.replaceAll(PLACEHOLDER, "x");
      if (routePatterns.some((re) => re.test(candidate))) continue;
      if (publicFiles.has(candidate)) continue;
      broken.push({ file: name, line, target: raw });
    }
  }
  return broken;
}

describe("internal links", () => {
  it("finds the routes and the public files", () => {
    expect(routePatterns.length).toBeGreaterThan(100);
    expect(existsSync(join(ROOT, "public/robots.txt"))).toBe(true);
    expect(
      routePatterns.some((re) => re.test("/provider/medichecks/tests/abc")),
    ).toBe(true);
    expect(routePatterns.some((re) => re.test("/book/abc"))).toBe(false);
  });

  it("every address written in src resolves to a route or a public file", () => {
    expect(brokenLinks()).toEqual([]);
  });

  it("has no allowance left over for code that is gone", () => {
    for (const key of Object.keys(ALLOWED)) {
      const [file, target] = key.split("|");
      expect(readFileSync(join(ROOT, file), "utf8"), key).toContain(target);
    }
  });
});
