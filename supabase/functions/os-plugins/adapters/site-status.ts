// Site status: one anonymous GET per configured address, following redirects
// that stay on our own site, timed, and classified by site-status-check.ts (which spots
// Lovable's "No published build" placeholder as well as plain errors).
import { siteAddressProblem } from "../../_shared/os/catalog.ts";
import type { SiteCheck, SiteStatusChecks } from "../../_shared/os/contract.ts";
import { errorText, type RawResponse } from "../lib/http.ts";
import {
  classifySiteResponse,
  headersToRecord,
  mergeSiteHistory,
} from "./site-status-check.ts";
import {
  type AdapterContext,
  ConfigError,
  type PluginAdapter,
  stringList,
} from "./types.ts";

/** Addresses checked per run. Each may take up to 15 s; they run together. */
const MAX_URLS = 10;
const CHECK_TIMEOUT_MS = 15_000;

const REQUEST_HEADERS = {
  "user-agent": "myhealthcheckup-ai-os-status/1.0",
  accept: "text/html",
};

function configuredUrls(ctx: AdapterContext): {
  urls: string[];
  warnings: string[];
} {
  const listed = [...new Set(stringList(ctx.config, "urls"))];
  if (listed.length === 0) {
    throw new ConfigError("Addresses to check is not set.");
  }
  for (const url of listed) {
    const problem = siteAddressProblem(url);
    if (problem) throw new ConfigError(problem);
  }
  const warnings: string[] = [];
  if (listed.length > MAX_URLS) {
    warnings.push(
      `Only the first ${MAX_URLS} of ${listed.length} addresses were checked.`,
    );
  }
  return { urls: listed.slice(0, MAX_URLS), warnings };
}

const MAX_REDIRECTS = 5;

/** The final answer for an address. A redirect off our own site is refused. */
async function fetchPage(
  ctx: AdapterContext,
  address: string,
): Promise<RawResponse> {
  const deadline = Date.now() + CHECK_TIMEOUT_MS;
  let url = address;
  let ms = 0;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await ctx.http.raw(url, {
      redirect: "manual",
      timeoutMs: Math.max(1, deadline - Date.now()),
      headers: REQUEST_HEADERS,
    });
    ms += res.ms;
    const next = res.headers.get("location");
    if (res.status < 300 || res.status > 399 || !next)
      return { ...res, url, ms };
    let target: string;
    try {
      target = new URL(next, url).href;
    } catch {
      throw new Error(`It redirects to an address that cannot be read.`);
    }
    if (siteAddressProblem(target)) {
      throw new Error(
        `It redirects to ${new URL(target).host}, which is not our site.`,
      );
    }
    url = target;
  }
  throw new Error(`It redirects more than ${MAX_REDIRECTS} times.`);
}

async function checkUrl(ctx: AdapterContext, url: string): Promise<SiteCheck> {
  // Every check in a run carries the run's time, so the dashboard can group them.
  const checkedAt = ctx.now.toISOString();
  try {
    const res = await fetchPage(ctx, url);
    const verdict = classifySiteResponse({
      status: res.status,
      finalUrl: res.url,
      headers: headersToRecord(res.headers),
      bodySnippet: res.text.slice(0, 4000),
    });
    return {
      url,
      checked_at: checkedAt,
      status: res.status,
      ok: verdict.ok,
      latency_ms: res.ms,
      final_url: res.url || null,
      problem: verdict.problem,
    };
  } catch (e) {
    // http.raw throws HttpError (status 0, message already redacted) for
    // network failures and timeouts.
    const message = errorText(e, "The request failed.").slice(0, 300);
    return {
      url,
      checked_at: checkedAt,
      status: null,
      ok: false,
      latency_ms: null,
      final_url: null,
      problem: message,
    };
  }
}

function previousHistory(previous: Record<string, unknown>): unknown {
  const checks = previous.checks;
  if (typeof checks !== "object" || checks === null) return [];
  return (checks as Partial<SiteStatusChecks>).history ?? [];
}

export const adapter: PluginAdapter = {
  id: "site_status",

  async sync(ctx) {
    const { urls, warnings } = configuredUrls(ctx);
    const latest = await Promise.all(urls.map((url) => checkUrl(ctx, url)));
    for (const check of latest) {
      if (!check.ok) {
        warnings.push(`${check.url}: ${check.problem ?? "failed."}`);
      }
    }
    const payload: SiteStatusChecks = {
      latest,
      history: mergeSiteHistory(latest, previousHistory(ctx.previous)),
    };
    return {
      datasets: [{ dataset: "checks", payload }],
      records: latest.length,
      warnings,
      // Saved either way, so the dashboard keeps the history, but a down
      // address logs this run as an error instead of "ok".
      failed: latest.some((c) => !c.ok),
    };
  },

  async test(ctx) {
    const { urls } = configuredUrls(ctx);
    const check = await checkUrl(ctx, urls[0]);
    if (!check.ok) {
      throw new Error(`${check.url}: ${check.problem ?? "failed."}`);
    }
    const redirected =
      check.final_url && check.final_url !== check.url
        ? ` after redirecting to ${check.final_url}`
        : "";
    return (
      `${check.url} answered ${check.status} in ${check.latency_ms} ms` +
      `${redirected}.`
    );
  },
};
