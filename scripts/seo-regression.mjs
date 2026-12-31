/**
 * SEO regression check.
 *
 * Checks:
 *   1. No `www.myhealthcheckup.co.uk` address in the sitemap or the root
 *      route (failure), or anywhere else under src/ (warning).
 *   2. The root route sets og:type, og:site_name and the Organization
 *      JSON-LD, and leaves og:image and twitter:image to the leaf routes.
 *   3. The provider and test detail routes build their head through the
 *      shared helpers.
 *   4. The sitemap lists provider and test detail pages, with no duplicate.
 *
 * Every page is rendered on the server for every visitor, so there is no
 * separate list of prerendered routes to compare the sitemap with.
 *
 * Run:  bunx tsx scripts/seo-regression.mjs   (or)   node scripts/seo-regression.mjs
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";

// Plain-text search for the old www host anywhere in a file (not URL validation).
const WWW_HOST_RE = /\bwww\.myhealthcheckup\.co\.uk\b/;
const ROOT = process.cwd();
const APEX = "https://myhealthcheckup.co.uk";

const fail = [];
const warn = [];

// ---- 1. Read sitemap entries ----------------------------------------------
const sitemap = readFileSync(resolve(ROOT, "public/sitemap.xml"), "utf8");
const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
  m[1].replace(APEX, ""),
);

if (WWW_HOST_RE.test(sitemap)) {
  fail.push("sitemap.xml still contains www. URLs");
}

// ---- 2. Walk src/ for the old www host -------------------------------------
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) out.push(...walk(p));
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}
const allSrc = walk(resolve(ROOT, "src"));

// Grep every file once for www. leaks
// These files reference the www host only to assert it never ships.
const WWW_GUARD_FILES = [
  "src/lib/seo/structured-data.ts",
  "src/lib/seo/route-metadata.test.ts",
];
for (const f of allSrc) {
  const rel = f.replace(ROOT + "/", "");
  if (WWW_GUARD_FILES.includes(rel)) continue;
  const txt = readFileSync(f, "utf8");
  if (WWW_HOST_RE.test(txt)) {
    warn.push(
      `${f.replace(ROOT + "/", "")} still references www.myhealthcheckup.co.uk`,
    );
  }
}

// ---- 3. Root route sanity -------------------------------------------------
const rootRoute = readFileSync(resolve(ROOT, "src/routes/__root.tsx"), "utf8");
for (const tag of ["og:type", "og:site_name"]) {
  if (!rootRoute.includes(`"${tag}"`)) fail.push(`__root.tsx missing ${tag}`);
}
for (const tag of ["og:image", "twitter:image"]) {
  if (rootRoute.includes(`"${tag}"`))
    fail.push(`__root.tsx must not override leaf-route ${tag}`);
}
if (!rootRoute.includes("application/ld+json"))
  fail.push("__root.tsx missing Organization JSON-LD");
if (WWW_HOST_RE.test(rootRoute)) fail.push("__root.tsx still references www.");

// ---- 4. Dynamic detail routes must build metadata from the shared helpers --
const HELPER_ROUTES = [
  ["src/routes/provider.$providerId.index.tsx", "buildProviderHead"],
  ["src/routes/provider.$providerId.tests.$testId.tsx", "buildTestHead"],
];
for (const [file, helper] of HELPER_ROUTES) {
  const src = readFileSync(resolve(ROOT, file), "utf8");
  if (!src.includes(helper)) {
    fail.push(
      `${file} must build its head via ${helper} so canonical/og:url/JSON-LD stay in sync`,
    );
  }
}

// ---- 5. Sitemap must cover provider and test detail routes ----------------
// The generator marks the sitemap when the database was unreachable at build
// time. That is an environment problem, not a regression — warn, never block
// the build, or an offline/keyless CI run cannot ship at all.
const dynamicUnavailable = sitemap.includes("dynamic-routes: unavailable");
const missing = dynamicUnavailable ? warn : fail;
const providerPaths = sitemapPaths.filter((p) => /^\/provider\/[^/]+$/.test(p));
const testPaths = sitemapPaths.filter((p) =>
  /^\/provider\/[^/]+\/tests\/[^/]+$/.test(p),
);
if (providerPaths.length === 0)
  missing.push("sitemap.xml contains no /provider/:id routes");
if (testPaths.length === 0)
  missing.push("sitemap.xml contains no /provider/:id/tests/:testId routes");
if (new Set(sitemapPaths).size !== sitemapPaths.length) {
  fail.push("sitemap.xml contains duplicate <loc> entries");
}
console.log(
  `Provider pages: ${providerPaths.length}, test detail pages: ${testPaths.length}`,
);

// ---- 6. Report -------------------------------------------------------------
console.log(`Sitemap routes: ${sitemapPaths.length}`);
console.log(`Source files scanned: ${allSrc.length}`);
console.log();

if (warn.length) {
  console.log(`⚠ ${warn.length} warning(s):`);
  for (const w of warn) console.log(`  - ${w}`);
  console.log();
}

if (fail.length) {
  console.log(`✘ ${fail.length} failure(s):`);
  for (const f of fail) console.log(`  - ${f}`);
  process.exit(1);
}

console.log("✔ SEO regression check passed");
