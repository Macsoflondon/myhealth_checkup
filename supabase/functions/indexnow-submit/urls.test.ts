import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  cleanUrls,
  extractSitemapUrls,
  MAX_URLS_PER_REQUEST,
  toBatches,
} from "./urls.ts";

Deno.test("accepts apex URLs and rejects www, http and other hosts", () => {
  assertEquals(
    cleanUrls([
      "https://myhealthcheckup.co.uk/compare",
      "https://www.myhealthcheckup.co.uk/compare",
      "http://myhealthcheckup.co.uk/compare",
      "https://example.com/",
      "https://myhealthcheckup.co.uk/compare",
      42,
      "not a url",
    ]),
    ["https://myhealthcheckup.co.uk/compare"],
  );
});

Deno.test("extracts apex <loc> entries from a sitemap", () => {
  const xml = `<?xml version="1.0"?><urlset>
    <url><loc>https://myhealthcheckup.co.uk/</loc></url>
    <url><loc> https://myhealthcheckup.co.uk/compare?a=1&amp;b=2 </loc></url>
    <url><loc>https://www.myhealthcheckup.co.uk/old</loc></url>
    <url><loc>https://myhealthcheckup.co.uk/</loc></url>
  </urlset>`;
  assertEquals(extractSitemapUrls(xml), [
    "https://myhealthcheckup.co.uk/",
    "https://myhealthcheckup.co.uk/compare?a=1&b=2",
  ]);
});

Deno.test("batches every URL instead of truncating", () => {
  const urls = Array.from(
    { length: MAX_URLS_PER_REQUEST * 2 + 5 },
    (_, i) => `https://myhealthcheckup.co.uk/p/${i}`,
  );
  const batches = toBatches(urls, MAX_URLS_PER_REQUEST);
  assertEquals(
    batches.map((b) => b.length),
    [MAX_URLS_PER_REQUEST, MAX_URLS_PER_REQUEST, 5],
  );
  assertEquals(batches.flat(), urls);
});
