// Reads Search Console's answers about one sitemap. Pure, so it can be tested.

export interface SitemapStatus {
  last_submitted: string | null;
  last_downloaded: string | null;
  pending: boolean | null;
  /** Addresses Google found in the sitemap. */
  urls: number | null;
  errors: number | null;
  warnings: number | null;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const text = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null;
/** The API sends its counts as strings. */
const count = (value: unknown): number | null => {
  const number = typeof value === "string" && value ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : null;
};

/** The status of a webmasters v3 sitemap resource, or null when it is not one. */
export function sitemapStatus(body: unknown): SitemapStatus | null {
  const sitemap = record(body);
  if (!sitemap || !text(sitemap["path"])) return null;
  const contents = Array.isArray(sitemap["contents"])
    ? sitemap["contents"].map((entry) => count(record(entry)?.["submitted"]))
    : [];
  return {
    last_submitted: text(sitemap["lastSubmitted"]),
    last_downloaded: text(sitemap["lastDownloaded"]),
    pending:
      typeof sitemap["isPending"] === "boolean" ? sitemap["isPending"] : null,
    urls: contents.some((n) => n !== null)
      ? contents.reduce<number>((all, n) => all + (n ?? 0), 0)
      : null,
    errors: count(sitemap["errors"]),
    warnings: count(sitemap["warnings"]),
  };
}

/** Google's own sentence out of an error answer, or null. */
export function googleMessage(answer: string): string | null {
  try {
    const error = record(record(JSON.parse(answer))?.["error"]);
    return text(error?.["message"])?.slice(0, 200) ?? null;
  } catch {
    return null;
  }
}
