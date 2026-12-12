// Pure helpers for indexnow-submit, kept separate so they can be unit tested.

export const HOST = "myhealthcheckup.co.uk";

// IndexNow caps each request at 10,000 URLs. We cap lower for safety.
export const MAX_URLS_PER_REQUEST = 1000;

export function isValidUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  try {
    const parsed = new URL(u);
    return parsed.host === HOST && parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** De-duplicated URLs on the canonical host, in their original order. */
export function cleanUrls(urls: readonly unknown[]): string[] {
  return Array.from(new Set(urls.filter(isValidUrl)));
}

const XML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

/** Every <loc> in a sitemap that sits on the canonical host. */
export function extractSitemapUrls(xml: string): string[] {
  const found: string[] = [];
  for (const match of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
    const raw = match[1];
    if (!raw) continue;
    found.push(
      raw.replace(/&(amp|lt|gt|quot|apos);/g, (e) => XML_ENTITIES[e] ?? e),
    );
  }
  return cleanUrls(found);
}

export function toBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}
