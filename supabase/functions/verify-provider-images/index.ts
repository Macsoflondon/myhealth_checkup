// For every listed test, checks that the stored image_url is present, not a
// placeholder, hosted by the provider or by us, reachable, and an image. Each
// result is a row in public.provider_image_audit under one run_id.
//
// Called weekly by the cron job verify-provider-images-weekly, and by an admin
// with two-step sign-in from Crux Control. It takes about five seconds. It
// answers 500 when a result could not be stored: a check nobody can read back
// has not been done. Optional ?provider=<provider_id> checks one provider.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const PLACEHOLDER_PATTERNS = [
  /gb\.png/i,
  /flag/i,
  /placeholder/i,
  /no[-_ ]image/i,
  /default/i,
];

// Expected hostnames per provider (anything outside flags as wrong_host).
const PROVIDER_HOST_ALLOWLIST: Record<string, RegExp[]> = {
  randox: [
    /randoxhealth\.com/i,
    /randox\.com/i,
    /blob\.core\.windows\.net/i,
    /azurefd\.net/i,
  ],
  medichecks: [/medichecks\.com/i, /cloudinary\.com/i],
  "goodbody-clinic": [/goodbodyclinic\.com/i],
  clinilabs: [/clinilabs\./i, /cdn\.shopify\.com/i],
  "lola-health": [/lola\.health/i, /lolahealth\./i],
  "london-health-company": [/londonhealthcompany\.com/i, /londonhealth\./i],
  "london-medical-laboratory": [/londonmedicallaboratory\.com/i, /lml\./i],
  "medical-diagnosis": [/medical-diagnosis\.co\.uk/i],
  "sports-blood-tests": [/sportsbloodtests\.co\.uk/i],
};

// Self-hosted Supabase Storage mirrors are valid for every provider.
const UNIVERSAL_STORAGE_HOST = /clvuioagsgfadynuvodj\.supabase\.co\/storage/i;

interface Row {
  id: string;
  provider_id: string;
  category: string | null;
  provider_test_id: string | null;
  test_name: string | null;
  image_url: string | null;
}

const PAGE_SIZE = 1000;
const CONCURRENCY = 12;

interface Result {
  status:
    | "ok"
    | "missing"
    | "placeholder"
    | "unreachable"
    | "wrong_type"
    | "wrong_host";
  http_status?: number;
  content_type?: string;
  issue?: string;
}

async function checkOne(row: Row): Promise<Result> {
  const url = row.image_url?.trim();
  if (!url) return { status: "missing", issue: "image_url is null/empty" };

  if (PLACEHOLDER_PATTERNS.some((re) => re.test(url))) {
    return {
      status: "placeholder",
      issue: `matches placeholder pattern (${url})`,
    };
  }

  if (UNIVERSAL_STORAGE_HOST.test(url)) {
    // Self-hosted Supabase Storage mirror — valid regardless of provider.
  } else {
    const allow = PROVIDER_HOST_ALLOWLIST[row.provider_id];
    if (allow && !allow.some((re) => re.test(url))) {
      return {
        status: "wrong_host",
        issue: `host not in allowlist for ${row.provider_id}`,
      };
    }
  }

  try {
    const ctrl = AbortSignal.timeout(8000);
    let res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ctrl,
    });
    // Some CDNs don't allow HEAD — fall back to ranged GET.
    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, {
        method: "GET",
        headers: { Range: "bytes=0-0" },
        redirect: "follow",
        signal: AbortSignal.timeout(8000),
      });
    }
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok) {
      return {
        status: "unreachable",
        http_status: res.status,
        content_type: ct,
        issue: `HTTP ${res.status}`,
      };
    }
    if (!/^image\//i.test(ct) && !/octet-stream/i.test(ct)) {
      return {
        status: "wrong_type",
        http_status: res.status,
        content_type: ct,
        issue: `content-type ${ct}`,
      };
    }
    return { status: "ok", http_status: res.status, content_type: ct };
  } catch (error) {
    return {
      status: "unreachable",
      issue: error instanceof Error ? error.message : "request failed",
    };
  }
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: corsHeaders });

Deno.serve(
  withInvocationLog("verify-provider-images", async (req) => {
    if (req.method === "OPTIONS")
      return new Response("ok", { headers: corsHeaders });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";
    if (
      !(await isServiceRoleCaller(
        authHeader,
        serviceKey,
        authAdminProbe(supabaseUrl),
      ))
    ) {
      const refusal = await verifyAdminCaller(authHeader);
      if (refusal) return json({ error: refusal.error }, refusal.status);
    }
    const providerFilter = new URL(req.url).searchParams.get("provider");
    if (providerFilter !== null && !/^[a-z0-9-]{1,60}$/.test(providerFilter))
      return json({ error: "provider is not a provider id" }, 400);

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      let query = db
        .from("provider_tests")
        .select(
          "id, provider_id, category, provider_test_id, test_name, image_url",
        )
        .eq("is_active", true)
        .order("id")
        .range(from, from + PAGE_SIZE - 1);
      if (providerFilter) query = query.eq("provider_id", providerFilter);
      const { data, error } = await query;
      if (error) {
        console.error("image check: tests could not be read", error.code);
        return json({ error: "The list of tests could not be read." }, 500);
      }
      rows.push(...((data ?? []) as Row[]));
      if (!data || data.length < PAGE_SIZE) break;
    }
    if (rows.length === 0)
      return json({ error: "No listed test was found." }, 500);

    const runId = crypto.randomUUID();
    const counts: Record<Result["status"], number> = {
      ok: 0,
      missing: 0,
      placeholder: 0,
      unreachable: 0,
      wrong_type: 0,
      wrong_host: 0,
    };
    const records: Array<Record<string, unknown>> = [];
    let next = 0;
    const worker = async (): Promise<void> => {
      for (let row = rows[next++]; row; row = rows[next++]) {
        const result = await checkOne(row);
        counts[result.status]++;
        records.push({
          run_id: runId,
          provider_id: row.provider_id,
          category: row.category,
          provider_test_id: row.provider_test_id,
          test_name: row.test_name,
          image_url: row.image_url,
          status: result.status,
          http_status: result.http_status ?? null,
          content_type: result.content_type ?? null,
          issue: result.issue ?? null,
        });
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    for (let at = 0; at < records.length; at += 500) {
      const { error } = await db
        .from("provider_image_audit")
        .insert(records.slice(at, at + 500));
      if (error) {
        console.error("image check: results could not be stored", error.code);
        return json(
          {
            error:
              "The images were checked, but the results could not be stored.",
          },
          500,
        );
      }
    }
    return json({ ok: true, run_id: runId, checked: records.length, counts });
  }),
);
