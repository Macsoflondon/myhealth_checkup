import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import { generateText } from "npm:ai";
import {
  invalidJsonResponse,
  readJsonBody,
} from "../_shared/request-body.ts";
import { z } from "npm:zod";
import { createOpenAI } from "npm:@ai-sdk/openai";
import { resolveOpenAiApiKey } from "./configuration.ts";
import {
  DAILY_ENDPOINT,
  GLOBAL_DAILY_CLIENT_KEY,
  GLOBAL_DAILY_ENDPOINT,
  MINUTE_LIMIT,
  decideDailyCap,
  decideGlobalDailyCap,
  rateLimitClientKey,
  recommendationMode,
} from "./rate-limit.ts";
import { canUsePersonalHealthRecordHistory } from "../_shared/personal-health-records.ts";

type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];
type SupabaseClient = ReturnType<typeof createClient<Database>>;

interface Database {
  public: {
    Tables: {
      api_rate_limits: {
        Row: {
          id: string;
          endpoint: string;
          client_key: string;
          request_count: number;
          window_start: string;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          endpoint: string;
          client_key: string;
          request_count?: number;
          window_start: string;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          endpoint?: string;
          client_key?: string;
          request_count?: number;
          window_start?: string;
          created_at?: string | null;
        };
      };
      ai_operation_logs: {
        Row: {
          id: string;
          job_type: string;
          user_id: string | null;
          latency_ms: number | null;
          success: boolean | null;
          error_type: string | null;
          error_message: string | null;
          model: string | null;
          metadata: Json | null;
        };
        Insert: {
          id?: string;
          job_type: string;
          user_id?: string | null;
          latency_ms?: number | null;
          success?: boolean | null;
          error_type?: string | null;
          error_message?: string | null;
          model?: string | null;
          metadata?: Json | null;
        };
        Update: {
          id?: string;
          job_type?: string;
          user_id?: string | null;
          latency_ms?: number | null;
          success?: boolean | null;
          error_type?: string | null;
          error_message?: string | null;
          model?: string | null;
          metadata?: Json | null;
        };
      };
      health_queries: {
        Row: {
          id: string;
          user_id: string;
          query_text: string;
          age: number | null;
          gender: string | null;
          ai_response: Json | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          query_text: string;
          age?: number | null;
          gender?: string | null;
          ai_response?: Json | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          query_text?: string;
          age?: number | null;
          gender?: string | null;
          ai_response?: Json | null;
        };
      };
      unified_provider_tests: {
        Row: ProviderTestRow;
        Insert: Record<string, never>;
        Update: Record<string, never>;
      };
    };
  };
}

type Gender = "male" | "female" | "other";
type MethodPreference = "home" | "clinic" | "either";
type Urgency = "low" | "medium" | "high";

interface AiHumanContextRequest {
  query_text: string;
  gender?: Gender | null;
  age?: number | null;
  method_preference?: MethodPreference | null;
}

interface CandidateTest {
  id: string;
  testName: string;
  provider: string;
  providerId: string;
  price: number | null;
  category: string;
  description: string;
  biomarkerCount: number;
  sampleType: string;
  homeKitAvailable: boolean;
  clinicVisitAvailable: boolean;
  biomarkers: string[];
  url: string | null;
  score: number;
  collectionFeeNote: string | null;
}

interface AnalysisResult {
  medicalDisclaimer: string;
  analysis: string;
  recommendedTests: Array<{
    testName: string;
    provider: string;
    providerId: string;
    price: number | null;
    reason: string;
    category: string;
    urgency: Urgency;
    confidence: number;
    actualTestId?: string;
    collectionFeeNote?: string | null;
  }>;
  generalGuidance: string;
  whenToSeeDoctor: string;
  hasRecommendations: boolean;
}

interface ProviderTestRow {
  id: string;
  test_name: string;
  provider_id: string;
  price: number | null;
  total_expected_cost: number | null;
  collection_fee_note: string | null;
  category_primary: string | null;
  description: string | null;
  biomarker_count: number | null;
  sample_type: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  biomarkers_list: unknown;
  url: string | null;
  is_popular: boolean | null;
  popularity_rank: number | null;
}

const requestSchema = z.object({
  // Keep in step with MAX_QUERY_LENGTH in src/components/testFinder/TestFinderQuiz.tsx.
  query_text: z.string().trim().min(3).max(2_400),
  gender: z.enum(["male", "female", "other"]).nullable().optional(),
  age: z.number().int().min(16).max(120).nullable().optional(),
  method_preference: z.enum(["home", "clinic", "either"]).nullable().optional(),
});

const aiResponseSchema = z.object({
  analysis: z.string().min(20).max(900),
  generalGuidance: z.string().min(20).max(700),
  whenToSeeDoctor: z.string().min(20).max(700),
  recommendedTests: z
    .array(
      z.object({
        actualTestId: z.string().optional(),
        testName: z.string().min(1),
        provider: z.string().min(1),
        providerId: z.string().min(1),
        price: z.number().nullable(),
        reason: z.string().min(20).max(500),
        category: z.string().min(1),
        urgency: z.enum(["low", "medium", "high"]),
        confidence: z.number().min(0).max(100),
      }),
    )
    .min(1)
    .max(3),
});

// 2026-10-26: unified_provider_tests.sample_type is a token (venous, capillary, ...).
// Show users and the model a label; capillary is the QuickDraw home device, never venous.
// Mirrors src/lib/sampleType.ts.
const SAMPLE_LABELS: Record<string, string> = {
  venous: "Venous blood draw",
  finger_prick: "Finger-prick",
  capillary: "QuickDraw upper-arm device (no finger-prick)",
  saliva: "Saliva",
  stool: "Stool sample",
  nail: "Nail clipping",
  urine: "Urine",
  urine_or_swab: "Urine or swab",
  buccal_swab: "Cheek swab",
  multiple: "Multiple sample types",
};

function sampleTypeLabel(raw: string | null): string {
  const s = (raw ?? "").trim();
  if (!s) return "Not stated";
  return SAMPLE_LABELS[s.toLowerCase()] ?? s;
}

const providerNames: Record<string, string> = {
  medichecks: "Medichecks",
  randox: "Randox Health",
  "lola-health": "Lola Health",
  "goodbody-clinic": "GOODBODY Clinic",
  "london-medical-laboratory": "London Medical Laboratory",
  "london-health-company": "London Health Company",
  clinilabs: "Clinilabs",
  "medical-diagnosis": "Medical Diagnosis",
  "blood-tests-london": "Blood Tests London",
};

const queryGroups: Array<{ keywords: string[]; boosts: string[] }> = [
  {
    keywords: ["fatigue", "tired", "energy", "hair", "weight", "cold"],
    boosts: [
      "thyroid",
      "iron",
      "ferritin",
      "vitamin",
      "b12",
      "folate",
      "wellness",
    ],
  },
  {
    keywords: ["thyroid", "tsh", "t3", "t4"],
    boosts: ["thyroid", "tsh", "t3", "t4"],
  },
  {
    keywords: [
      "hormone",
      "menopause",
      "cycle",
      "period",
      "fertility",
      "testosterone",
    ],
    boosts: [
      "hormone",
      "menopause",
      "fertility",
      "testosterone",
      "oestradiol",
      "amh",
    ],
  },
  {
    keywords: ["heart", "cholesterol", "cardio", "blood pressure"],
    boosts: ["heart", "cholesterol", "lipid", "cardio", "hba1c"],
  },
  {
    keywords: ["gut", "digest", "bowel", "stomach"],
    boosts: ["gut", "digest", "microbiome", "stool"],
  },
  {
    keywords: ["cancer", "screening", "prostate", "psa", "tumour", "tumor"],
    boosts: [
      "psa",
      "prostate",
      "tumour",
      "tumor",
      "cancer",
      "cea",
      "ca-125",
      "afp",
    ],
  },
  {
    keywords: ["fitness", "sport", "performance", "training"],
    boosts: ["sport", "performance", "fitness", "testosterone", "cortisol"],
  },
  {
    keywords: ["general", "wellness", "prevent", "check", "overall"],
    boosts: ["general", "wellness", "advanced", "ultimate", "comprehensive"],
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function cleanText(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex -- remove control characters before storage or model use
      .replace(/[\x00-\x1F\x7F]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function readBiomarkers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? cleanText(item) : ""))
    .filter(Boolean)
    .slice(0, 20);
}

function clampConfidence(value: number): number {
  return Math.max(55, Math.min(98, Math.round(value)));
}

function stripJsonFences(text: string): string {
  return text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function scoreCandidate(
  row: ProviderTestRow,
  request: AiHumanContextRequest,
): CandidateTest {
  const biomarkers = readBiomarkers(row.biomarkers_list);
  const category = row.category_primary || "general-health";
  // Total expected cost includes any mandatory collection fee.
  const totalCost = row.total_expected_cost ?? row.price;
  const provider = providerNames[row.provider_id] || row.provider_id;
  const haystack = [
    row.test_name,
    row.provider_id,
    category,
    row.description || "",
    row.sample_type || "",
    biomarkers.join(" "),
  ]
    .join(" ")
    .toLowerCase();
  const query = request.query_text.toLowerCase();
  const tokens = query.split(/[^a-z0-9]+/).filter((token) => token.length > 2);

  let score = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) score += 9;
  }
  for (const group of queryGroups) {
    if (group.keywords.some((keyword) => query.includes(keyword))) {
      score +=
        group.boosts.filter((boost) => haystack.includes(boost)).length * 12;
    }
  }
  if (row.is_popular) score += 8;
  if (row.popularity_rank) score += Math.max(0, 7 - row.popularity_rank);
  score += Math.min(row.biomarker_count || 0, 60) / 6;
  if (request.method_preference === "home" && row.home_kit_available)
    score += 10;
  if (request.method_preference === "clinic" && row.clinic_visit_available)
    score += 10;
  if (
    request.gender === "male" &&
    /female|women|ovarian|menopause|amh|pregnancy/.test(haystack)
  )
    score -= 25;
  if (
    request.gender === "female" &&
    /male|men's|prostate|psa|testosterone/.test(haystack)
  )
    score -= 18;
  if (totalCost != null && totalCost <= 100) score += 3;

  return {
    id: row.id,
    testName: row.test_name,
    provider,
    providerId: row.provider_id,
    price: totalCost,
    collectionFeeNote: row.collection_fee_note,
    category,
    description: row.description || "",
    biomarkerCount: row.biomarker_count || 0,
    sampleType: sampleTypeLabel(row.sample_type),
    homeKitAvailable: row.home_kit_available === true,
    clinicVisitAvailable: row.clinic_visit_available === true,
    biomarkers,
    url: row.url,
    score,
  };
}

function fallbackResult(
  request: AiHumanContextRequest,
  candidates: CandidateTest[],
): AnalysisResult {
  const selected = candidates.slice(0, 3);
  return {
    medicalDisclaimer:
      "This information is for educational purposes only and is not medical advice. myhealth checkup does not provide medical care, diagnosis, or treatment. Always discuss symptoms or test results with your GP or another qualified healthcare professional.",
    analysis:
      "Based on your stated wellness interests, these tests appear most relevant for comparing private diagnostic options. The suggestions prioritise matching biomarkers, sample method preference, transparent pricing and provider availability.",
    generalGuidance:
      "Use these recommendations as a comparison starting point. Check each provider page for the full biomarker list, sample requirements, typical turnaround and any separate phlebotomy or clinical review costs before booking.",
    whenToSeeDoctor:
      "Speak to your GP or a qualified healthcare professional if symptoms are persistent, worsening, unexplained, or affecting daily life. Seek urgent medical help for severe, sudden, or concerning symptoms.",
    hasRecommendations: selected.length > 0,
    recommendedTests: selected.map((test, index) => ({
      testName: test.testName,
      provider: test.provider,
      providerId: test.providerId,
      price: test.price,
      reason: `${test.testName} matches the themes in your query and includes ${test.biomarkerCount || "multiple"} listed biomarker${test.biomarkerCount === 1 ? "" : "s"} for comparison.`,
      category: test.category,
      urgency: index === 0 ? "medium" : "low",
      confidence: clampConfidence(
        86 - index * 7 + Math.min(test.score, 20) / 2,
      ),
      actualTestId: test.id,
      collectionFeeNote: test.collectionFeeNote,
    })),
  };
}

async function getOptionalUserId(
  supabaseUrl: string,
  supabaseAnonKey: string,
  req: Request,
): Promise<string | null> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

async function checkRateLimit(
  supabase: SupabaseClient,
  clientKey: string,
): Promise<boolean> {
  const endpoint = "ai-human-context";
  const windowStart = new Date(Date.now() - 60_000).toISOString();
  const { data, error } = await supabase
    .from("api_rate_limits")
    .select("id, request_count")
    .eq("endpoint", endpoint)
    .eq("client_key", clientKey)
    .gte("window_start", windowStart)
    .maybeSingle();

  if (error) return true;
  if (!data) {
    await supabase.from("api_rate_limits").insert({
      endpoint,
      client_key: clientKey,
      request_count: 1,
      window_start: new Date().toISOString(),
    });
    return true;
  }
  const row = data as { id: string; request_count: number };
  if (Number(row.request_count) >= MINUTE_LIMIT) return false;
  await supabase
    .from("api_rate_limits")
    .update({ request_count: Number(row.request_count) + 1 })
    .eq("id", row.id);
  return true;
}

/** Rolling 24-hour cap per IP, stored in api_rate_limits. */
async function checkDailyCap(
  supabase: SupabaseClient,
  clientKey: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("api_rate_limits")
    .select("id, request_count, window_start")
    .eq("endpoint", DAILY_ENDPOINT)
    .eq("client_key", clientKey)
    .order("window_start", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return true;
  const row = data as {
    id: string;
    request_count: number;
    window_start: string;
  } | null;
  const decision = decideDailyCap(row, Date.now());
  if (!decision.allowed) return false;
  if (decision.action === "start") {
    if (row) {
      await supabase
        .from("api_rate_limits")
        .update({ request_count: 1, window_start: new Date().toISOString() })
        .eq("id", row.id);
    } else {
      await supabase.from("api_rate_limits").insert({
        endpoint: DAILY_ENDPOINT,
        client_key: clientKey,
        request_count: 1,
        window_start: new Date().toISOString(),
      });
    }
  } else if (row) {
    await supabase
      .from("api_rate_limits")
      .update({ request_count: decision.nextCount })
      .eq("id", row.id);
  }
  return true;
}

interface GlobalCapResult {
  allowed: boolean;
  justReached: boolean;
}

/**
 * Reserve one paid call in the shared rolling window. Failed storage or a
 * concurrent update fails closed to keyword scoring, never to extra AI spend.
 */
async function checkGlobalDailyCap(
  supabase: SupabaseClient,
): Promise<GlobalCapResult> {
  const { data, error } = await supabase
    .from("api_rate_limits")
    .select("id, request_count, window_start")
    .eq("endpoint", GLOBAL_DAILY_ENDPOINT)
    .eq("client_key", GLOBAL_DAILY_CLIENT_KEY)
    .order("window_start", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { allowed: false, justReached: false };

  const row = data as {
    id: string;
    request_count: number;
    window_start: string;
  } | null;
  const decision = decideGlobalDailyCap(row, Date.now());
  if (!decision.allowed) return { allowed: false, justReached: false };

  if (!row) {
    const { error: insertError } = await supabase
      .from("api_rate_limits")
      .insert({
        endpoint: GLOBAL_DAILY_ENDPOINT,
        client_key: GLOBAL_DAILY_CLIENT_KEY,
        request_count: 1,
        window_start: new Date().toISOString(),
      });
    return { allowed: !insertError, justReached: false };
  }

  const nextCount = decision.action === "start" ? 1 : decision.nextCount;
  const nextWindow =
    decision.action === "start" ? new Date().toISOString() : row.window_start;
  const { data: updated, error: updateError } = await supabase
    .from("api_rate_limits")
    .update({ request_count: nextCount, window_start: nextWindow })
    .eq("id", row.id)
    .eq("request_count", Number(row.request_count))
    .select("id")
    .maybeSingle();

  return {
    allowed: !updateError && updated !== null,
    justReached: !updateError && updated !== null && decision.justReached,
  };
}

async function logOperation(
  supabase: SupabaseClient,
  details: {
    userId: string | null;
    latencyMs: number;
    success: boolean;
    errorType?: string;
    errorMessage?: string;
    model?: string;
    recommendationsCount?: number;
  },
): Promise<void> {
  await supabase.from("ai_operation_logs").insert({
    job_type: "ai-human-context",
    user_id: details.userId,
    latency_ms: details.latencyMs,
    success: details.success,
    error_type: details.errorType || null,
    error_message: details.errorMessage || null,
    model: details.model || "gpt-4o-mini",
    metadata: { recommendations_count: details.recommendationsCount || 0 },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  // A malformed body is refused before any client, rate-limit or log write.
  const jsonBody = await readJsonBody(req);
  if (!jsonBody.ok) return invalidJsonResponse(corsHeaders);

  const startedAt = Date.now();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseAnonKey =
    Deno.env.get("SUPABASE_ANON_KEY") ||
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ||
    "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const openaiApiKey = resolveOpenAiApiKey((name) => Deno.env.get(name));

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return jsonResponse(
      { error: "Recommendation service is not configured" },
      500,
    );
  }
  const serviceClient = createClient<Database>(supabaseUrl, supabaseServiceKey);
  const userId = await getOptionalUserId(supabaseUrl, supabaseAnonKey, req);
  // Anonymous visitors receive AI matching too (owner decision 27/11/2026);
  // cost is bounded by the per-IP minute and daily caps below.
  // The key is a keyed hash of the trusted IP; the raw IP is never stored.
  const clientKey = await rateLimitClientKey(req.headers, supabaseServiceKey);

  try {
    const parsed = requestSchema.safeParse(jsonBody.value);
    if (!parsed.success) {
      return jsonResponse(
        {
          error:
            "Please enter a short wellness goal or health interest before generating recommendations.",
        },
        400,
      );
    }
    const body = parsed.data;

    const allowed = await checkRateLimit(serviceClient, clientKey);
    if (!allowed) {
      return jsonResponse(
        {
          error:
            "Too many recommendation requests. Please wait a minute before trying again.",
        },
        429,
      );
    }
    const withinDailyCap = await checkDailyCap(serviceClient, clientKey);
    if (!withinDailyCap) {
      return jsonResponse(
        {
          error:
            "You've reached today's limit for recommendations. Please try again tomorrow.",
        },
        429,
      );
    }

    const { data: rows, error: testsError } = await serviceClient
      .from("unified_provider_tests")
      .select(
        "id, test_name, provider_id, price, total_expected_cost, collection_fee_note, category_primary, description, biomarker_count, sample_type, home_kit_available, clinic_visit_available, biomarkers_list, url, is_popular, popularity_rank",
      )
      .not("price", "is", null)
      .order("is_popular", { ascending: false, nullsFirst: false })
      .order("price", { ascending: true })
      .limit(700);

    if (testsError) {
      throw new Error(`provider test lookup failed: ${testsError.message}`);
    }

    const candidates = ((rows || []) as ProviderTestRow[])
      .map((row) => scoreCandidate(row, body))
      .sort((a, b) => b.score - a.score || (a.price || 0) - (b.price || 0));

    if (candidates.length === 0) {
      return jsonResponse({
        medicalDisclaimer:
          "This information is for educational purposes only and is not medical advice. Please consult your GP or healthcare professional regarding any health concerns or symptoms.",
        analysis:
          "No matching active tests are available to compare at the moment.",
        recommendedTests: [],
        generalGuidance:
          "Please try a broader wellness goal or check back once provider data has refreshed.",
        whenToSeeDoctor:
          "Speak to your GP or a qualified healthcare professional if symptoms are persistent, worsening, unexplained, or affecting daily life.",
        hasRecommendations: false,
      });
    }

    const fallback = fallbackResult(body, candidates);
    let result = fallback;

    // Without a configured key everyone gets keyword scoring.
    if (!openaiApiKey) {
      await logOperation(serviceClient, {
        userId,
        latencyMs: Date.now() - startedAt,
        success: true,
        recommendationsCount: fallback.recommendedTests.length,
      });
      return jsonResponse(fallback);
    }

    const globalCap = await checkGlobalDailyCap(serviceClient);
    if (globalCap.justReached) {
      console.warn(
        "[ai-human-context] Global paid AI rolling 24-hour ceiling reached; later requests use keyword scoring.",
      );
    }
    if (recommendationMode(true, globalCap.allowed) === "keyword-scoring") {
      await logOperation(serviceClient, {
        userId,
        latencyMs: Date.now() - startedAt,
        success: true,
        errorType: "global_daily_limit_reached",
        errorMessage: "Paid AI skipped; returned scoring-based fallback",
        recommendationsCount: fallback.recommendedTests.length,
      });
      return jsonResponse(fallback);
    }

    const openai = createOpenAI({ apiKey: openaiApiKey });
    const candidatesForAi = candidates.slice(0, 30).map((candidate) => ({
      actualTestId: candidate.id,
      testName: candidate.testName,
      provider: candidate.provider,
      providerId: candidate.providerId,
      price: candidate.price,
      category: candidate.category,
      biomarkerCount: candidate.biomarkerCount,
      sampleType: candidate.sampleType,
      homeKitAvailable: candidate.homeKitAvailable,
      clinicVisitAvailable: candidate.clinicVisitAvailable,
      biomarkers: candidate.biomarkers.slice(0, 12),
    }));

    try {
      const { text } = await generateText({
        model: openai("gpt-4o-mini"),
        system: `You are an AI powering myhealth checkup's AI Wellness Recommendations. myhealth checkup is a UK private diagnostics comparison platform, not a medical provider. Use British English. Never diagnose, never claim a test confirms or rules out disease, and never imply NHS integration. Recommend only tests from the supplied candidate list. Each candidate's price is the total expected cost in GBP, including any mandatory collection fee.`,
        prompt: `User request:\n${JSON.stringify(body)}\n\nCandidate tests:\n${JSON.stringify(candidatesForAi)}\n\nReturn ONLY a valid JSON object matching this TypeScript shape, with no markdown or commentary:\n{\n  "analysis": string,\n  "generalGuidance": string,\n  "whenToSeeDoctor": string,\n  "recommendedTests": [\n    {\n      "actualTestId": string,\n      "testName": string,\n      "provider": string,\n      "providerId": string,\n      "price": number | null,\n      "reason": string,\n      "category": string,\n      "urgency": "low" | "medium" | "high",\n      "confidence": number\n    }\n  ]\n}\n\nRecommend 1 to 3 tests.`,
        temperature: 0.2,
      });

      const parsedAi = aiResponseSchema.safeParse(
        JSON.parse(stripJsonFences(text)),
      );
      if (!parsedAi.success) {
        console.error(
          "[ai-human-context] AI response schema validation failed:",
          JSON.stringify(parsedAi.error.issues),
        );
        throw new Error("AI response did not match recommendation schema");
      }
      const object = parsedAi.data;

      const candidateById = new Map(
        candidates.map((candidate) => [candidate.id, candidate]),
      );
      const normalisedRecommendations = object.recommendedTests.map(
        (recommendation, index) => {
          const candidate = recommendation.actualTestId
            ? candidateById.get(recommendation.actualTestId)
            : candidates[index];
          const safeCandidate = candidate || candidates[index] || candidates[0];
          return {
            testName: safeCandidate.testName,
            provider: safeCandidate.provider,
            providerId: safeCandidate.providerId,
            price: safeCandidate.price,
            reason: recommendation.reason,
            category: safeCandidate.category,
            urgency: recommendation.urgency,
            confidence: clampConfidence(recommendation.confidence),
            actualTestId: safeCandidate.id,
            collectionFeeNote: safeCandidate.collectionFeeNote,
          };
        },
      );

      result = {
        medicalDisclaimer: fallback.medicalDisclaimer,
        analysis: object.analysis,
        recommendedTests: normalisedRecommendations,
        generalGuidance: object.generalGuidance,
        whenToSeeDoctor: object.whenToSeeDoctor,
        hasRecommendations: normalisedRecommendations.length > 0,
      };
    } catch (aiError) {
      const aiMessage =
        aiError instanceof Error ? aiError.message : "Unknown AI error";
      console.error(
        "[ai-human-context] AI generation failed, using fallback:",
        aiMessage,
      );
      await logOperation(serviceClient, {
        userId,
        latencyMs: Date.now() - startedAt,
        success: false,
        errorType: "ai_fallback_used",
        errorMessage: `AI failed (${aiMessage.slice(0, 400)}), returned scoring-based fallback`,
        model: "gpt-4o-mini",
      });
      result = fallback;
    }

    if (canUsePersonalHealthRecordHistory(userId)) {
      await serviceClient.from("health_queries").insert({
        user_id: userId,
        query_text: cleanText(body.query_text),
        age: body.age || null,
        gender: body.gender || null,
        ai_response: result,
      });
    }

    await logOperation(serviceClient, {
      userId,
      latencyMs: Date.now() - startedAt,
      success: true,
      recommendationsCount: result.recommendedTests.length,
    });

    return jsonResponse(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown recommendation error";
    console.error("[ai-human-context] Fatal error:", message);
    await logOperation(serviceClient, {
      userId,
      latencyMs: Date.now() - startedAt,
      success: false,
      errorType: "generation_error",
      errorMessage: message.slice(0, 500),
    });
    return jsonResponse(
      { error: "Unable to generate recommendations. Please try again." },
      500,
    );
  }
});
