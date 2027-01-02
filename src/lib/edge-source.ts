import {
  htmlToText,
  decodeEntities,
  JSON_LD_SCRIPT,
  scriptBodies,
} from "../../supabase/functions/_shared/scrape/html";

export const EDGE_ORIGIN = "https://www.sportsbloodtests.co.uk";

export function edgeLinks(
  html: string,
  section: "blood-tests" | "biomarkers",
): string[] {
  return [
    ...new Set(
      [...html.matchAll(/href=["']([^"']+)["']/gi)].flatMap((match) => {
        try {
          const url = new URL(decodeEntities(match[1]), EDGE_ORIGIN);
          const pattern =
            section === "blood-tests"
              ? /^\/blood-tests\/[^/]+\/[^/]+\/$/
              : /^\/biomarkers\/[^/]+\/$/;
          return url.origin === EDGE_ORIGIN && pattern.test(url.pathname)
            ? [url.href]
            : [];
        } catch {
          return [];
        }
      }),
    ),
  ];
}

const RESULT_TIME =
  /^results? (?:in|within) (\d+)(?:\s*(?:-|\u2013|to)\s*(\d+))? working days?\b/i;

/**
 * The result time a product page states, in EDGE's own words, or null. The
 * page states it in the list of what you get and beside the price. When the
 * two differ the later one counts, so the site never promises a result sooner
 * than the provider does. The cards of other products further down carry
 * their own times and are not read, nor is the shared answer in the FAQs.
 */
function edgeResultTime(html: string): string | null {
  const from = html.search(/id=["']p-price-normal["']/i);
  if (from < 0) return null;
  const page = html.slice(from);
  const priceBlock = page.split(/<\/section/i, 1)[0] ?? "";
  const stated = [
    ...[...page.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)],
    ...[...priceBlock.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)],
  ].flatMap((element) => {
    const found = RESULT_TIME.exec(htmlToText(element[1] ?? ""));
    return found
      ? [{ text: found[0], latest: Number(found[2] ?? found[1]) }]
      : [];
  });
  const latest = Math.max(...stated.map((time) => time.latest));
  return stated.find((time) => time.latest === latest)?.text ?? null;
}

/** "A review by a sports doctor", the whole entry of the list. */
const REVIEW_ENTRY =
  /^(?:a |free )?(?:review by (?:a|our) (?:[a-z-]+ ){0,2}doctor|(?:[a-z-]+ )?doctor['\u2019]?s? review)$/i;

/**
 * Whether the product's list of what is included names a review by a doctor:
 * true, or null when the list leaves it out. Undefined when the page has no
 * such list, which is the one that states the result time. The cards of other
 * products and the FAQs say it too, and are not read.
 */
function edgeReview(html: string): true | null | undefined {
  const from = html.search(/id=["']p-price-normal["']/i);
  if (from < 0) return undefined;
  for (const list of html
    .slice(from)
    .matchAll(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi)) {
    const entries = [
      ...(list[1] ?? "").matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi),
    ].map((entry) => htmlToText(entry[1] ?? ""));
    if (entries.some((entry) => RESULT_TIME.test(entry)))
      return entries.some((entry) => REVIEW_ENTRY.test(entry)) || null;
  }
  return undefined;
}

export function parseEdgeProduct(html: string, url: string) {
  const name = htmlToText(
    html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "",
  );
  // Only this product's one-off price. Navigation advertises bespoke tests from £35.
  const priceText = htmlToText(
    html.match(
      /<p\b[^>]*id=["']p-price-normal["'][^>]*>([\s\S]*?)<\/p>/i,
    )?.[1] ?? "",
  );
  const amount = priceText.match(/£\s*([\d,]+(?:\.\d{1,2})?)/);
  const price = amount ? Number(amount[1].replace(/,/g, "")) : null;
  if (!name || price === null || price <= 1)
    throw new Error(`Missing product name or exact price: ${url}`);
  const description = htmlToText(
    html.match(
      /<h1\b[^>]*>[\s\S]*?<\/h1>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i,
    )?.[1] ?? "",
  );
  const markerSection =
    html.match(
      /<div\b[^>]*class=["'][^"']*biomarker-content[^"']*["'][^>]*>[\s\S]*?<ul\b[^>]*>([\s\S]*?)<\/ul>/i,
    )?.[1] ?? "";
  const markers = [
    ...markerSection.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi),
  ].map((m) => htmlToText(m[1]));
  const advertised = html.match(
    /class=["'][^"']*biomarker-pill[^"']*["'][^>]*>\s*<span[^>]*>(\d+)/i,
  )?.[1];
  return {
    url,
    name,
    price,
    description,
    markers,
    biomarkerCount: advertised ? Number(advertised) : null,
    resultTime: edgeResultTime(html),
    reviewed: edgeReview(html),
  };
}

export function edgePublicationDate(html: string): string | null {
  for (const script of scriptBodies(html, JSON_LD_SCRIPT)) {
    try {
      const root: unknown = JSON.parse(script);
      if (!root || typeof root !== "object") continue;
      const graph: unknown = "@graph" in root ? root["@graph"] : [root];
      if (!Array.isArray(graph)) continue;
      for (const node of graph) {
        if (
          !node ||
          typeof node !== "object" ||
          typeof node.datePublished !== "string"
        )
          continue;
        const date = new Date(node.datePublished);
        if (!Number.isNaN(date.getTime()))
          return date.toISOString().slice(0, 10);
      }
    } catch {
      /* Invalid source metadata is unavailable, not today's date. */
    }
  }
  return null;
}
