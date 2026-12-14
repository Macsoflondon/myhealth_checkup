import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { canUsePersonalHealthRecordHistory } from "../_shared/personal-health-records.ts";
import {
  buildUserMessage,
  MEDICAL_DISCLAIMER,
  SYSTEM_MESSAGE,
  validateGapRequest,
} from "./validate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ??
    "",
);

const RATE_LIMIT_MAX = 5; // per IP per window
const RATE_LIMIT_WINDOW_MIN = 10;

interface AvailableTest {
  test_name: string;
  provider_id: string;
  price: number | null;
  category: string | null;
}

interface GapRecommendation {
  testName?: string;
  price?: number | null;
}

interface Gap {
  recommendedTests?: GapRecommendation[];
}

interface GapResult {
  medicalDisclaimer?: string;
  coverageScore: number;
  gaps?: Gap[];
}

const json = (payload: unknown, status: number) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid request" }, 400);
    }

    // Derive user id ONLY from a verified JWT; never trust a client-supplied id.
    let verifiedUserId: string | null = null;
    const authHeader = req.headers.get("Authorization") ?? "";
    if (authHeader.toLowerCase().startsWith("bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const { data: userData, error: userErr } =
            await supabase.auth.getUser(token);
          if (!userErr && userData?.user?.id) {
            verifiedUserId = userData.user.id;
          }
        } catch (e) {
          console.warn("hidden-gap-detector: failed to verify JWT", e);
        }
      }
    }

    // Paid AI calls are restricted to signed-in users so anonymous callers cannot spend credits.
    if (!verifiedUserId) {
      return new Response(
        JSON.stringify({ error: "Please sign in to run the gap analysis." }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // No key, no analysis: say so plainly instead of failing with a 500.
    const openAIApiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAIApiKey)
      return json({ error: "AI analysis is unavailable" }, 503);

    // Age 18 to 100, gender and lifestyle from fixed lists (validate.ts).
    const validation = validateGapRequest(body);
    if (!validation.ok) return json({ error: validation.error }, 400);
    const profile = validation.profile;

    // Per-user rate limit on the paid OpenAI endpoint, keyed on the verified
    // user ID. Forwarding headers are caller-controlled and cannot be trusted.
    const ip = `user:${verifiedUserId}`;
    const windowStart = new Date(
      Date.now() - RATE_LIMIT_WINDOW_MIN * 60_000,
    ).toISOString();
    const { count: recentCount } = await supabase
      .from("api_rate_limits")
      .select("*", { count: "exact", head: true })
      .eq("client_key", ip)
      .eq("endpoint", "hidden-gap-detector")
      .gte("window_start", windowStart);
    if ((recentCount ?? 0) >= RATE_LIMIT_MAX) {
      return new Response(
        JSON.stringify({
          error: "Too many requests. Please try again shortly.",
        }),
        {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    await supabase.from("api_rate_limits").insert({
      client_key: ip,
      endpoint: "hidden-gap-detector",
      window_start: new Date().toISOString(),
      request_count: 1,
    });

    // Fetch available tests from trusted providers
    const { data: availableTests, error: testsError } = await supabase
      .from("provider_tests")
      .select("test_name, provider_id, price, category, description, is_active")
      .eq("is_active", true)
      .in("provider_id", ["medichecks", "lola-health", "goodbody-clinic"]);

    if (testsError) {
      console.error("Error fetching tests:", testsError);
      throw new Error("Unable to fetch available tests");
    }

    const testsByCategory = (availableTests ?? []).reduce<
      Record<
        string,
        Array<{ name: string; provider: string; price: number | null }>
      >
    >((acc, test: AvailableTest) => {
      const cat = test.category ?? "General";
      if (!acc[cat]) acc[cat] = [];
      const providerNames: Record<string, string> = {
        medichecks: "Medichecks",
        "lola-health": "Lola Health",
        "goodbody-clinic": "GoodBody Clinic",
      };
      acc[cat].push({
        name: test.test_name,
        provider: providerNames[test.provider_id] ?? test.provider_id,
        price: test.price,
      });
      return acc;
    }, {});

    const availableTestsForPrompt = (availableTests ?? [])
      .slice(0, 80)
      .map((t: AvailableTest) => {
        const providerNames: Record<string, string> = {
          medichecks: "Medichecks",
          "lola-health": "Lola Health",
          "goodbody-clinic": "GoodBody Clinic",
        };
        return `- ${t.test_name} (${providerNames[t.provider_id] ?? t.provider_id}, £${t.price ?? "TBC"}, category: ${t.category ?? "General"})`;
      })
      .join("\n");

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAIApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          // The system message is a constant; the profile is user-role data.
          { role: "system", content: SYSTEM_MESSAGE },
          {
            role: "user",
            content: buildUserMessage(profile, availableTestsForPrompt),
          },
        ],
        max_tokens: 2000,
        temperature: 0.2,
        response_format: { type: "json_object" },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("OpenAI API error:", errorText);
      throw new Error(`OpenAI API error: ${response.status}`);
    }

    const aiResponse = await response.json();
    const content = aiResponse.choices[0].message.content;

    let result: GapResult;
    try {
      result = JSON.parse(content) as GapResult;
    } catch (parseError) {
      // The reply is derived from the caller's health answers: never log it.
      console.error("Failed to parse AI response: invalid JSON");
      throw new Error("Failed to parse AI response");
    }

    // Validate and sanitise the disclaimer
    if (
      !result.medicalDisclaimer?.includes("not") &&
      !result.medicalDisclaimer?.includes("advice")
    ) {
      result.medicalDisclaimer = MEDICAL_DISCLAIMER;
    }

    // Clamp coverage score
    if (typeof result.coverageScore === "number") {
      result.coverageScore = Math.max(0, Math.min(100, result.coverageScore));
    } else {
      result.coverageScore = 0;
    }

    // Enrich with actual prices from DB where possible
    if (Array.isArray(result.gaps)) {
      result.gaps = result.gaps.map((gap) => ({
        ...gap,
        recommendedTests: (gap.recommendedTests ?? []).map((rec) => {
          const recommendationName = rec.testName
            ?.toLowerCase()
            .substring(0, 20);
          const dbTest = recommendationName
            ? (availableTests ?? []).find((t: AvailableTest) =>
                t.test_name.toLowerCase().includes(recommendationName),
              )
            : undefined;
          return {
            ...rec,
            price: dbTest?.price ?? rec.price ?? null,
          };
        }),
      }));
    }

    // Stage 2 only: stage 1 answers are stateless and write no health query.
    if (canUsePersonalHealthRecordHistory(verifiedUserId)) {
      try {
        await supabase.from("health_queries").insert({
          user_id: verifiedUserId,
          query_text: `Hidden Gap Detector: age:${profile.age} gender:${profile.gender} lifestyle:${profile.lifestyle ?? "unknown"}`,
          age: profile.age,
          gender: profile.gender,
          ai_response: result,
        });
      } catch (storageError) {
        console.error("Failed to store gap analysis:", storageError);
      }
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in hidden-gap-detector:", error);
    return new Response(
      JSON.stringify({
        error: "Unable to run gap analysis at this time. Please try again.",
        medicalDisclaimer: MEDICAL_DISCLAIMER,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
