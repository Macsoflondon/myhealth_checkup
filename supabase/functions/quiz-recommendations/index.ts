import { clientIp as trustedClientIp } from "../_shared/client-ip.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
/* eslint-disable @typescript-eslint/no-explicit-any -- TODO: type properly; inherited from upstream merge 2026-07-10 */
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Persistent shared rate limiter: 5 requests per client_key per 60 seconds
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 5;

async function checkPersistentRateLimit(
  supabase: SupabaseClient,
  endpoint: string,
  clientKey: string,
): Promise<boolean> {
  const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
  const { data, error } = await supabase
    .from("api_rate_limits")
    .select("id, request_count")
    .eq("endpoint", endpoint)
    .eq("client_key", clientKey)
    .gte("window_start", windowStart)
    .maybeSingle();
  if (error) {
    console.error("rate limit lookup error:", error);
    return true; // fail-open to avoid breaking UX on transient lookup errors
  }
  if (!data) {
    await supabase.from("api_rate_limits").insert({
      endpoint,
      client_key: clientKey,
      request_count: 1,
      window_start: new Date().toISOString(),
    });
    return true;
  }
  if (data.request_count >= RATE_LIMIT_MAX) return false;
  await supabase
    .from("api_rate_limits")
    .update({ request_count: data.request_count + 1 })
    .eq("id", data.id);
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Rate limit deferred until after supabase client is created (persistent store)
  const clientIp = trustedClientIp(req.headers) ?? "unknown";

  const jsonBody = await readJsonBody(req);
  if (!jsonBody.ok) return invalidJsonResponse(corsHeaders);

  try {
    // deno-lint-ignore no-explicit-any
    const body: any =
      jsonBody.value && typeof jsonBody.value === "object"
        ? jsonBody.value
        : {};

    // ── Input validation & sanitisation ──
    const MAX_STR = 100;
    const MAX_ARRAY = 10;
    const VALID_WHO = ["myself", "partner", "family-member", "other"];
    const VALID_GENDER = ["male", "female", "other", "prefer-not-to-say"];
    const VALID_AGE_RANGES = [
      "18-24",
      "25-34",
      "35-44",
      "45-54",
      "55-64",
      "65+",
    ];
    const VALID_GOALS = [
      "general-health",
      "preventive-screening",
      "specific-concern",
      "fitness-performance",
      "hormonal-balance",
      "weight-management",
      "other",
    ];
    const VALID_SAMPLE = ["no-preference", "home-kit", "clinic-visit"];
    const VALID_BUDGET = [
      "no-preference",
      "under-50",
      "50-100",
      "100-200",
      "200-500",
    ];
    const VALID_SPEED = ["no-preference", "fastest", "standard"];

    function sanitize(val: unknown, maxLen = MAX_STR): string {
      if (typeof val !== "string") return "";

      return (
        val
          .slice(0, maxLen)
          // eslint-disable-next-line no-control-regex -- control characters are what this strips
          .replace(/[\x00-\x1F\x7F]/g, "")
          .trim()
      );
    }
    function validateEnum(val: unknown, allowed: string[]): string {
      const s = sanitize(val);
      return allowed.includes(s) ? s : allowed[0];
    }
    function sanitizeArray(val: unknown, maxItems = MAX_ARRAY): string[] {
      if (!Array.isArray(val)) return [];
      return val
        .slice(0, maxItems)
        .map((v) => sanitize(v))
        .filter(Boolean);
    }

    const who = validateEnum(body.who, VALID_WHO);
    const gender = validateEnum(body.gender, VALID_GENDER);
    const ageRange = validateEnum(body.ageRange, VALID_AGE_RANGES);
    const goal = validateEnum(body.goal, VALID_GOALS);
    const concerns = sanitizeArray(body.concerns);
    const symptoms = sanitizeArray(body.symptoms);
    const sampleMethod = validateEnum(body.sampleMethod, VALID_SAMPLE);
    const budget = validateEnum(body.budget, VALID_BUDGET);
    const speed = validateEnum(body.speed, VALID_SPEED);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const lovableKey = Deno.env.get("LOVABLE_API_KEY");

    if (!lovableKey) {
      return new Response(
        JSON.stringify({ error: "AI service not configured" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Require a verified signed-in user: this endpoint spends metered AI credits.
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length)
      : "";
    const { data: userData, error: authError } = token
      ? await supabase.auth.getUser(token)
      : { data: { user: null }, error: null };
    if (authError || !userData?.user?.id) {
      return new Response(JSON.stringify({ error: "Sign in required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const clientKey = `user:${userData.user.id}`;
    const allowed = await checkPersistentRateLimit(
      supabase,
      "quiz-recommendations",
      clientKey,
    );
    if (!allowed) {
      return new Response(
        JSON.stringify({
          error: "Too many requests. Please wait a minute before trying again.",
        }),
        {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Fetch active provider tests with relevant fields
    const { data: tests, error: dbError } = await supabase
      .from("provider_tests")
      .select(
        "id, test_name, provider_id, price, category, description, biomarker_count, sample_type, home_kit_available, clinic_visit_available, biomarkers_list, who_should_test, url",
      )
      .eq("is_active", true)
      .not("price", "is", null)
      .order("price", { ascending: true })
      .limit(500);

    if (dbError) {
      console.error("DB error:", dbError);
      return new Response(JSON.stringify({ error: "Failed to fetch tests" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Pre-filter by budget
    let filtered = tests || [];
    if (budget && budget !== "no-preference") {
      const budgetMap: Record<string, number> = {
        "under-50": 50,
        "50-100": 100,
        "100-200": 200,
        "200-500": 500,
      };
      const max = budgetMap[budget];
      if (max) {
        const budgetFiltered = filtered.filter(
          (t: { price?: number | null }) => t.price && t.price <= max,
        );
        // Only apply if there are enough results
        if (budgetFiltered.length >= 5) {
          filtered = budgetFiltered;
        }
      }
    }

    // Pre-filter by sample method
    if (sampleMethod === "home-kit") {
      const homeFiltered = filtered.filter(
        (t: { home_kit_available?: boolean | null }) => t.home_kit_available,
      );
      if (homeFiltered.length >= 5) filtered = homeFiltered;
    } else if (sampleMethod === "clinic-visit") {
      const clinicFiltered = filtered.filter(
        (t: { clinic_visit_available?: boolean | null }) =>
          t.clinic_visit_available,
      );
      if (clinicFiltered.length >= 5) filtered = clinicFiltered;
    }

    // Concern-driven prioritisation. When the user flags cancer screening,
    // surface tests containing oncology biomarkers (PSA, AFP, CEA, CA-125,
    // CA 19-9, CA 15-3, LDH, beta-hCG) ahead of hormone/general panels so
    // the AI sees them first and PSA wins for males.
    const CANCER_MARKERS = [
      "psa",
      "prostate specific antigen",
      "afp",
      "alpha-fetoprotein",
      "cea",
      "carcinoembryonic",
      "ca-125",
      "ca125",
      "ca 125",
      "ca-19",
      "ca19",
      "ca 19",
      "ca-15",
      "ca15",
      "ca 15",
      "ldh",
      "lactate dehydrogenase",
      "beta-hcg",
      "beta hcg",
      "tumour marker",
      "tumor marker",
      "cancer",
    ];
    const wantsCancerScreening = concerns.some(
      (c) =>
        c === "cancer-screening" ||
        c === "cancer" ||
        c.toLowerCase().includes("cancer"),
    );

    const isCancerTest = (t: any): boolean => {
      const haystack = [
        t.test_name,
        t.category,
        t.description,
        Array.isArray(t.biomarkers_list) ? t.biomarkers_list.join(" ") : "",
        t.who_should_test,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return CANCER_MARKERS.some((m) => haystack.includes(m));
    };
    const hasPsa = (t: any): boolean => {
      const hay = (
        t.test_name +
        " " +
        (Array.isArray(t.biomarkers_list) ? t.biomarkers_list.join(" ") : "")
      ).toLowerCase();
      return hay.includes("psa") || hay.includes("prostate specific antigen");
    };

    if (wantsCancerScreening) {
      const cancerTests = filtered.filter(isCancerTest);
      const otherTests = filtered.filter((t: any) => !isCancerTest(t));
      if (gender === "male") {
        // Surface PSA tests first for males
        cancerTests.sort(
          (a: any, b: any) => Number(hasPsa(b)) - Number(hasPsa(a)),
        );
      }
      filtered = [...cancerTests, ...otherTests];
    }

    // Limit to top 80 tests for AI context (sorted by relevance signals)
    const testsForAI = filtered
      .slice(0, 80)
      .map((t: Record<string, unknown>) => ({
        id: t.id,
        name: t.test_name,
        provider: t.provider_id,
        price: t.price,
        category: t.category,
        biomarkers: t.biomarker_count || 0,
        sampleType: t.sample_type,
        homeKit: t.home_kit_available,
        clinicVisit: t.clinic_visit_available,
        description: (t.description as string | null | undefined)?.slice(
          0,
          200,
        ),
        url: t.url,
        isCancerMarkerTest: wantsCancerScreening ? isCancerTest(t) : undefined,
      }));

    const userProfile = {
      who,
      gender,
      ageRange,
      goal,
      concerns: concerns || [],
      symptoms: symptoms || [],
      sampleMethod,
      budget,
      speed,
    };

    const systemPrompt = `You are a UK health screening adviser for YourHealth Checkup, a comparison platform for private diagnostic services. You are NOT a doctor and must NEVER provide a medical diagnosis.

Your task: Given a user's health profile and a list of available health tests from UK providers, recommend the 3 most clinically relevant tests.

RULES:
1. Rank by clinical relevance to the user's specific concerns, symptoms, age, and gender
2. Weight symptom combinations (e.g. fatigue + hair loss + weight gain strongly suggests thyroid testing)
3. For general health checks, prefer comprehensive panels with high biomarker counts
4. Respect budget preferences but note when a slightly higher-priced test offers significantly better coverage
5. Never claim a test can diagnose or treat a condition
6. Always recommend consulting a GP for concerning symptoms
7. Consider age-appropriate screening (e.g. PSA for men 50+, comprehensive panels for 40+)
8. For "preventive screening" goals, prioritise broad panels covering cardiovascular, metabolic, and nutritional markers
9. CANCER SCREENING RULE: If the user's concerns include "cancer-screening", you MUST rank tests containing oncology biomarkers (PSA, AFP, CEA, CA-125, CA 19-9, CA 15-3, LDH, beta-hCG) above hormone, vitamin, or general wellness tests. Tests flagged with isCancerMarkerTest=true take absolute priority. For male users, a PSA-containing test MUST be the "Best Match". Never recommend a testosterone or hormone panel as the top match when cancer screening is the stated concern.

RESPONSE FORMAT - Return ONLY valid JSON:
{
  "recommendations": [
    {
      "testId": "uuid",
      "testName": "string",
      "provider": "string",
      "price": number,
      "biomarkers": number,
      "url": "string or null",
      "badge": "Best Match" | "Best Value" | "Most Comprehensive",
      "reasons": ["reason1 tied to user answers", "reason2", "reason3"],
      "caveat": "optional note e.g. 'Requires clinic visit' or 'Higher cost but covers 3x more markers'"
    }
  ],
  "disclaimer": "A brief personalised disclaimer based on their symptoms, always ending with 'Consult your GP for personalised medical advice.'"
}

The first recommendation MUST have badge "Best Match". Assign "Best Value" and "Most Comprehensive" to the other two as appropriate.`;

    const userMessage = `USER PROFILE:
${JSON.stringify(userProfile, null, 2)}

AVAILABLE TESTS (${testsForAI.length} tests):
${JSON.stringify(testsForAI, null, 2)}

Based on this profile, recommend the 3 best tests. Return ONLY the JSON object.`;

    const aiResponse = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
        }),
      },
    );

    if (!aiResponse.ok) {
      if (aiResponse.status === 429) {
        return new Response(
          JSON.stringify({
            error:
              "Our recommendation service is busy. Please try again in a moment.",
          }),
          {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      if (aiResponse.status === 402) {
        return new Response(
          JSON.stringify({
            error: "Recommendation service temporarily unavailable.",
          }),
          {
            status: 402,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      const errText = await aiResponse.text();
      console.error("AI error:", aiResponse.status, errText);
      return new Response(
        JSON.stringify({ error: "Failed to generate recommendations" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const aiData = await aiResponse.json();
    const content = aiData.choices?.[0]?.message?.content;

    if (!content) {
      return new Response(
        JSON.stringify({ error: "No recommendations generated" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Parse JSON from AI response (handle markdown code blocks)
    let parsed;
    try {
      const jsonStr = content
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      // The reply is derived from the caller's screening answers: never log it.
      console.error("Failed to parse AI response: invalid JSON");
      return new Response(
        JSON.stringify({ error: "Failed to parse recommendations" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("quiz-recommendations error:", e);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
