// Explains the markers on a blood test report to a signed-in account holder.
// The rules for what goes in and what may come back are in analysis.ts.
//
// Each account has a limit by the minute and by the day, each call a time
// limit and a ceiling on tokens. When the model does not answer, the account
// holder gets our own description of each marker.
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import {
  afterResponse,
  registerPromptVersion,
  writeAiLog,
} from "../_shared/ai-log.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import { ruleCounts } from "../_shared/health-text.ts";
import { askGateway } from "../_shared/lovable-gateway.ts";
import { canUsePersonalHealthRecordHistory } from "../_shared/personal-health-records.ts";
import { dailyLimitHit } from "../_shared/public-ai-limits.ts";
import { hmacHex, rateLimitHit } from "../_shared/rate-limit.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
import {
  ANALYSIS_PROMPT_VERSION,
  ANALYSIS_SCHEMA,
  ANALYSIS_SYSTEM,
  analysisMessage,
  analysisResponse,
  checkAnswer,
  checkInput,
  isNamed,
  underAgeAnalysis,
  type MarkerInfo,
} from "./analysis.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const FUNCTION = "blood-test-analysis";
/** The site names this model's maker to the account holder before they send. */
const MODEL = "google/gemini-3-flash-preview";
export const MINUTE_LIMIT = 5;
export const DAILY_LIMIT = 20;
const MAX_TOKENS = 8_000;
const TIMEOUT_MS = 25_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });

Deno.serve(
  withInvocationLog(
    "blood-test-analysis",
    async (req) => {
      if (req.method === "OPTIONS")
        return new Response("ok", { headers: corsHeaders });
      if (req.method !== "POST")
        return json({ error: "Method not allowed" }, 405);

      const authorization = req.headers.get("Authorization");
      if (!authorization) return json({ error: "Please sign in first." }, 401);
      const body = await readJsonBody(req);
      if (!body.ok) return invalidJsonResponse(corsHeaders);

      try {
        const url = Deno.env.get("SUPABASE_URL")!;
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const auth = { persistSession: false, autoRefreshToken: false };
        // Reads run with the caller's own token, so row security applies.
        const supabase = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
          auth,
          global: { headers: { Authorization: authorization } },
        });
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser(
          authorization.replace(/^Bearer\s+/i, ""),
        );
        if (authError || !user)
          return json({ error: "Please sign in again." }, 401);

        // Nothing is counted, read, sent or stored for someone under 18.
        const underAge = underAgeAnalysis(body.value);
        if (underAge) return json(underAge);
        const checked = checkInput(body.value);
        if (!checked.ok) return json({ error: checked.error }, 400);
        const { input } = checked;

        // A limit that cannot be counted refuses the call: it is what bounds the
        // spending.
        const limits = createClient(url, serviceKey, { auth });
        try {
          const account = await hmacHex(serviceKey, user.id);
          if (!(await rateLimitHit(limits, FUNCTION, account, MINUTE_LIMIT)))
            return json(
              { error: "Please wait a minute before you try again." },
              429,
            );
          if (
            !(await dailyLimitHit(
              limits,
              `${FUNCTION}-daily`,
              account,
              DAILY_LIMIT,
            ))
          )
            return json(
              {
                error:
                  "You have reached today's limit for this tool. Please try again tomorrow.",
              },
              429,
            );
        } catch {
          console.error(`[${FUNCTION}] the limit could not be counted`);
          return json(
            { error: "This tool is not available just now. Please try again." },
            503,
          );
        }

        const names = [...new Set(input.readings.map(({ name }) => name))];
        const { data: library, error: libraryError } = await supabase
          .from("biomarkers_library")
          .select(
            "biomarker_name, description, unit_of_measurement, normal_range_male, normal_range_female",
          )
          .or(names.map(isNamed).join(","));
        if (libraryError)
          console.warn(`[${FUNCTION}] marker descriptions could not be read`);
        const info = new Map(
          ((library ?? []) as MarkerInfo[]).map((entry) => [
            entry.biomarker_name.toLowerCase(),
            entry,
          ]),
        );
        const infoFor = (name: string) => info.get(name.toLowerCase());

        // Stage 1 keeps previousValues empty and never reads stored health history.
        const historicalData = canUsePersonalHealthRecordHistory(user.id)
          ? (
              await supabase
                .from("biomarker_readings")
                .select("biomarker_name, value, recorded_at")
                .eq("user_id", user.id)
                .in("biomarker_name", names)
                .order("recorded_at", { ascending: false })
                .limit(100)
            ).data
          : [];
        const previousFor = (name: string) =>
          (historicalData ?? [])
            .filter(
              (row) =>
                String(row.biomarker_name).toLowerCase() === name.toLowerCase(),
            )
            .slice(0, 5)
            .map((row) => ({
              value: Number(row.value),
              date: String(row.recorded_at),
            }));

        const askedAt = Date.now();
        const answer = await askGateway(
          {
            model: MODEL,
            system: ANALYSIS_SYSTEM,
            user: analysisMessage(input, infoFor),
            schema: ANALYSIS_SCHEMA,
            maxTokens: MAX_TOKENS,
            timeoutMs: TIMEOUT_MS,
          },
          Deno.env.get("LOVABLE_API_KEY"),
        );
        if (!answer.ok)
          console.warn(`[${FUNCTION}] our own words used: ${answer.failure}`);
        const words = answer.ok ? checkAnswer(input, answer.value) : null;
        // No account id, no marker and no word: only how the answer fared. The
        // row names no route, so it never ends or starts a pause of Claude.
        const store = { url, serviceKey };
        afterResponse(
          Promise.all([
            writeAiLog(store, {
              job_type: FUNCTION,
              prompt_version: ANALYSIS_PROMPT_VERSION,
              model: MODEL,
              success: answer.ok && words !== null,
              error_type: answer.ok
                ? words === null
                  ? "ai_invalid_output"
                  : null
                : `ai_${answer.failure}`,
              error_message: null,
              latency_ms: Date.now() - askedAt,
              input_tokens: null,
              output_tokens: null,
              total_tokens: null,
              user_id: null,
              metadata: {
                texts_checked: words?.checked ?? 0,
                texts_replaced: words?.broke.length ?? 0,
                ...ruleCounts(words?.broke ?? []),
              },
            }),
            registerPromptVersion(store, {
              promptKey: FUNCTION,
              version: ANALYSIS_PROMPT_VERSION,
              jobType: FUNCTION,
              content: ANALYSIS_SYSTEM,
            }),
          ]),
        );
        const result = analysisResponse(
          input,
          infoFor,
          previousFor,
          answer.ok ? answer.value : null,
        );

        // Stage 2 only: stage 1 answers are stateless and write no health query.
        if (canUsePersonalHealthRecordHistory(user.id)) {
          const saved = await supabase.from("health_queries").insert({
            user_id: user.id,
            query_text: `Blood test analysis: ${names.join(", ")}`,
            ai_response: result,
            age: input.age,
            gender: input.gender,
          });
          // The answer still goes out. Its copy would be missing from History.
          if (saved.error)
            console.error(`[${FUNCTION}] the analysis could not be saved`);
        }

        return json(result);
      } catch (error) {
        return internalErrorResponse(FUNCTION, error, corsHeaders);
      }
    },
    "visitors",
  ),
);
