// Reads one page of a Shopify store's /products.json for the mhc-* syncs.
//
// Shopify started answering 429 to requests from the edge functions on
// 14/10/2026 while answering the same request from the database with 200.
// Migration 20261014120000 has the database fetch each feed page two minutes
// before the sync jobs run. This helper tries Shopify first and falls back
// to that copy, read through public.mhc_feed_page(), only when the direct
// request fails. The URL must match the one the migration fetches exactly:
// `${origin}/products.json?limit=250&page=${page}`.
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.
import { unreadReason } from "./run-outcome.ts";

/** The part of a supabase-js client this helper uses. Pass a service-role client. */
export type FeedRpcClient = {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Fields the sync functions read from a Shopify products.json variant. */
export type ShopifyVariant = {
  title: string;
  /** products.json sends prices as decimal strings, e.g. "49.00". */
  price: string;
  sku?: string | null;
  available?: boolean;
};

/** Fields the sync functions read from a Shopify products.json product. */
export type ShopifyProduct = {
  id?: number;
  handle: string;
  title: string;
  product_type?: string | null;
  vendor?: string | null;
  tags?: string[] | string | null;
  body_html?: string | null;
  variants?: ShopifyVariant[] | null;
  images?: { src?: string | null }[] | null;
};

export type ShopifyFeedPage = {
  products: ShopifyProduct[];
  source: "direct" | "database";
  /** Status of the direct request (0 when it threw). */
  directStatus: number;
};

/** How long the shop gets to answer, its body included. */
export const FEED_TIMEOUT_MS = 20_000;

export class ShopifyFeedUnavailable extends Error {
  /** Both sources in our own words, for a run's log and its answer. */
  readonly reason: string;

  constructor(
    readonly url: string,
    readonly directStatus: number,
    /** Why the direct request gave nothing, in plain words. */
    readonly directReason: string,
    readonly fallbackReason: string,
  ) {
    const reason = `${directReason}, and our own copy of the feed ${fallbackReason}`;
    super(reason);
    this.reason = reason;
    this.name = "ShopifyFeedUnavailable";
  }
}

export function shopifyFeedUrl(
  origin: string,
  page: number,
  limit = 250,
): string {
  return `${origin.replace(/\/+$/, "")}/products.json?limit=${limit}&page=${page}`;
}

export async function fetchShopifyFeedPage(
  url: string,
  db: FeedRpcClient,
  init: RequestInit = {},
  fetchFn: typeof fetch = fetch,
): Promise<ShopifyFeedPage> {
  let directStatus = 0;
  let directReason = "the shop did not answer";
  try {
    // Without a limit, a shop that never answers holds the run until the
    // platform ends it, and its log says "running" for good.
    const res = await fetchFn(url, {
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      ...init,
    });
    directStatus = res.status;
    directReason = res.ok
      ? "the shop's answer could not be read"
      : unreadReason(res.status);
    if (!res.ok) console.warn(`[shopify-feed] HTTP ${res.status}: ${url}`);
    if (res.ok) {
      const body = await res.json();
      return {
        products: Array.isArray(body?.products) ? body.products : [],
        source: "direct",
        directStatus,
      };
    }
    // Free the connection; the body is not needed.
    await res.body?.cancel();
  } catch (error) {
    // Too slow, a network failure or a non-JSON body: try the database copy.
    if ((error as { name?: unknown } | null)?.name === "TimeoutError")
      directReason = `the shop gave no answer in ${FEED_TIMEOUT_MS / 1000} seconds`;
  }

  let reason: string;
  try {
    const { data, error } = await db.rpc("mhc_feed_page", { p_url: url });
    if (error) {
      console.error("[shopify-feed] mhc_feed_page:", error.message);
      reason = "could not be read";
    } else if (
      data &&
      typeof data === "object" &&
      Array.isArray((data as { products?: unknown }).products)
    ) {
      return {
        products: (data as { products: ShopifyProduct[] }).products,
        source: "database",
        directStatus,
      };
    } else {
      reason = "is over two hours old";
    }
  } catch (e) {
    console.error("[shopify-feed] mhc_feed_page:", e);
    reason = "could not be read";
  }
  throw new ShopifyFeedUnavailable(url, directStatus, directReason, reason);
}
