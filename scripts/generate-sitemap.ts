// Writes the sitemap to .cache/sitemap.xml for the checks that read it:
// validate-sitemap, seo-regression and audit-nav-slugs. Nothing here is
// published: src/routes/sitemap[.]xml.ts answers /sitemap.xml from the live
// catalogue, with the same list (src/lib/seo/sitemap.ts).
//
// Until 30/12/2026 this wrote public/sitemap.xml, which was both committed and
// published. A failed database read during a publish shipped it without its
// 774 test and provider pages until the next publish.

import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  readAllTests,
  renderSitemap,
  sitemapEntries,
  SITEMAP_TEST_COLUMNS,
  type SitemapTest,
} from "../src/lib/seo/sitemap";

// `npx tsx` does not read .env. Real environment variables still win.
try {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
} catch {
  // no .env file (CI sets the variables directly)
}

const SUPABASE_URL =
  process.env["VITE_SUPABASE_URL"] ??
  "https://clvuioagsgfadynuvodj.supabase.co";
const SUPABASE_KEY = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "";

async function readPage(from: number, to: number): Promise<SitemapTest[]> {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/unified_provider_tests?select=${SITEMAP_TEST_COLUMNS}&order=id`,
    {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        Range: `${from}-${to}`,
      },
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!response.ok) throw new Error(`the database answered ${response.status}`);
  return (await response.json()) as SitemapTest[];
}

// A build without the database still ships: the live sitemap does not depend on
// this file. The marker tells the checks that the test pages are not in it.
let tests: SitemapTest[] = [];
let unavailable = "";
try {
  if (!SUPABASE_KEY) throw new Error("no Supabase key is set");
  tests = await readAllTests(readPage);
  if (tests.length === 0) throw new Error("the catalogue came back empty");
} catch (error) {
  unavailable = "\n<!-- dynamic-routes: unavailable at build time -->";
  console.warn(`sitemap: test pages left out of the checks (${String(error)})`);
}

const entries = sitemapEntries(tests);
mkdirSync(resolve(".cache"), { recursive: true });
writeFileSync(
  resolve(".cache/sitemap.xml"),
  renderSitemap(entries) + unavailable,
);
console.log(
  `.cache/sitemap.xml written (${entries.length} addresses, ${tests.length} tests)`,
);
