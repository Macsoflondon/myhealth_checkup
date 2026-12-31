/**
 * mhc-biomarker-extract
 *
 * Fills provider_tests.biomarkers_list where it's genuinely missing.
 *
 * Medichecks structure (verified by live browser inspection of a real
 * product page — the site uses native <details>/<summary> accordions;
 * content is present in the DOM/static HTML even while collapsed, JS just
 * toggles visibility, so Firecrawl's fetched HTML does contain it):
 *   <details> (one per category, e.g. "Cholesterol status")
 *     <summary><h3>Category name</h3></summary>
 *     <div class="js-content">              <- content wrapper
 *       <div>                                <- one per biomarker
 *         <p>Biomarker name</p>
 *         <details><summary>Learn more</summary><div>description</div></details>
 *       </div>
 *       ...
 *     </div>
 *   </details>
 * A category <details> is identified structurally (its item divs each
 * nest a "Learn more" sub-details), not by CSS class — classes here are
 * Tailwind-generated and not a stable contract. Verified against a real
 * page: extracted exactly 59 names across 15 categories, matching the
 * page's own "59 biomarker(s)" claim precisely.
 *
 * Clinilabs structure (verified live, 2026-08-14, across 6 real product
 * pages — Shopify store, "metaobject"-driven theme section):
 *   <section class="product-biomarkers-section" data-biomarker-count="N"
 *            data-biomarker-source="metaobject">
 *     <div class="biomarkers-wrap">
 *       <h2 class="biomarkers-title">What's included in this test</h2>
 *       <div data-biomarker-list class="biomarkers-dynamic">
 *         <div class="bio-category">
 *           <div class="bio-category-title">Category name</div>
 *           <details class="bio-acc">
 *             <summary><span>Biomarker name</span><span class="toggle" .../></summary>
 *             <div class="bio-acc__content">description</div>
 *           </details>
 *         </div>
 *         ...
 *       </div>
 *     </div>
 *     <script type="application/json" data-biomarker-fallback>
 *       [{"category":"...","description":"...","identifier":"...","name":"..."}, ...]
 *     </script>
 *   </section>
 * The hidden fallback <script> carries the exact same data as clean JSON,
 * so it's used as the primary source (no HTML cleanup needed), with the
 * visible <details> accordion as a structural backup. data-biomarker-count
 * was cross-checked against real pages and matched the extracted length
 * exactly every time (50, 1, 2, 1, 1, 7 biomarkers across 6 pages).
 *
 * medical-diagnosis structure (verified live, 2026-08-14, across 12 real
 * product pages — WordPress/WooCommerce, hand-authored per-product
 * descriptions, NOT template-generated, so layout varies a lot page to
 * page). Only one sub-pattern is reliable enough to extract without risking
 * fabrication: a short heading-only paragraph reading e.g. "Tests
 * Included:" immediately followed by a real <ul><li> list of analyte /
 * pathogen names, inside div.woocommerce-product-details__short-description
 * — confirmed exact on "Gastrointestinal Screen" pages (4 and 6 named
 * pathogens). Deliberately NOT extracted, to avoid inventing data:
 *   - "Clinical indications:" / "Indications for testing" lists — also
 *     <ul><li>, but these are USE-CASE bullets ("Exploring antioxidant
 *     status..."), not biomarker names — confirmed on Glutathione, QFIT,
 *     Zonulin pages, which are single-analyte tests with no biomarker list
 *     at all on the page.
 *   - "What can be detected?" free-text sections using "– Name:
 *     description" lines with no real <ul> (Men's Essentials Plus, Women's
 *     Hormones) — not a clean enumerable structure.
 *   - Prose mentioning a count but never enumerating it (ALEX3: "panel of
 *     300 allergens", never listed).
 *   - Genuinely empty short-descriptions (several single-target PCR tests,
 *     deposit/payment placeholder products, which aren't biomarker tests).
 *
 * london-medical-laboratory (verified live, 2026-08-15, via a real product
 * page — WordPress site, Bootstrap-style accordion inside a biomarkers
 * modal). Confirmed via a raw unauthenticated fetch of the page (no JS
 * execution) that the content is fully server-rendered, matching what
 * Firecrawl's static HTML fetch will see:
 *   <div class="... modal-biomarkers">
 *     <div class="accordion">
 *       <h3 class="accordion-header accordion-button collapsed">Biomarker name</h3>
 *       <div class="product-header-biomarkers-item-content accordion-collapse ...">
 *         <h3>What is X?</h3>            <- explanatory sub-heading, NOT a
 *         ...                               biomarker — plain <h3>, no
 *                                            accordion-header/-button classes
 *       </div>
 *     </div>
 *     ...
 *   </div>
 * Selector `.modal-biomarkers h3.accordion-header.accordion-button` matches
 * only the real biomarker headings and naturally excludes the nested FAQ
 * sub-headings (which lack those classes). Verified exact match against a
 * real page: extracted exactly 39 names, matching the page's own "39
 * health indicators tested" badge precisely.
 *
 * Safety: row-scoped by id AND provider_id, only writes when a non-empty
 * list was actually extracted (never overwrites real data with nothing).
 *
 * Auth: service-role bearer only.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.51.0';
import { getErrorMessage } from '../_shared/errors.ts';
import { firecrawlScrape, runInChunks } from '../_shared/firecrawl-helpers.ts';
import { DOMParser, Element } from 'https://deno.land/x/deno_dom@v0.1.45/deno-dom-wasm.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// clinilabs and medical-diagnosis used to be listed here with a guessed
// selector inherited from a never-validated Apify config. Live inspection
// (2026-08-14) confirmed that guess was wrong for both (0 real matches —
// same failure mode as the original Medichecks guess), so they were
// replaced with the dedicated structural extractors below. This map is
// kept for any provider that genuinely has a simple, verified selector, or
// for a manual one-off override via the `selector` request field.
const PROVIDER_SELECTORS: Record<string, string> = {
  // Verified live 2026-08-15 — see london-medical-laboratory doc block
  // above. Raw unauthenticated fetch confirmed the content is
  // server-rendered (no JS/API call needed), unlike randox which requires
  // a per-category API call not reachable via static HTML.
  'london-medical-laboratory': '.modal-biomarkers h3.accordion-header.accordion-button',
};

function cleanText(s: string | null | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

function directChildDivs(el: Element): Element[] {
  return Array.from(el.children).filter((c) => (c as unknown as Element).tagName === 'DIV') as unknown as Element[];
}

/** Medichecks-specific: native <details> accordion, structurally identified. */
function extractMedichecksBiomarkers(doc: any): string[] {
  const allDetails = Array.from(doc.querySelectorAll('details')) as unknown as Element[];
  const categoryDetails = allDetails.filter((d) => {
    const contentDiv = directChildDivs(d)[0];
    if (!contentDiv) return false;
    const itemDivs = directChildDivs(contentDiv);
    if (itemDivs.length === 0) return false;
    const withLearnMore = itemDivs.filter((div) => {
      const nestedDetails = Array.from(div.children).find((c) => (c as unknown as Element).tagName === 'DETAILS') as unknown as Element | undefined;
      if (!nestedDetails) return false;
      const summary = Array.from(nestedDetails.children).find((c) => (c as unknown as Element).tagName === 'SUMMARY') as unknown as Element | undefined;
      return !!summary && /learn more/i.test(summary.textContent || '');
    });
    return withLearnMore.length > 0 && withLearnMore.length >= itemDivs.length * 0.5;
  });

  const names: string[] = [];
  const seen = new Set<string>();
  for (const d of categoryDetails) {
    const contentDiv = directChildDivs(d)[0];
    const itemDivs = directChildDivs(contentDiv);
    for (const div of itemDivs) {
      const firstEl = div.children[0] as unknown as Element | undefined;
      if (!firstEl) continue;
      const t = cleanText(firstEl.textContent);
      if (t.length > 1 && t.length < 80 && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        names.push(t);
      }
    }
  }
  return names;
}

/**
 * Clinilabs-specific. Primary source is the hidden
 * <script type="application/json" data-biomarker-fallback> tag the theme
 * renders alongside the visible accordion (same "metaobject" data, already
 * clean strings — no markup/whitespace cleanup needed). Falls back to
 * structurally parsing the visible <details class="bio-acc"> accordion
 * directly if that script is ever missing on some page/template variant.
 */
function extractClinilabsBiomarkers(doc: any): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const addName = (raw: string | null | undefined) => {
    const t = cleanText(raw);
    if (t.length > 1 && t.length < 80 && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      names.push(t);
    }
  };

  const fallbackScript = doc.querySelector('script[data-biomarker-fallback]');
  if (fallbackScript) {
    try {
      const data = JSON.parse(fallbackScript.textContent || '');
      if (Array.isArray(data)) {
        for (const item of data) {
          addName((item as Record<string, unknown> | null)?.name as string | undefined);
        }
      }
    } catch {
      // malformed JSON on this page — fall through to structural parse below
    }
  }
  if (names.length > 0) return names;

  const detailsEls = Array.from(doc.querySelectorAll('details.bio-acc')) as unknown as Element[];
  for (const d of detailsEls) {
    const summary = Array.from(d.children).find((c) => (c as unknown as Element).tagName === 'SUMMARY') as unknown as Element | undefined;
    if (!summary) continue;
    const spans = Array.from(summary.children).filter((c) => (c as unknown as Element).tagName === 'SPAN') as unknown as Element[];
    const nameSpan = spans.find((s) => !(s.getAttribute('class') || '').includes('toggle')) ?? spans[0];
    addName(nameSpan?.textContent);
  }
  return names;
}

/**
 * medical-diagnosis-specific. Only extracts the narrow, high-confidence
 * pattern: a heading paragraph whose *entire* text is something like
 * "Tests Included:" immediately followed by a genuine <ul> sibling, inside
 * the WooCommerce short-description container. This deliberately does NOT
 * match "Clinical indications" / "Indications for testing" headings (also
 * followed by <ul><li>, but listing use-cases, not biomarkers — verified by
 * inspection) and does not attempt to parse the free-text "What can be
 * detected?" prose sections some profile pages use instead of a list.
 */
function extractMedicalDiagnosisBiomarkers(doc: any): string[] {
  const container = doc.querySelector('.woocommerce-product-details__short-description');
  if (!container) return [];

  const headingRe = /^(?:(?:tests?|biomarkers?|analytes?|markers?|pathogens?)\s+(?:included|tested)|what['’]?s?\s+(?:included|tested))\s*:?\s*$/i;
  const headingTags = new Set(['P', 'H2', 'H3', 'H4']);

  const children = Array.from(container.children) as unknown as Element[];
  const names: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < children.length - 1; i++) {
    const el = children[i];
    if (!headingTags.has(el.tagName)) continue;
    if (!headingRe.test(cleanText(el.textContent))) continue;
    const next = children[i + 1];
    if (!next || (next as unknown as Element).tagName !== 'UL') continue;
    const items = Array.from(next.querySelectorAll('li')) as unknown as Element[];
    for (const li of items) {
      const t = cleanText(li.textContent);
      if (t.length > 1 && t.length < 100 && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        names.push(t);
      }
    }
  }
  return names;
}

function extractBiomarkersBySelector(doc: any, selector: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const nodes = doc.querySelectorAll(selector);
  for (const el of Array.from(nodes)) {
    const t = cleanText((el as unknown as Element).textContent);
    if (t.length > 1 && t.length < 80 && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if ((req.headers.get('Authorization') ?? '') !== `Bearer ${serviceKey}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const firecrawlApiKey = Deno.env.get('FIRECRAWL_API_KEY');
    if (!firecrawlApiKey) throw new Error('FIRECRAWL_API_KEY not configured');

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey);

    const body = await req.json().catch(() => ({}));
    const providerId: string = String(body.provider_id ?? '');
    const limit: number = Math.min(Math.max(Number(body.limit ?? 60), 1), 150);
    const onlyMissing: boolean = body.only_missing !== false;
    const dryRun: boolean = body.dry_run === true;
    const overrideSelector: string | undefined = body.selector;

    const useMedichecksMode = providerId === 'medichecks';
    const useClinilabsMode = providerId === 'clinilabs';
    const useMedicalDiagnosisMode = providerId === 'medical-diagnosis';
    const structuralMode = useMedichecksMode || useClinilabsMode || useMedicalDiagnosisMode;
    const selector = overrideSelector || PROVIDER_SELECTORS[providerId];
    if (!structuralMode && !selector) {
      return new Response(JSON.stringify({ error: `No extraction method configured for provider ${providerId}` }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch a generous pool first, then filter to missing, THEN cap to
    // `limit` — fixes a real bug found 2026-08-14: applying .limit(limit)
    // at the SQL level before filtering meant that once >= `limit` already-
    // completed rows sat at the front of the updated_at-ascending queue
    // (e.g. from a prior bulk-update run touching many rows in one instant),
    // every subsequent only_missing batch would fetch nothing but
    // already-done rows and process zero real gaps, forever — even though
    // real gaps existed later in the table. Confirmed as the root cause of
    // an apparent "plateau" in the medichecks/clinilabs backfill that was
    // not actually a plateau.
    const poolLimit = onlyMissing ? 1000 : limit;
    const { data: rows, error: rowsErr } = await supabase
      .from('provider_tests')
      .select('id, test_name, url, biomarkers_list')
      .eq('provider_id', providerId)
      .eq('is_active', true)
      .not('url', 'is', null)
      .order('updated_at', { ascending: true })
      .limit(poolLimit);
    if (rowsErr) throw rowsErr;

    const filtered = onlyMissing
      ? (rows ?? []).filter((r) => !Array.isArray(r.biomarkers_list) || (r.biomarkers_list as unknown[]).length === 0)
      : (rows ?? []);
    const targets = filtered.slice(0, limit);

    let updated = 0;
    let noBiomarkersFound = 0;
    const errors: string[] = [];
    const sample: { test_name: string; url: string; biomarkers: string[] }[] = [];

    await runInChunks(targets, 6, async (row) => {
      try {
        const result = await firecrawlScrape(row.url as string, firecrawlApiKey, {
          formats: ['html'],
          onlyMainContent: false,
          waitFor: 2500,
          timeout: 60000,
          proxy: 'stealth',
        });
        if (!result.success || !result.data) {
          errors.push(`${row.test_name}: firecrawl returned no data`);
          return;
        }
        const html: string = result.data.html ?? '';
        if (!html) {
          errors.push(`${row.test_name}: no HTML in response`);
          return;
        }
        const doc = new DOMParser().parseFromString(html, 'text/html');
        if (!doc) {
          errors.push(`${row.test_name}: HTML parse failed`);
          return;
        }
        const biomarkers = useMedichecksMode
          ? extractMedichecksBiomarkers(doc)
          : useClinilabsMode
          ? extractClinilabsBiomarkers(doc)
          : useMedicalDiagnosisMode
          ? extractMedicalDiagnosisBiomarkers(doc)
          : extractBiomarkersBySelector(doc, selector!);
        if (biomarkers.length === 0) {
          noBiomarkersFound++;
          return;
        }
        if (sample.length < 8) {
          sample.push({ test_name: row.test_name as string, url: row.url as string, biomarkers });
        }

        if (!dryRun) {
          const { error: updErr } = await supabase
            .from('provider_tests')
            .update({
              biomarkers_list: biomarkers,
              biomarker_count: biomarkers.length,
              updated_at: new Date().toISOString(),
            })
            .eq('id', row.id)
            .eq('provider_id', providerId);
          if (updErr) {
            errors.push(`${row.test_name}: ${updErr.message}`);
            return;
          }
        }
        updated++;
      } catch (e) {
        errors.push(`${row.test_name}: ${getErrorMessage(e)}`);
      }
    });

    return new Response(JSON.stringify({
      success: true,
      provider_id: providerId,
      dry_run: dryRun,
      mode: useMedichecksMode
        ? 'medichecks-details-accordion'
        : useClinilabsMode
        ? 'clinilabs-biomarker-fallback-json'
        : useMedicalDiagnosisMode
        ? 'medical-diagnosis-tests-included-list'
        : `selector:${selector}`,
      targeted: targets.length,
      updated,
      no_biomarkers_found: noBiomarkersFound,
      errors: errors.slice(0, 15),
      error_count: errors.length,
      sample,
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: getErrorMessage(err) }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
