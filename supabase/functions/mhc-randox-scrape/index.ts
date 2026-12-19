// mhc-randox-scrape — myhealth checkup
// 2026-09-02: write descriptionScraped straight into the customer-facing description
// field too (verbatim, no LLM rewrite) — description must always be the provider's own text.
// 2026-09-21: this file was previously deployed straight from the Supabase dashboard and
// not tracked in this repo at all — pulled in here for reviewability as part of a platform
// audit.
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header, compared
// in constant time against Vault mhc_sync_secret; a ?secret= URL is refused (401).
// No secret is committed here.
// 2026-10-26: (a) sample_type comes from ../_shared/scrape/randoxSample.ts deriveRandoxSample, which reads only
// the product's own section and uses the URL for home kit versus clinic. The old rule
// ("Venous unless finger-prick appears anywhere") picked up cross-sell cards. A null
// sample (home kit page with no stated method) never overwrites an existing value.
// (b) Rolling window: with no ?offset= the next offset comes from the latest scrape_runs
// row (offset + limit), wrapping to 0, so every product URL is covered across cron runs.
// (c) Products listed in provider_test_exclusions are dropped before slicing.
// This function never writes image_url (randox-kit-images owns Randox images).
import { createClient } from "npm:@supabase/supabase-js@2";
import { htmlToText } from "../_shared/scrape/html.ts";
import { parseRandoxWhatsIncluded } from "../_shared/scrape/biomarkerParsers.ts";
import { checkMhcSyncSecret } from "../_shared/mhc-auth.ts";
import { turnaroundColumns } from "../_shared/scrape/parseTurnaround.ts";
import { deriveRandoxSample } from "../_shared/scrape/randoxSample.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { parseRandoxOwnDescription } from "../_shared/scrape/randox-product-state.ts";
const PROVIDER = "randox";
const SITEMAPS = ["https://randoxhealth.com/sitemap.xml"];
const URLMATCH = /\/en-GB\/product\//i;
const URLEXCLUDE = /gift-card|corporate|training|refer-a-friend/i;

function norm(s: string | null | undefined): string {
  return (s || "")
    .toLowerCase()
    .replace(/™|®/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(blood )?test\b/g, " ")
    .replace(/\bhealth\b|\bcheck\b|\bprofile\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function slugRaw(u: string): string {
  return (
    u
      .replace(/[?#].*$/, "")
      .replace(/\/+$/, "")
      .split("/")
      .pop() || ""
  ).toLowerCase();
}
function slugNorm(u: string): string {
  return norm(slugRaw(u).replace(/-/g, " "));
}
function stripTags(s: string | null | undefined): string {
  return htmlToText(s || "");
}
function deriveCategory(n: string): string {
  n = n.toLowerCase();
  if (/cancer|trucheck|guardant|tumour/.test(n)) return "Cancer Screening";
  if (/sti|sexual|hiv|chlamydia|gonorrh/.test(n)) return "Sexual Health";
  if (/thyroid/.test(n)) return "Thyroid Function";
  if (/testosterone|hormone|fertility|menopause|oestr|prolactin/.test(n))
    return "Hormone Health";
  if (/vitamin|mineral|nutrition/.test(n)) return "Vitamin & Nutrient Testing";
  if (/heart|cardiac|cholesterol|lipid/.test(n)) return "Heart Health";
  if (/liver/.test(n)) return "Comprehensive Blood Panels";
  if (/kidney/.test(n)) return "Comprehensive Blood Panels";
  if (/diabet|hba1c|glucose/.test(n)) return "Diabetes & Blood Sugar";
  if (/bowel|digest|gut|coeliac|h.?pylori/.test(n)) return "Gut Health";
  if (/sport|performance|fitness/.test(n)) return "Fitness & Performance";
  if (/dna|genetic|haemochromatosis/.test(n)) return "Longevity Tests";
  if (/prostate|psa|erectile|male/.test(n)) return "Men's Health";
  if (/iron|anaemia|ferritin/.test(n)) return "Iron & Anaemia";
  return "Comprehensive Blood Panels";
}
async function fetchText(url: string): Promise<string> {
  const r = await fetch(url, {
    headers: { "User-Agent": "myhealthcheckup-sync/1.0" },
  });
  if (!r.ok) return "";
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }
  return new TextDecoder().decode(buf);
}
async function getUrls() {
  const urls = [];
  for (const sm of SITEMAPS) {
    const xml = await fetchText(sm);
    if (!xml) continue;
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) =>
      m[1].trim(),
    );
    if (/<sitemapindex/i.test(xml)) {
      for (const sub of locs) {
        const sx = await fetchText(sub);
        for (const m of sx.matchAll(/<loc>([^<]+)<\/loc>/gi)) {
          urls.push(m[1].trim());
        }
      }
    } else {
      urls.push(...locs);
    }
  }
  return [...new Set(urls)].filter(
    (u) => URLMATCH.test(u) && !URLEXCLUDE.test(u),
  );
}
function extractName(html: string): string | null {
  const og = html.match(/property="og:title"\s+content="([^"]+)"/i);
  if (og)
    return og[1]
      .replace(/\s*\|.*$/, "")
      .replace(/\s*Blood Test\s*$/i, "")
      .trim();
  const h1 = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  if (h1) {
    const t = stripTags(h1[1]).trim();
    if (t && t.toLowerCase() !== "randox health") return t;
  }
  const title = html.match(/<title>([^<]+)<\/title>/i);
  if (title) {
    const t = title[1].replace(/\s*[|\-–]\s*Randox Health\s*$/i, "").trim();
    if (t && t.toLowerCase() !== "randox health") return t;
  }
  return null;
}
// 2026-09-01, v2: prefer the JSON-LD Product "description" field (confirmed
// on this site to carry real clinical copy, e.g. the Advanced PSA / PSA
// Quickdraw samples) over the position-bounded slice. One page (ECG Test)
// was previously captured as pure analytics/widget script noise because the
// fallback ran on unstripped script content — now strips all <script>
// blocks before falling back.
function extractJsonLdDescription(html: string): string | null {
  const matches = [
    ...html.matchAll(/"description"\s*:\s*"((?:[^"\\]|\\.)*)"/gi),
  ];
  let best = null;
  for (const m of matches) {
    const val = m[1]
      .replace(/\\\//g, "/")
      .replace(/\\n/g, " ")
      .replace(/\\"/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    if (val.length > 40 && (!best || val.length > best.length)) best = val;
  }
  return best && best.length > 40 ? best.slice(0, 4000) : null;
}
function extractDescriptionScraped(
  html: string,
  name: string | null,
): string | null {
  // 2026-12-19: the product's own record first. The longest "description" on
  // the page can belong to a cross-sell product (AMH Test stored Everywoman
  // Complete's text), so that rule is only the fallback for pages with no record.
  const own = parseRandoxOwnDescription(html);
  if (own) return own;
  const jsonLd = extractJsonLdDescription(html);
  if (jsonLd) return jsonLd;
  // htmlToText drops script and style blocks itself.
  const txt = stripTags(html);
  let startIdx = 0;
  if (name) {
    const idx = txt.indexOf(name);
    if (idx >= 0) startIdx = idx + name.length;
  }
  const landmarks = [
    "Add to basket",
    "Add to cart",
    "Related products",
    "You may also like",
    "Book now",
  ];
  let endIdx = txt.length;
  for (const lm of landmarks) {
    const i = txt.indexOf(lm, startIdx);
    if (i >= 0 && i < endIdx) endIdx = i;
  }
  if (endIdx - startIdx > 4500) endIdx = startIdx + 4500;
  const slice = txt.slice(startIdx, endIdx).trim();
  return slice && slice.length > 20 ? slice.slice(0, 4000) : null;
}
function productPath(u: string): string {
  const m = u
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .match(/\/product\/(.+)$/i);
  return m ? m[1].toLowerCase() : "";
}
function parsePage(html: string, url: string) {
  const name = extractName(html);
  let price = null;
  const pm = stripTags(html).match(/£\s*([\d,]+(?:\.\d{2})?)/);
  if (pm) price = parseFloat(pm[1].replace(/,/g, ""));
  const txt = stripTags(html);
  let taText = null,
    taDays = null;
  let m = txt.match(/within\s*(\d+)\s*(?:to|[-–])\s*(\d+)\s*days/i);
  if (m) {
    taDays = parseInt(m[2]);
    taText = `Results typically within ${m[1]}–${m[2]} days`;
  } else {
    m = txt.match(/within\s*(\d+)\s*days/i);
    if (m) {
      taDays = parseInt(m[1]);
      taText = `Results typically within ${m[1]} days`;
    }
  }
  if (!taText) {
    m = txt.match(/(\d+)\s*working days/i);
    if (m) {
      taDays = parseInt(m[1]);
      taText = `Results in ${m[1]} working days`;
    }
  }
  const descriptionScraped = extractDescriptionScraped(html, name);
  // Itemised markers come from the page's own `whats_included` state.
  // Panel-only products publish panel names, not markers: bios stays empty.
  const bios = parseRandoxWhatsIncluded(html).biomarkers;
  const sample = deriveRandoxSample(
    url,
    stripTags(html),
    extractJsonLdDescription(html),
    name,
    bios,
  );
  return { name, price, taText, taDays, sample, descriptionScraped, bios };
}
Deno.serve(
  withInvocationLog("mhc-randox-scrape", async (req) => {
  const u = new URL(req.url);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response("not configured", { status: 503 });
  }
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const auth = await checkMhcSyncSecret(req, supabase, "mhc-randox-scrape");
  if (!auth.ok) return new Response("unauthorized", { status: 401 });
  const startedAt = new Date().toISOString();
  const debug = u.searchParams.get("debug");
  const dry = u.searchParams.get("dry") === "1";
  const limit = parseInt(u.searchParams.get("limit") || "20");
  const sitemapUrls = await getUrls();
  const { data: exclRows } = await supabase
    .from("provider_test_exclusions")
    .select("product_path")
    .eq("provider_id", PROVIDER);
  const excludedPaths = new Set(
    (exclRows || []).map((r) =>
      String(r.product_path || "")
        .toLowerCase()
        .replace(/\/+$/, ""),
    ),
  );
  const excludedUrls = sitemapUrls.filter((x) =>
    excludedPaths.has(productPath(x)),
  );
  const urls = sitemapUrls.filter((x) => !excludedPaths.has(productPath(x)));
  let offset = 0;
  const offsetParam = u.searchParams.get("offset");
  if (offsetParam !== null) {
    offset = parseInt(offsetParam) || 0;
  } else {
    const { data: lastRun } = await supabase
      .from("scrape_runs")
      .select("metadata")
      .eq("provider_id", PROVIDER)
      .eq("scraper_function", "mhc-randox-scrape")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const meta = lastRun?.metadata || {};
    const prevOffset = Number(meta.offset);
    const prevLimit = Number(meta.limit);
    if (Number.isFinite(prevOffset) && Number.isFinite(prevLimit)) {
      offset = prevOffset + prevLimit;
    }
    if (offset < 0 || offset >= urls.length) offset = 0;
  }
  if (debug === "sitemap")
    return new Response(
      JSON.stringify(
        {
          ok: true,
          total_product_urls: urls.length,
          sample: urls.slice(0, 25),
        },
        null,
        2,
      ),
      { headers: { "content-type": "application/json" } },
    );
  // Inactive rows are loaded too, so a deactivated test is matched and left
  // alone rather than re-inserted as a new active row.
  const { data: allRows, error: rowsError } = await supabase
    .from("provider_tests")
    .select("id,test_name,url,biomarkers_list,price,is_active")
    .eq("provider_id", PROVIDER);
  if (rowsError || !allRows) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: rowsError?.message ?? "provider_tests read returned no data",
      }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }
  const rows = allRows.filter((r) => r.is_active);
  const byNorm = new Map();
  const bySlug = new Map();
  // Inactive first so an active row with the same slug or name wins.
  for (const r of [...allRows].sort(
    (a, b) => Number(a.is_active) - Number(b.is_active),
  )) {
    byNorm.set(norm(r.test_name), r);
    if (r.url) bySlug.set(slugRaw(r.url), r);
  }
  const slice = urls.slice(offset, offset + limit);
  const results = [];
  const newItems = [];
  const skippedNoNameOrPrice = [];
  let updated = 0,
    inserted = 0,
    redir = 0,
    failedWrites = 0;
  const writeErrors: Array<Record<string, unknown>> = [];
  for (const url of slice) {
    let html = "";
    let finalUrl = url;
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": "myhealthcheckup-sync/1.0" },
      });
      if (!r.ok) continue;
      finalUrl = r.url || url;
      html = await r.text();
    } catch (_e) {
      continue;
    }
    if (slugRaw(finalUrl) !== slugRaw(url)) {
      redir++;
      continue;
    }
    const p = parsePage(html, url);
    if (p.name && /\bvaccin/i.test(p.name)) {
      skippedNoNameOrPrice.push({
        url,
        name: p.name,
        price: p.price,
        reason: "non_test_vaccine",
      });
      continue;
    }
    if (!p.name || !p.price || p.price <= 0) {
      skippedNoNameOrPrice.push({ url, name: p.name, price: p.price });
      continue;
    }
    const row = bySlug.get(slugRaw(url)) || byNorm.get(norm(p.name));
    if (row && !row.is_active) {
      skippedNoNameOrPrice.push({
        url,
        name: p.name,
        price: p.price,
        reason: "deactivated_row",
      });
      continue;
    }
    if (row) {
      const prevPrice = Number(row.price);
      if (prevPrice > 0 && Math.abs(p.price - prevPrice) / prevPrice > 0.5) {
        writeErrors.push({
          id: row.id,
          url,
          error: `price jump ${prevPrice} -> ${p.price}; row not written`,
        });
        continue;
      }
      if (!dry) {
        const upd: Record<string, unknown> = {
          url,
          scrape_source_url: url,
          url_verified: true,
          price: p.price,
          base_price: p.price,
          total_expected_cost: p.price,
          price_not_stated: false,
          last_validated_at: new Date().toISOString(),
        };
        if (p.taText) {
          upd.turnaround_days_text = p.taText;
          upd.turnaround_days = p.taDays;
          upd.turnaround_not_stated = false;
          Object.assign(upd, turnaroundColumns(p.taText) ?? {});
        }
        if (p.sample) upd.sample_type = p.sample;
        if (p.bios.length > 0) {
          upd.biomarkers_list = p.bios;
          upd.biomarker_count = p.bios.length;
          upd.biomarkers_not_stated = false;
        } else if (
          !Array.isArray(row.biomarkers_list) ||
          row.biomarkers_list.length === 0
        ) {
          // No itemised list published (panel-only page): flag, never invent.
          upd.biomarkers_not_stated = true;
        }
        if (p.descriptionScraped) {
          upd.description_scraped = p.descriptionScraped;
          upd.description = p.descriptionScraped;
          upd.description_source = "scraped_verbatim";
          upd.description_generated_at = new Date().toISOString();
        }
        const { error } = await supabase
          .from("provider_tests")
          .update(upd)
          .eq("id", row.id);
        if (error) {
          failedWrites++;
          writeErrors.push({ id: row.id, url, error: error.message });
        } else updated++;
      } else {
        updated++;
      }
    } else {
      newItems.push({
        test_name: p.name,
        url,
        price: p.price,
        category: deriveCategory(p.name),
        turnaround: p.taText,
      });
      if (!dry) {
        const ins: Record<string, unknown> = {
          provider_id: PROVIDER,
          test_name: p.name,
          url,
          scrape_source_url: url,
          url_verified: true,
          price: p.price,
          base_price: p.price,
          total_expected_cost: p.price,
          price_not_stated: false,
          category: deriveCategory(p.name),
          sample_type: p.sample,
          biomarkers_list: p.bios.length > 0 ? p.bios : null,
          biomarker_count: p.bios.length > 0 ? p.bios.length : null,
          biomarkers_not_stated: p.bios.length === 0,
          is_active: true,
          last_validated_at: new Date().toISOString(),
        };
        if (p.taText) {
          ins.turnaround_days_text = p.taText;
          ins.turnaround_days = p.taDays;
          ins.turnaround_not_stated = false;
          Object.assign(ins, turnaroundColumns(p.taText) ?? {});
        } else {
          ins.turnaround_not_stated = true;
        }
        if (p.descriptionScraped) {
          ins.description_scraped = p.descriptionScraped;
          ins.description = p.descriptionScraped;
          ins.description_source = "scraped_verbatim";
          ins.description_generated_at = new Date().toISOString();
        }
        const { error } = await supabase.from("provider_tests").insert(ins);
        if (error) {
          failedWrites++;
          writeErrors.push({ url, name: p.name, error: error.message });
        } else inserted++;
      }
    }
  }
  try {
    await supabase.from("scrape_runs").insert({
      provider_id: PROVIDER,
      scraper_function: "mhc-randox-scrape",
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      status:
        writeErrors.length === 0
          ? "success"
          : failedWrites > 0 && updated + inserted === 0
            ? "error"
            : "partial",
      tests_seen: slice.length,
      tests_new: inserted,
      tests_updated: updated,
      tests_deactivated: 0,
      tests_unchanged: Math.max(0, slice.length - inserted - updated - redir),
      errors: writeErrors.slice(0, 50),
      metadata: {
        total_product_urls: urls.length,
        existing_active: rows?.length || 0,
        redirected_skipped: redir,
        skipped_no_name_or_price: skippedNoNameOrPrice.length,
        excluded_urls: excludedUrls,
        offset,
        limit,
        dry,
      },
    });
  } catch (_e) {
    /* logging must never block the scrape response */
  }
  return new Response(
    JSON.stringify(
      {
        ok: true,
        provider: PROVIDER,
        dry,
        total_product_urls: urls.length,
        existing_active: rows?.length || 0,
        processed: slice.length,
        offset,
        limit,
        excluded_urls: excludedUrls,
        updated,
        inserted,
        new_count: newItems.length,
        redirected_skipped: redir,
        skipped_no_name_or_price: skippedNoNameOrPrice.slice(0, 10),
        new_items: newItems.slice(0, 30),
      },
      null,
      2,
    ),
    { headers: { "content-type": "application/json" } },
  );
  }),
);
