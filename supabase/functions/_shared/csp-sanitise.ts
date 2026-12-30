// Reduces CSP violation report fields before they are logged or stored.
//
// Report bodies are caller-supplied: anyone can POST a report whose
// document-uri or blocked-uri carries a query string, fragment or email
// address. Each URL is cut to scheme + host + path, anything shaped like an
// email address becomes "[email]", and every field is capped.
//
// Imports nothing from Deno, npm or esm.sh, so the site server and Vitest
// load the same file as the csp-report edge function.

export const CSP_FIELD_MAX = 300;

const EMAIL_PATTERN =
  /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gi;

// eslint-disable-next-line no-control-regex -- control characters are what this strips
const CONTROL_CHARACTERS = /[\x00-\x1F\x7F]/g;

const redact = (value: string): string =>
  value.replace(EMAIL_PATTERN, "[email]").slice(0, CSP_FIELD_MAX);

/** A plain text field (directive, disposition): emails removed, capped. */
export function sanitiseCspText(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  return redact(value.replace(CONTROL_CHARACTERS, " ").trim());
}

/** Every directive a browser can report. */
const CSP_DIRECTIVES = new Set([
  "base-uri",
  "child-src",
  "connect-src",
  "default-src",
  "fenced-frame-src",
  "font-src",
  "form-action",
  "frame-ancestors",
  "frame-src",
  "img-src",
  "manifest-src",
  "media-src",
  "navigate-to",
  "object-src",
  "prefetch-src",
  "report-to",
  "report-uri",
  "require-trusted-types-for",
  "sandbox",
  "script-src",
  "script-src-attr",
  "script-src-elem",
  "style-src",
  "style-src-attr",
  "style-src-elem",
  "trusted-types",
  "upgrade-insecure-requests",
  "worker-src",
]);

/**
 * The violated directive as its name alone, or "other". The text comes from
 * the caller, and SOC watch opens one incident per directive, so an invented
 * directive must not become a new incident of its own. Older browsers send
 * the whole policy line ("script-src 'self' https://..."): the name is its
 * first word.
 */
export function sanitiseCspDirective(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const name = value.trim().split(/\s+/)[0]!.toLowerCase();
  return CSP_DIRECTIVES.has(name) ? name : "other";
}

/**
 * document-uri / blocked-uri: scheme + host + path only. Opaque schemes
 * (data:, blob:, about:) keep the scheme alone, and browser keywords such as
 * "inline" or "eval" pass through with any query or fragment removed.
 */
export function sanitiseCspUri(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const raw = value.trim();
  try {
    const url = new URL(raw);
    if (url.host === "") return redact(url.protocol);
    return redact(`${url.protocol}//${url.host}${url.pathname}`);
  } catch {
    return redact(
      (raw.split(/[?#]/)[0] ?? "").replace(CONTROL_CHARACTERS, " "),
    );
  }
}

export interface CspReportSummary {
  directive: string | null;
  blockedUri: string | null;
  documentUri: string | null;
  disposition: string | null;
}

/** One summary per violation, for either report format. */
export function summariseCspReports(
  parsed: unknown,
  maxEntries = 20,
): CspReportSummary[] {
  const entries = Array.isArray(parsed) ? parsed : [parsed];
  const out: CspReportSummary[] = [];
  for (const entry of entries.slice(0, maxEntries)) {
    if (entry === null || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    // Reporting API entries of another type (deprecation, intervention) are
    // not CSP violations.
    if (
      typeof record["type"] === "string" &&
      record["type"] !== "csp-violation"
    )
      continue;
    const body = record["csp-report"] ?? record["body"] ?? record;
    if (body === null || typeof body !== "object") continue;
    const fields = body as Record<string, unknown>;
    out.push({
      directive: sanitiseCspDirective(
        fields["violated-directive"] ??
          fields["effective-directive"] ??
          fields["effectiveDirective"],
      ),
      blockedUri: sanitiseCspUri(fields["blocked-uri"] ?? fields["blockedURL"]),
      documentUri: sanitiseCspUri(
        fields["document-uri"] ?? fields["documentURL"] ?? record["url"],
      ),
      disposition: sanitiseCspText(fields["disposition"]),
    });
  }
  return out;
}
