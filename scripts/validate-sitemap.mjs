#!/usr/bin/env node
/**
 * Sitemap validator — fails CI/build if any public static route is missing from the sitemap.
 *
 * Reads every route file under src/routes (TanStack file routes, each with
 * createFileRoute("/path")), leaves out private and dynamic paths, server
 * routes, redirects and pages marked indexable: false, and requires the rest
 * to be a <loc> in .cache/sitemap.xml, which scripts/generate-sitemap.ts writes
 * from the same list the site serves.
 *
 * Until 30/12/2026 it looked for the old <Route path="..."> syntax, found no
 * route at all and passed with "covers all 0 public static routes".
 *
 * Exits 1 on any drift so predev/prebuild/CI catch it.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";

const ROOT = resolve(process.cwd());
const ROUTES_DIR = join(ROOT, "src", "routes");
const SITEMAP_PATH = join(ROOT, ".cache", "sitemap.xml");
const BASE_URL = "https://myhealthcheckup.co.uk";

// Pages the sitemap leaves out: PRIVATE_PREFIXES in the list the site serves.
const SITEMAP_SOURCE = join(ROOT, "src", "lib", "seo", "sitemap.ts");
const PRIVATE_PREFIXES = [
  ...(
    /PRIVATE_PREFIXES[^=]*=\s*\[([^\]]*)\]/.exec(
      readFileSync(SITEMAP_SOURCE, "utf8"),
    )?.[1] ?? ""
  ).matchAll(/"([^"]+)"/g),
].map((match) => match[1]);
if (PRIVATE_PREFIXES.length === 0) {
  console.error(`\n✗ No PRIVATE_PREFIXES were found in ${SITEMAP_SOURCE}.`);
  process.exit(1);
}

// Static routes intentionally excluded from the sitemap (redirect shells, wildcards).
const EXPLICIT_EXCLUDES = new Set([
  "/category", // legacy redirect
  "*",
]);

const isPrivate = (p) =>
  PRIVATE_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix + "/"));

const isDynamic = (p) => p.includes("$") || p.includes("*");

/** Every route file, however deep. */
function routeFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)
      ? [path]
      : [];
  });
}

/**
 * path -> what kind of route it is. A page is a route with a component that
 * search engines may index.
 */
function collectRoutes() {
  const routes = new Map();
  for (const file of routeFiles(ROUTES_DIR)) {
    const src = readFileSync(file, "utf8");
    const match = /createFileRoute\(\s*["'`]([^"'`]+)["'`]/.exec(src);
    if (!match) continue;
    const path = match[1].replace(/\/+$/, "") || "/";
    const hasComponent = /\bcomponent\s*:/.test(src);
    routes.set(path, {
      // A redirect or a server route (an API endpoint) renders no page.
      page: hasComponent,
      indexable: !/indexable\s*:\s*false/.test(src),
    });
  }
  return routes;
}

function collectSitemapPaths() {
  const xml = readFileSync(SITEMAP_PATH, "utf8");
  const paths = new Set();
  const re = /<loc>([^<]+)<\/loc>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const url = m[1].trim();
    let path = url;
    try {
      const parsed = new URL(url);
      if (parsed.origin === BASE_URL)
        path = `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
    } catch {
      // not an absolute URL, keep as-is
    }
    paths.add(path);
  }
  return paths;
}

const routes = collectRoutes();
const routePaths = new Set(routes.keys());
const sitemapPaths = collectSitemapPaths();

if (routePaths.size === 0) {
  console.error(
    "\n✗ No route was found under src/routes, so nothing could be checked.",
  );
  process.exit(1);
}

const publicStaticRoutes = [...routes]
  .filter(([, route]) => route.page && route.indexable)
  .map(([p]) => p)
  .filter((p) => !EXPLICIT_EXCLUDES.has(p))
  .filter((p) => !isDynamic(p))
  .filter((p) => !isPrivate(p))
  .sort();

const missing = publicStaticRoutes.filter((p) => !sitemapPaths.has(p));

// Pages made from a data file sit under a dynamic route, so the route list
// cannot see them. Each slug in these files is a page and must be listed.
const DATA_PAGES = [
  ["src/data/symptomPages.ts", "/compare/symptoms/"],
  ["src/data/goalPages.ts", "/compare/goals/"],
  ["src/data/biomarkerGuides.ts", "/guides/"],
];
let dataPages = 0;
for (const [file, prefix] of DATA_PAGES) {
  const src = readFileSync(join(ROOT, file), "utf8");
  const slugs = [...src.matchAll(/^\s{2,4}slug:\s*["']([a-z0-9-]+)["']/gm)].map(
    (m) => m[1],
  );
  if (slugs.length === 0) {
    console.error(`\n✗ No page slug was found in ${file}.`);
    process.exit(1);
  }
  dataPages += slugs.length;
  for (const slug of slugs)
    if (!sitemapPaths.has(prefix + slug)) missing.push(prefix + slug);
}

// Reverse check: sitemap entries with no matching route (excluding dynamic-generated ones).
const stale = [...sitemapPaths]
  .filter((p) => !routePaths.has(p))
  // ignore dynamic-content children (e.g. /guides/foo, /tests/cancer) — those come from data loaders
  .filter((p) => {
    const parent = "/" + p.split("/").filter(Boolean)[0];
    // A dynamic sibling such as /guides/$slug or /provider/$providerId/tests/$testId
    // makes the child a real page.
    for (const r of routePaths)
      if (r.startsWith(parent + "/") && r.includes("$")) return false;
    return true;
  })
  .sort();

let failed = false;

if (missing.length) {
  console.error("\n✗ Sitemap is missing the following public routes:");
  for (const p of missing) console.error(`    ${p}`);
  failed = true;
}

if (stale.length) {
  console.warn("\n⚠ Sitemap contains paths with no matching router entry:");
  for (const p of stale) console.warn(`    ${p}`);
  // stale entries are a warning, not a hard failure — dynamic pages come from data.
}

if (failed) {
  console.error(
    `\nRoutes checked: ${publicStaticRoutes.length} · sitemap <loc>s: ${sitemapPaths.size} · missing: ${missing.length}`,
  );
  console.error(
    "Add the missing paths to listedPages in src/lib/seo/sitemap.ts and rerun `npm run sitemap`.\n",
  );
  process.exit(1);
}

console.log(
  `✓ Sitemap covers all ${publicStaticRoutes.length} public static routes and ${dataPages} symptom, goal and guide pages (${sitemapPaths.size} total <loc>s).`,
);
