/**
 * SEO regression check. Fails (exit 1) when:
 *   1. The sitemap lists an address twice, on the www host, or holds no
 *      provider page or no test page.
 *   2. A site file writes a full address on the www host. The site lives at
 *      the apex, and www only redirects there. A bare host name in a list of
 *      hosts we accept is fine, and so is a test.
 *   3. The root route lost its shared tags, or sets a tag each page owns.
 *   4. The provider and test pages stop using the shared head builders.
 *
 * Canonical and Open Graph tags are not read here, page by page.
 * src/lib/seo/route-metadata.test.ts checks the builders that write them, and
 * scripts/validate-structured-data.mjs checks live provider and test pages.
 *
 * The one warning: the sitemap was built without the database, so its provider
 * and test pages could not be checked.
 *
 * Run:  npm run sitemap && node scripts/seo-regression.mjs
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";

// An address on the www host: plain text search, not URL validation.
const WWW_ADDRESS_RE = /\/\/www\.myhealthcheckup\.co\.uk\b/;
const ROOT = process.cwd();
const APEX = "https://myhealthcheckup.co.uk";

const fail = [];
const warn = [];

// ---- 1. Read sitemap entries ----------------------------------------------
const sitemap = readFileSync(resolve(ROOT, ".cache/sitemap.xml"), "utf8");
const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
  m[1].replace(APEX, ""),
);

if (WWW_ADDRESS_RE.test(sitemap)) {
  fail.push("sitemap.xml still contains www. URLs");
}

// ---- 2. No address on the www host ---------------------------------------
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) out.push(...walk(p));
    else if (/\.(tsx?|jsx?|json|txt)$/.test(name)) out.push(p);
  }
  return out;
}
const siteFiles = walk(resolve(ROOT, "src")).filter(
  (file) => !/\.(test|spec)\.[jt]sx?$|\/__tests__\//.test(file),
);
for (const file of siteFiles) {
  if (WWW_ADDRESS_RE.test(readFileSync(file, "utf8")))
    fail.push(
      `${file.replace(ROOT + "/", "")} writes an address on www.myhealthcheckup.co.uk`,
    );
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
if (/hreflang/i.test(rootRoute))
  fail.push(
    "__root.tsx must not set hreflang: buildRouteHead names each page itself",
  );
if (!rootRoute.includes("application/ld+json"))
  fail.push("__root.tsx missing Organization JSON-LD");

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
console.log(`Source files scanned: ${siteFiles.length}`);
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
