#!/usr/bin/env node
/**
 * Sitemap category slug audit.
 *
 * Audits the `/tests/<slug>` and `?category=<slug>` addresses in
 * the sitemap against the category tables in the database. A sitemap
 * address must hit a category directly: a sitemap must not list an address
 * that redirects.
 *
 * It used to audit navigation links too, by looking for
 * `/compare?category=<slug>` in the header's NavigationItems file. The menu
 * stopped writing links that way, so that half found nothing and still
 * printed a pass. Navigation is now checked where it is defined:
 *   - src/components/header/navigation-links.test.ts (every menu link names
 *     a subcategory its page knows, and every compare link a known category)
 *   - src/lib/ci/__tests__/internal-links-resolve.test.ts (every internal
 *     link resolves to a route)
 *
 * For ambiguous slugs (multiple resolution targets, or aliases that resolve to
 * conflicting categories) the audit prints the matched aliases / patterns and
 * the conflicting destination categories so the taxonomy can be fixed.
 *
 * Required env: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY
 * Exit 0 only when every audited URL resolves cleanly. Exit 1 on any failure,
 * and when the sitemap holds no address to audit.
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";

// Written by scripts/generate-sitemap.ts, with the list the site serves.
const SITEMAP_PATH = ".cache/sitemap.xml";

// Anchored to the path root: /provider/<id>/tests/<uuid> test detail URLs are
// not category slugs and must not be audited as such.
const TESTS_PATH_RE =
  /^(?:https?:\/\/[^/]+)?\/tests\/([a-z0-9-]+)\/?(?:[?#].*)?$/g;

// /tests/<slug> pages with their own route file (e.g. tests.cancer.tsx) are
// canonical pages in their own right; the DB slug redirect only applies to the
// generic tests.$category fallback, so they are not redirected URLs.
const STATIC_TEST_SLUGS = new Set(
  readdirSync("src/routes")
    .map((f) => /^tests\.([a-z0-9-]+)\.tsx$/.exec(f)?.[1])
    .filter(Boolean),
);
const ANY_CAT_QS_RE = /[?&]category=([a-z0-9-]+)/g;

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("✖ Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY");
  process.exit(2);
}

function collectSitemapSlugs() {
  if (!existsSync(SITEMAP_PATH)) {
    console.error(`✖ ${SITEMAP_PATH} not found — generate the sitemap first.`);
    process.exit(2);
  }
  const xml = readFileSync(SITEMAP_PATH, "utf8");
  // Pull just the <loc> contents so we don't catch slugs mentioned in comments.
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const tests = new Set();
  const queries = new Set();
  for (const loc of locs) {
    for (const m of loc.trim().matchAll(TESTS_PATH_RE))
      if (!STATIC_TEST_SLUGS.has(m[1])) tests.add(m[1]);
    for (const m of loc.matchAll(ANY_CAT_QS_RE)) queries.add(m[1]);
  }
  return {
    testsSlugs: [...tests].sort(),
    querySlugs: [...queries].sort(),
  };
}

async function rest(path) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) {
    console.error(
      `✖ Supabase REST ${path} → ${res.status} ${await res.text()}`,
    );
    process.exit(2);
  }
  return res.json();
}

const [cats, reds, aliases] = await Promise.all([
  rest("categories?select=id,slug"),
  rest("category_slug_redirects?select=from_slug,to_slug"),
  rest("category_aliases?select=category_id,alias,match_type"),
]);

const catSet = new Set(cats.map((c) => c.slug));
const catById = new Map(cats.map((c) => [c.id, c.slug]));
const redMap = new Map(reds.map((r) => [r.from_slug, r.to_slug]));
const aliasByCat = new Map();
for (const a of aliases) {
  const slug = catById.get(a.category_id);
  if (!slug) continue;
  if (!aliasByCat.has(slug)) aliasByCat.set(slug, []);
  aliasByCat.get(slug).push(`${a.match_type}:${a.alias}`);
}

// A sitemap address must be a category itself: one that redirects fails.
function resolveSlug(slug) {
  const inCat = catSet.has(slug);
  const inRed = redMap.has(slug);
  const redTarget = redMap.get(slug);
  const redTargetExists = inRed ? catSet.has(redTarget) : false;

  if (inCat && inRed) {
    // The same slug resolves two ways. Surface aliases + both destinations.
    const directAliases = aliasByCat.get(slug) ?? [];
    const targetAliases = redTargetExists
      ? (aliasByCat.get(redTarget) ?? [])
      : [];
    return {
      status: "AMBIGUOUS",
      detail: `category "${slug}" AND redirect→${redTarget}${redTargetExists ? "" : " (target missing)"}`,
      conflicts: [
        { destination: slug, source: "category", aliases: directAliases },
        {
          destination: redTarget,
          source: "redirect",
          aliases: targetAliases,
          targetMissing: !redTargetExists,
        },
      ],
    };
  }
  if (inCat) return { status: "OK", detail: `category "${slug}"` };
  if (inRed) {
    return {
      status: "BROKEN",
      detail: `sitemap URL points at redirect→${redTarget} (sitemaps must list canonical URLs only)`,
    };
  }
  return { status: "BROKEN", detail: "no category and no redirect" };
}

function audit(source, slugs) {
  return slugs.map((slug) => ({ source, slug, ...resolveSlug(slug) }));
}

const { testsSlugs, querySlugs } = collectSitemapSlugs();

const results = [
  ...audit("sitemap ", testsSlugs),
  ...audit("sitemap?", querySlugs),
];

if (results.length === 0) {
  console.error(
    "✖ The sitemap holds no /tests/<slug> or ?category= address, so nothing was audited.",
  );
  process.exit(1);
}

const w = Math.max(...results.map((r) => r.slug.length), 4);
const pad = (s, n) => s + " ".repeat(Math.max(0, n - s.length));

console.log(
  `Audited ${results.length} URLs (sitemap /tests/: ${testsSlugs.length} · sitemap ?category=: ${querySlugs.length})\n`,
);
for (const r of results) {
  const tag = r.status === "OK" ? "✓" : r.status === "AMBIGUOUS" ? "≈" : "✖";
  console.log(
    `  ${tag} [${r.source}] ${pad(r.slug, w)}  ${r.status.padEnd(9)} ${r.detail}`,
  );
  if (r.conflicts) {
    for (const c of r.conflicts) {
      const aliasLine = c.aliases.length
        ? c.aliases.join(", ")
        : "(no aliases)";
      console.log(
        `        └─ ${c.source} → "${c.destination}"${c.targetMissing ? " [MISSING]" : ""}  aliases: ${aliasLine}`,
      );
    }
  }
}

const broken = results.filter((r) => r.status === "BROKEN");
const ambiguous = results.filter((r) => r.status === "AMBIGUOUS");
const ok = results.length - broken.length - ambiguous.length;

console.log(
  `\nSummary: ${ok} ok · ${ambiguous.length} ambiguous · ${broken.length} broken`,
);

if (broken.length || ambiguous.length) {
  console.error(
    "\n✖ Audit failed. Fix the taxonomy or the sitemap entries before deploying.",
  );
  process.exit(1);
}

console.log("\n✓ All sitemap category URLs resolve cleanly.");
