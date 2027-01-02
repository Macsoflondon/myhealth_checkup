// The hidden gap detector (public): which areas of health a person's usual
// checks may leave out, the free NHS checks for their age, and listed tests.
//
// rules.ts always has an answer ready. Claude Haiku 5.5 then chooses which
// areas come first and words the reasons, inside about eight seconds: the
// facts are fixed, so the fastest model fits. When it does not answer, the
// visitor gets the rule-based answer.
//
// Open to visitors who are not signed in, on the test finder's limits. A
// sign-in check was added on 30/09/2026 to cap spending, before those limits
// existed. Public accounts closed on 08/12/2026, so it left the tool unusable.
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import { readAiPause } from "../_shared/ai-log.ts";
import { catalogueReader } from "../_shared/catalogue.ts";
import { CLAUDE_HAIKU, visitorClaudeAccess } from "../_shared/claude.ts";
import { corsHeaders } from "../_shared/cors.ts";
import {
  removeIdentifiers,
  ruleCounts,
  urgentAdvice,
} from "../_shared/health-text.ts";
import { canUsePersonalHealthRecordHistory } from "../_shared/personal-health-records.ts";
import {
  reservePaidCall,
  visitorLimitReached,
} from "../_shared/public-ai-limits.ts";
import { askClaudeForVisitor } from "../_shared/public-ai.ts";
import { ipRateKey } from "../_shared/rate-limit.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
import { isForUnder18 } from "../_shared/under-age.ts";
import { signedInUserId } from "../_shared/signed-in-user.ts";
import {
  SUGGESTION_COLUMNS,
  type CatalogueTest,
} from "../_shared/test-match.ts";
import {
  GAP_DETECTOR,
  GAP_PROMPT_VERSION,
  GAP_SCHEMA,
  GAP_SYSTEM,
  gapMessage,
  gapResponse,
  gapSupportResponse,
  gapUnderAgeResponse,
  readGapAnswer,
} from "./analysis.ts";
import { gapAreas } from "./rules.ts";
import {
  underAgeRequest,
  validateGapRequest,
  type GapProfile,
} from "./validate.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const LIMIT_MESSAGES = {
  minute: "You have sent a few requests quickly. Please wait a minute.",
  day: "You have reached today's limit for this tool. Please try again tomorrow.",
};

const readCatalogue = catalogueReader<CatalogueTest>(SUGGESTION_COLUMNS);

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
    "hidden-gap-detector",
    async (req) => {
      if (req.method === "OPTIONS")
        return new Response("ok", { headers: corsHeaders });
      if (req.method !== "POST")
        return json({ error: "Method not allowed" }, 405);

      const body = await readJsonBody(req);
      if (!body.ok) return invalidJsonResponse(corsHeaders);
      // An age under 18 gets the GP message, not a complaint about the form.
      const child = underAgeRequest(body.value);
      if (child !== null) return json(gapUnderAgeResponse(child));
      const checked = validateGapRequest(body.value);
      if (!checked.ok) return json({ error: checked.error }, 400);

      const startedAt = Date.now();
      const profile: GapProfile = {
        ...checked.profile,
        conditions: removeIdentifiers(checked.profile.conditions).text,
      };
      // Someone at risk gets help before any limit, setting or read can refuse them.
      if (urgentAdvice(profile.conditions)?.level === "crisis")
        return json(gapSupportResponse(profile));
      // The age is the visitor's own. The words can be about their child.
      if (isForUnder18(profile.conditions))
        return json(gapUnderAgeResponse(profile.conditions));

      const url = Deno.env.get("SUPABASE_URL") ?? "";
      const anonKey =
        Deno.env.get("SUPABASE_ANON_KEY") ??
        Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
        "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (!url || !anonKey || !serviceKey)
        return json({ error: "The tool is not configured." }, 500);

      const db = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const store = { url, serviceKey };

      try {
        const limit = await visitorLimitReached(
          db,
          GAP_DETECTOR,
          await ipRateKey(req.headers, serviceKey),
        );
        if (limit) return json({ error: LIMIT_MESSAGES[limit] }, 429);

        const access = visitorClaudeAccess((name) => Deno.env.get(name));
        const [tests, userId, pause] = await Promise.all([
          readCatalogue({ url, key: serviceKey }),
          signedInUserId(url, anonKey, req),
          access ? readAiPause(store, access.route) : null,
        ]);
        const areas = gapAreas(profile, tests);
        const answer = await askClaudeForVisitor({
          store,
          access,
          pause,
          reserve: () => reservePaidCall(db),
          startedAt,
          log: {
            jobType: GAP_DETECTOR,
            promptVersion: GAP_PROMPT_VERSION,
            userId,
            metadata: { areas_offered: areas.length },
          },
          ask: {
            model: CLAUDE_HAIKU,
            system: GAP_SYSTEM,
            user: gapMessage(profile, areas),
            schema: GAP_SCHEMA,
            effort: "low",
            // As in the test finder: a short choice the code checks, inside 8 s.
            thinking: "off",
            maxTokens: 2_000,
            parse: readGapAnswer(areas, tests, profile.conditions),
          },
          describe: ({ choices, dropped, replaced, broke }) => ({
            areas_chosen: choices.length,
            picks_dropped: dropped,
            texts_checked: choices.length + 1,
            texts_replaced: replaced,
            ...ruleCounts(broke),
          }),
        });
        const result = gapResponse(profile, areas, answer);

        if (canUsePersonalHealthRecordHistory(userId)) {
          await db.from("health_queries").insert({
            user_id: userId,
            query_text: `Hidden gap detector: ${profile.conditions || "no conditions given"}`,
            age: profile.age,
            gender: profile.gender,
            ai_response: result,
          });
        }

        return json(result);
      } catch (error) {
        console.error(
          `[${GAP_DETECTOR}] failed:`,
          error instanceof Error ? error.message : "unknown error",
        );
        return json(
          { error: "The tool could not run just now. Please try again." },
          503,
        );
      }
    },
    "visitors",
  ),
);
