// The test finder (public): matches a visitor's words to listed tests.
//
// The matching rules always have an answer ready. Claude Haiku 5.5 then
// chooses from their shortlist, inside about eight seconds. When it is slow,
// paused, over the daily ceiling or not set up, the visitor gets the
// rule-based answer instead.
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import { z } from "npm:zod@4.6.6";
import { readAiPause } from "../_shared/ai-log.ts";
import { catalogueReader } from "../_shared/catalogue.ts";
import { CLAUDE_HAIKU, visitorClaudeAccess } from "../_shared/claude.ts";
import { corsHeaders } from "../_shared/cors.ts";
import {
  ADULT_AGE,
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
  matchTests,
  type CatalogueTest,
} from "../_shared/test-match.ts";
import {
  FINDER,
  FINDER_PROMPT_VERSION,
  FINDER_SCHEMA,
  FINDER_SYSTEM,
  finderMessage,
  finderResponse,
  finderShortlist,
  readFinderAnswer,
  supportResponse,
  underAgeResponse,
  type FinderRequest,
} from "./finder.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const requestSchema = z.object({
  // Keep in step with MAX_QUERY_LENGTH in src/components/testFinder/TestFinderQuiz.tsx.
  query_text: z.string().trim().min(3).max(2_400),
  gender: z.enum(["male", "female", "other"]).nullable().optional(),
  age: z.number().int().min(1).max(120).nullable().optional(),
  method_preference: z.enum(["home", "clinic", "either"]).nullable().optional(),
});

const LIMIT_MESSAGES = {
  minute:
    "Too many recommendation requests. Please wait a minute before trying again.",
  day: "You've reached today's limit for recommendations. Please try again tomorrow.",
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
    "ai-human-context",
    async (req) => {
      if (req.method === "OPTIONS")
        return new Response("ok", { headers: corsHeaders });
      if (req.method !== "POST")
        return json({ error: "Method not allowed" }, 405);

      // A malformed body is refused before any client, limit or log write.
      const body = await readJsonBody(req);
      if (!body.ok) return invalidJsonResponse(corsHeaders);
      const parsed = requestSchema.safeParse(body.value);
      if (!parsed.success)
        return json(
          {
            error:
              "Please enter a short wellness goal or health interest before generating recommendations.",
          },
          400,
        );

      const startedAt = Date.now();
      const { query_text, gender, age, method_preference } = parsed.data;
      const cleaned = removeIdentifiers(query_text);
      const request: FinderRequest = {
        text: cleaned.text,
        age: age ?? null,
        sex: gender === "male" || gender === "female" ? gender : null,
        method:
          method_preference === "home" || method_preference === "clinic"
            ? method_preference
            : null,
      };
      // Someone at risk gets help before any limit, setting or read can refuse them.
      const urgent = urgentAdvice(request.text);
      if (urgent?.level === "crisis")
        return json(supportResponse(request.text));
      // The same youngest age as the gap detector. No test is suggested below it.
      // The tests listed are for adults. A parent can ask for a child, and the
      // guided quiz asks for no age, so the visitor's words count too.
      if (
        (request.age !== null && request.age < ADULT_AGE) ||
        isForUnder18(request.text)
      )
        return json(underAgeResponse(request.text));

      const url = Deno.env.get("SUPABASE_URL") ?? "";
      const anonKey =
        Deno.env.get("SUPABASE_ANON_KEY") ??
        Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
        "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (!url || !anonKey || !serviceKey)
        return json({ error: "Recommendation service is not configured" }, 500);

      const db = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const store = { url, serviceKey };

      try {
        // Open to visitors who are not signed in (owner decision 27/11/2026). The
        // key is a keyed hash of the trusted address, never the address itself.
        const limit = await visitorLimitReached(
          db,
          FINDER,
          await ipRateKey(req.headers, serviceKey),
        );
        if (limit) return json({ error: LIMIT_MESSAGES[limit] }, 429);

        const access = visitorClaudeAccess((name) => Deno.env.get(name));
        const [tests, userId, pause] = await Promise.all([
          readCatalogue({ url, key: serviceKey }),
          signedInUserId(url, anonKey, req),
          access ? readAiPause(store, access.route) : null,
        ]);

        const matches = matchTests(request, tests);
        // "I took too many tablets" names no test, and a general health check
        // would only get in the way of help.
        if (urgent && !matches.understood)
          return json(supportResponse(request.text));
        const shortlist = finderShortlist(matches.ranked);
        const answer =
          shortlist.length === 0
            ? null
            : await askClaudeForVisitor({
                store,
                access,
                pause,
                reserve: () => reservePaidCall(db),
                startedAt,
                log: {
                  jobType: FINDER,
                  promptVersion: FINDER_PROMPT_VERSION,
                  userId,
                  metadata: {
                    tests_matched: matches.ranked.length,
                    tests_offered: shortlist.length,
                    understood: matches.understood,
                  },
                },
                ask: {
                  model: CLAUDE_HAIKU,
                  system: FINDER_SYSTEM,
                  user: finderMessage(request, matches.topics, shortlist),
                  schema: FINDER_SCHEMA,
                  effort: "low",
                  // Measured live on 29/12/2026: with thinking the answer took 6 s of an
                  // 8 s limit and the first call ran out of time. Without it the same
                  // request takes 2 to 3 s. readFinderAnswer checks every pick and text.
                  thinking: "off",
                  maxTokens: 2_000,
                  parse: readFinderAnswer(shortlist, tests, request.text),
                },
                describe: ({ picks, dropped, replaced, broke }) => ({
                  recommendations_count: picks.length,
                  picks_dropped: dropped,
                  texts_checked: picks.length + 1,
                  texts_replaced: replaced,
                  ...ruleCounts(broke),
                }),
              });
        const result = finderResponse(request, matches, answer);

        if (canUsePersonalHealthRecordHistory(userId)) {
          await db.from("health_queries").insert({
            user_id: userId,
            query_text: request.text,
            age: request.age,
            gender: gender ?? null,
            ai_response: result,
          });
        }

        return json(result);
      } catch (error) {
        console.error(
          `[${FINDER}] failed:`,
          error instanceof Error ? error.message : "unknown error",
        );
        return json(
          { error: "Unable to generate recommendations. Please try again." },
          503,
        );
      }
    },
    "visitors",
  ),
);
