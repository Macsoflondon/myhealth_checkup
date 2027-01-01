import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { clientIp } from "@/lib/mcp/rate-limit";
import {
  AFFILIATE_PLACEMENTS,
  buildAffiliateUrl,
  isAffiliatePlacement,
  newClickId,
  sanitiseSourcePage,
} from "@/lib/affiliate/affiliate-tracking";
import { AFFILIATE_PROVIDERS } from "@/lib/affiliate/affiliate-config";
import {
  AFFILIATE_ADDRESS_CAP,
  AFFILIATE_CLICKS_PER_WINDOW,
  AFFILIATE_HOURLY_CAP,
  hashVisitor,
  visitorNetwork,
  isCatalogueTestId,
  verifiedProviderUrl,
} from "@/lib/affiliate/click-redirect";
import {
  cameFromOurPages,
  classifyTraffic,
  type TrafficFlag,
} from "@/lib/affiliate/traffic-quality";

/**
 * The only write path for booking clicks. Anonymous visitors have no direct
 * database write access; this handler validates against the catalogue,
 * counts each address by a salted hash and writes with the server-only key.
 * Stored: provider, test, time, traffic label, plus the route and placement
 * label. No IP, user agent or account data.
 *
 * Limits (numbers in click-redirect.ts): an address past the first limit has
 * its clicks labelled "burst", and a click that did not come from one of our
 * pages is labelled "offsite". Past the address cap, or past the hourly cap
 * for all addresses, a click is not recorded. The visitor is sent on in every
 * case.
 */
const MAX_CLICK_BODY_BYTES = 4_096;

export const affiliateClickSchema = z.object({
  click_id: z.string().uuid(),
  provider_id: z.string().regex(/^[a-z0-9-]{1,64}$/),
  test_id: z.string().max(200).nullable(),
  source_page: z
    .string()
    .min(1)
    .max(300)
    .regex(/^\/[^?#]*$/),
  placement: z.enum(AFFILIATE_PLACEMENTS),
  // Accepted for older clients but ignored: the server derives the host.
  destination_host: z.string().max(253).optional(),
});

type Admin =
  (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];

async function adminClient(): Promise<Admin | null> {
  if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) return null;
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** What to do with one click, as public.affiliate_click_admit decides it. */
export type ClickDecision =
  "ok" | "burst" | "address_cap" | "hourly_cap" | "unavailable";

const DECISIONS: readonly string[] = [
  "ok",
  "burst",
  "address_cap",
  "hourly_cap",
];

/** The one database call this needs, so a test can stand in for it. */
export type AdmitRpc = (args: {
  p_ip_hash: string;
  p_label_over: number;
  p_address_cap: number;
  p_hourly_cap: number;
}) => PromiseLike<{ data: unknown; error: unknown }>;

export async function admitClick(
  rpc: AdmitRpc,
  request: Request,
): Promise<ClickDecision> {
  const ip = clientIp(request.headers) ?? "unknown";
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  const ipHash = await hashVisitor(visitorNetwork(ip), secret);
  try {
    const { data, error } = await rpc({
      p_ip_hash: ipHash,
      p_label_over: AFFILIATE_CLICKS_PER_WINDOW,
      p_address_cap: AFFILIATE_ADDRESS_CAP,
      p_hourly_cap: AFFILIATE_HOURLY_CAP,
    });
    if (!error && typeof data === "string" && DECISIONS.includes(data))
      return data as ClickDecision;
  } catch {
    // Same outcome as an error answer, below.
  }
  // Uncounted clicks would be unlimited clicks, so nothing is recorded.
  console.error("affiliate-click: the click counter did not answer");
  return "unavailable";
}

/** The label to store, or null when the click must not be recorded. */
export function clickLabel(
  decision: ClickDecision,
  request: Request,
  sourcePage: string,
): { traffic_flag: TrafficFlag | null } | null {
  if (decision !== "ok" && decision !== "burst") return null;
  return {
    traffic_flag: classifyTraffic(request.headers.get("user-agent"), {
      fromOurPages: cameFromOurPages(request, sourcePage),
      overAddressLimit: decision === "burst",
    }),
  };
}

export async function lookupTest(admin: Admin, testId: string) {
  const { data, error } = await admin
    .from("provider_tests")
    .select("id, provider_id, url, is_active")
    .eq("id", testId)
    .maybeSingle();
  if (error) throw new Error("the test could not be read");
  return data;
}

/** Undefined when the read failed, which is not the same as no such test. */
async function findTest(deps: AffiliateBeaconDeps, testId: string) {
  try {
    return await deps.lookupTest(testId);
  } catch {
    console.error("affiliate-click: the test could not be read");
    return undefined;
  }
}

async function record(admin: Admin, row: AffiliateClickRow): Promise<boolean> {
  const { error } = await admin.from("affiliate_clicks").insert(row);
  return !error;
}

export type AffiliateClickRow = {
  click_id: string;
  provider_id: string;
  test_id: string | null;
  source_page: string;
  placement: (typeof AFFILIATE_PLACEMENTS)[number];
  destination_host: string;
  traffic_flag: TrafficFlag | null;
};

export type AffiliateBeaconDeps = {
  lookupTest: (testId: string) => Promise<{
    id: string;
    provider_id: string;
    url: string | null;
    is_active?: boolean | null;
  } | null>;
  admit: (request: Request) => Promise<ClickDecision>;
  insert: (row: AffiliateClickRow) => Promise<boolean>;
};

/** Host recorded for a click: never the browser's claim. */
export function serverDestinationHost(
  providerId: string,
  catalogueUrl: string | null,
): string | null {
  if (catalogueUrl !== null) {
    return (
      verifiedProviderUrl(catalogueUrl, providerId)?.hostname.toLowerCase() ??
      null
    );
  }
  return AFFILIATE_PROVIDERS[providerId]?.hosts[0] ?? null;
}

/**
 * POST beacon: provider-level links. Provider and test must exist in the
 * catalogue. Any destination_host in the body is ignored; the server derives it.
 */
export async function handleAffiliateBeacon(
  request: Request,
  deps: AffiliateBeaconDeps,
): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_CLICK_BODY_BYTES)
    return new Response(null, { status: 413 });
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_CLICK_BODY_BYTES)
      return new Response(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = affiliateClickSchema.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  const { click_id, provider_id, source_page, placement } = parsed.data;
  if (!Object.prototype.hasOwnProperty.call(AFFILIATE_PROVIDERS, provider_id)) {
    return new Response(null, { status: 400 });
  }

  let testId: string | null = null;
  let catalogueUrl: string | null = null;
  if (parsed.data.test_id !== null) {
    if (!isCatalogueTestId(parsed.data.test_id))
      return new Response(null, { status: 400 });
    const test = await findTest(deps, parsed.data.test_id);
    if (test === undefined) return new Response(null, { status: 503 });
    // A page opened before the test was taken off the list still books it, so
    // that click is counted for it too.
    if (!test || test.provider_id !== provider_id)
      return new Response(null, { status: 400 });
    testId = test.id;
    catalogueUrl = test.url ?? "";
  }
  const destination_host = serverDestinationHost(provider_id, catalogueUrl);
  if (!destination_host) return new Response(null, { status: 400 });
  const decision = await deps.admit(request);
  if (decision === "unavailable") return new Response(null, { status: 503 });
  const label = clickLabel(decision, request, source_page);
  if (!label) {
    return new Response(null, {
      status: 429,
      headers: { "retry-after": "600" },
    });
  }
  const ok = await deps.insert({
    click_id,
    provider_id,
    test_id: testId,
    source_page,
    placement,
    destination_host,
    ...label,
  });
  return new Response(null, { status: ok ? 204 : 502 });
}

function databaseDeps(admin: Admin): AffiliateBeaconDeps {
  return {
    lookupTest: (id) => lookupTest(admin, id),
    admit: (req) =>
      admitClick((args) => admin.rpc("affiliate_click_admit", args), req),
    insert: (row) => record(admin, row),
  };
}

export async function handleAffiliateClick(
  request: Request,
): Promise<Response> {
  const admin = await adminClient();
  if (!admin) return new Response(null, { status: 503 });
  return handleAffiliateBeacon(request, databaseDeps(admin));
}

export async function handleAffiliateRedirect(
  request: Request,
): Promise<Response> {
  const admin = await adminClient();
  // Without the database there is no catalogue address to send anyone to.
  if (!admin) return new Response(null, { status: 503 });
  return handleAffiliateRedirectWith(request, databaseDeps(admin));
}

/**
 * GET redirect: /api/public/affiliate-click?test=<uuid>&pl=<placement>&src=<path>.
 * Redirects only to the catalogue's own URL for that test; a URL in the
 * request is never used. The visitor is sent to the provider whatever the
 * limits decide about recording the click.
 */
export async function handleAffiliateRedirectWith(
  request: Request,
  deps: AffiliateBeaconDeps,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const testId = params.get("test");
  if (!isCatalogueTestId(testId))
    return new Response("Unknown test", { status: 400 });
  const test = await findTest(deps, testId);
  if (test === undefined)
    return new Response(
      "We could not open the booking page just now. Please try again.",
      { status: 503, headers: { "retry-after": "10" } },
    );
  const destination =
    test && test.is_active !== false
      ? verifiedProviderUrl(test.url, test.provider_id)
      : null;
  if (!test || !destination)
    return new Response(
      "This test is no longer listed. You can compare others at https://myhealthcheckup.co.uk/compare",
      { status: 404 },
    );

  const pl = params.get("pl");
  const placement = isAffiliatePlacement(pl) ? pl : "card";
  const clickId = newClickId();
  const sourcePage = sanitiseSourcePage(params.get("src") ?? "/");
  const label = clickLabel(await deps.admit(request), request, sourcePage);
  if (label) {
    await deps.insert({
      click_id: clickId,
      provider_id: test.provider_id,
      test_id: test.id,
      source_page: sourcePage,
      placement,
      destination_host: destination.hostname.toLowerCase(),
      ...label,
    });
  }
  const location = buildAffiliateUrl(
    destination.toString(),
    test.provider_id,
    clickId,
  );
  return new Response(null, {
    status: 302,
    headers: {
      location,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

export const Route = createFileRoute("/api/public/affiliate-click")({
  server: {
    handlers: {
      GET: ({ request }) => handleAffiliateRedirect(request),
      POST: ({ request }) => handleAffiliateClick(request),
    },
  },
});
