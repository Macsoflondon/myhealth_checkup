#!/usr/bin/env node
/**
 * Checks every provider's listed tests against the category pages.
 * Fails (exit 1) if a listed test has no category, if its category has no row
 * in category_pages or that row's address has no route, or if more than 60% of
 * a provider's tests sit on general health: a sign that its sections are not
 * being placed.
 *
 * A category's page is category_pages.page_path. That is often not
 * /tests/<category>: sexual health tests are on /compare?category=sexual-health.
 *
 * Usage:  node scripts/audit-provider-taxonomy.mjs
 *
 * Reads SUPABASE_URL and SUPABASE_ANON_KEY (or VITE_ equivalents).
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const key =
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  console.error("Missing SUPABASE_URL / SUPABASE_ANON_KEY");
  process.exit(2);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const GENERAL_THRESHOLD = 0.6;
const PAGE = 1000;

const tests = [];
for (let from = 0; ; from += PAGE) {
  const { data, error } = await sb
    .from("provider_tests")
    .select("id,provider_id,test_name,canonical_category")
    .eq("is_active", true)
    .order("id")
    .range(from, from + PAGE - 1);
  if (error) throw error;
  tests.push(...data);
  if (data.length < PAGE) break;
}

const { data: pages, error: pagesError } = await sb
  .from("category_pages")
  .select("slug,page_path");
if (pagesError) throw pagesError;
const pagePaths = new Map(pages.map((page) => [page.slug, page.page_path]));

// /tests/$category serves only the slugs in this file; any other is a 404.
const landingSlugs = new Set(
  [
    ...readFileSync("src/data/categoryContent.ts", "utf8").matchAll(
      /^ {4}slug: "([a-z0-9-]+)"/gm,
    ),
  ].map((match) => match[1]),
);
/** Whether a route file, or the category landing page, answers an address. */
function hasRoute(address) {
  const path = address.split("?")[0].replace(/^\/|\/$/g, "");
  const file = `src/routes/${path.replaceAll("/", ".")}`;
  if (existsSync(`${file}.tsx`) || existsSync(`${file}.index.tsx`)) return true;
  const landing = /^tests\/([a-z0-9-]+)$/.exec(path);
  return landing !== null && landingSlugs.has(landing[1]);
}

const byProvider = new Map();
const byCategory = new Map();
const unplaced = [];
for (const test of tests) {
  const row = byProvider.get(test.provider_id) ?? {
    listed: 0,
    unplaced: 0,
    general: 0,
  };
  row.listed++;
  if (!test.canonical_category) {
    row.unplaced++;
    unplaced.push(test);
  } else {
    byCategory.set(
      test.canonical_category,
      (byCategory.get(test.canonical_category) ?? 0) + 1,
    );
    if (test.canonical_category === "general-health") row.general++;
  }
  byProvider.set(test.provider_id, row);
}

let failed = tests.length === 0;
console.log(
  `\nCategory audit (${tests.length} listed tests, ${byProvider.size} providers)\n`,
);
console.log(
  "provider".padEnd(28),
  "listed".padStart(7),
  "no category".padStart(12),
  "general health".padStart(15),
);
for (const [provider, row] of [...byProvider.entries()].sort()) {
  const bad = row.unplaced > 0 || row.general / row.listed > GENERAL_THRESHOLD;
  failed ||= bad;
  console.log(
    provider.padEnd(28),
    String(row.listed).padStart(7),
    String(row.unplaced).padStart(12),
    String(row.general).padStart(15),
    bad ? " ✗" : "",
  );
}

if (unplaced.length) {
  console.log(`\nTests with no category (${unplaced.length}):`);
  for (const test of unplaced.slice(0, 25))
    console.log(`  - [${test.provider_id}] ${test.test_name} (${test.id})`);
  if (unplaced.length > 25) console.log(`  …and ${unplaced.length - 25} more`);
}

let pageless = 0;
console.log("\ncategory".padEnd(29), "listed".padStart(7), "  page");
for (const [category, listed] of [...byCategory.entries()].sort()) {
  const address = pagePaths.get(category);
  const problem = !address
    ? "✗ no row in category_pages"
    : !hasRoute(address)
      ? `✗ ${address} has no route`
      : null;
  if (problem) pageless += listed;
  console.log(
    category.padEnd(28),
    String(listed).padStart(7),
    ` ${problem ?? address}`,
  );
}
if (pageless) {
  failed = true;
  console.log(`\n${pageless} listed tests are in a category with no page.`);
}

console.log(
  failed
    ? "\n✗ Audit failed. Place the tests in Crux Control, Audit centre, Category normaliser. A category with no page needs a category_pages row whose address has a route.\n"
    : "\n✓ Every listed test is in a category whose page exists.\n",
);
process.exit(failed ? 1 : 0);
