// Translates page text for signed-in accounts and keeps each translation, so
// a text is paid for once. The rules for the model are in rules.ts.
//
// Stored translations cost nothing and count only against the minute. A
// request that needs the model also counts against the account's day, and every
// call has a time limit and a ceiling on tokens. A text that could not be
// translated is left out of the answer: the page keeps the English.
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import { corsHeaders } from "../_shared/cors.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import { askGateway } from "../_shared/lovable-gateway.ts";
import { dailyLimitHit } from "../_shared/public-ai-limits.ts";
import { hmacHex, rateLimitHit } from "../_shared/rate-limit.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
import {
  LANGUAGES,
  MAX_TEXT_LENGTH,
  MAX_TEXTS,
  maxTokensFor,
  TRANSLATE_SCHEMA,
  TRANSLATE_SYSTEM,
  usableTranslation,
} from "./rules.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const FUNCTION = "translate";
const MODEL = "google/gemini-2.5-flash-lite";
/** Requests by one account in a minute, answered from the store or not. */
const MINUTE_LIMIT = 60;
/** Requests by one account in 24 hours that needed the model. */
const DAILY_LIMIT = 200;
const AT_ONCE = 10;
const CALL_MS = 15_000;
/** No new call starts after this long. */
const ALL_CALLS_MS = 30_000;

const UNAVAILABLE = "Translation is not available just now. Please try again.";

const json = (
  body: unknown,
  status = 200,
  extra: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });

/** The key a translation is stored under. An address, not a safeguard. */
async function sourceHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Runs the work for each item, a few at a time. */
async function eachOf<T>(
  items: readonly T[],
  work: (item: T) => Promise<unknown>,
): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        if (item !== undefined) await work(item);
      }
    }),
  );
}

Deno.serve(
  withInvocationLog(
    "translate",
    async (req) => {
      if (req.method === "OPTIONS")
        return new Response("ok", { headers: corsHeaders });

      const body = await readJsonBody(req);
      if (!body.ok) return invalidJsonResponse(corsHeaders);

      try {
        const { texts, language } = (body.value ?? {}) as Record<
          string,
          unknown
        >;
        if (
          !Array.isArray(texts) ||
          typeof language !== "string" ||
          !Object.hasOwn(LANGUAGES, language)
        )
          return json(
            { error: "Send texts and a language we translate to." },
            400,
          );
        if (texts.length === 0 || texts.length > MAX_TEXTS)
          return json({ error: `Send 1 to ${MAX_TEXTS} texts.` }, 400);
        if (
          !(texts as unknown[]).every(
            (text) =>
              typeof text === "string" && text.length <= MAX_TEXT_LENGTH,
          )
        )
          return json(
            { error: `Each text holds ${MAX_TEXT_LENGTH} characters at most.` },
            400,
          );

        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        // Signed-in accounts only: the Auth server must accept the caller's token.
        const token = (req.headers.get("Authorization") ?? "").replace(
          /^Bearer\s+/i,
          "",
        );
        const { data: auth } = token
          ? await db.auth.getUser(token)
          : { data: { user: null } };
        if (!auth.user) return json({ error: "Sign-in required" }, 401);

        // The limits follow the verified account. One that cannot be counted
        // refuses the request: they are what bounds the spending.
        const account = await hmacHex(serviceKey, auth.user.id);
        const limited = (seconds: number) =>
          json(
            { error: "Too many translations. Please try again later." },
            429,
            {
              "Retry-After": String(seconds),
            },
          );
        try {
          if (!(await rateLimitHit(db, FUNCTION, account, MINUTE_LIMIT)))
            return limited(60);
        } catch {
          console.error(`[${FUNCTION}] the minute limit could not be counted`);
          return json({ error: UNAVAILABLE }, 503);
        }

        const unique = [...new Set(texts as string[])];
        const hashes = new Map(
          await Promise.all(
            unique.map(async (text) => [text, await sourceHash(text)] as const),
          ),
        );
        const { data: stored, error: storeError } = await db
          .from("translations_cache")
          .select("source_hash, translated_text")
          .eq("language", language)
          .in("source_hash", [...hashes.values()]);
        // Without the store every text would be paid for again.
        if (storeError) {
          console.error(`[${FUNCTION}] stored translations could not be read`);
          return json({ error: UNAVAILABLE }, 503);
        }
        const known = new Map(
          (stored ?? []).map((row) => [row.source_hash, row.translated_text]),
        );
        const translations: Record<string, string> = {};
        const wanted: string[] = [];
        for (const text of unique) {
          const hit = known.get(hashes.get(text));
          if (hit) translations[text] = hit;
          // Nothing to translate in a number, a dash or a space.
          else if (/\p{L}/u.test(text)) wanted.push(text);
        }
        const cached = Object.keys(translations).length;
        if (wanted.length === 0) return json({ translations, cached });

        const apiKey = Deno.env.get("LOVABLE_API_KEY");
        if (!apiKey) {
          console.error(`[${FUNCTION}] LOVABLE_API_KEY is not set`);
          return json({ error: UNAVAILABLE }, 503);
        }
        try {
          if (
            !(await dailyLimitHit(
              db,
              `${FUNCTION}-daily`,
              account,
              DAILY_LIMIT,
            ))
          )
            return cached > 0 ? json({ translations, cached }) : limited(3_600);
        } catch {
          console.error(`[${FUNCTION}] the daily limit could not be counted`);
          return json({ error: UNAVAILABLE }, 503);
        }

        const started = Date.now();
        const rows: Record<string, string>[] = [];
        const failures = new Map<string, number>();
        const fail = (why: string) =>
          failures.set(why, (failures.get(why) ?? 0) + 1);
        // An empty account or a busy service fails the next text as well.
        let stopped = false;
        await eachOf(wanted, async (text) => {
          const left = ALL_CALLS_MS - (Date.now() - started);
          if (stopped || left <= 0) return fail("not_tried");
          const answer = await askGateway(
            {
              model: MODEL,
              system: TRANSLATE_SYSTEM,
              user: JSON.stringify({ language: LANGUAGES[language], text }),
              schema: TRANSLATE_SCHEMA,
              maxTokens: maxTokensFor(text),
              timeoutMs: Math.min(CALL_MS, left),
            },
            apiKey,
          );
          if (!answer.ok) {
            if (["out_of_credits", "rate_limited"].includes(answer.failure))
              stopped = true;
            return fail(answer.failure);
          }
          const translated = usableTranslation(text, answer.value, language);
          if (translated === null) return fail("not_a_translation");
          translations[text] = translated;
          rows.push({
            source_hash: hashes.get(text) ?? "",
            language,
            source_text: text,
            translated_text: translated,
          });
        });
        if (failures.size > 0)
          console.warn(
            `[${FUNCTION}] left in English: ${JSON.stringify(Object.fromEntries(failures))}`,
          );

        if (rows.length > 0) {
          const { error } = await db
            .from("translations_cache")
            .upsert(rows, { onConflict: "source_hash,language" });
          if (error)
            console.error(`[${FUNCTION}] translations could not be stored`);
        }
        return rows.length === 0 && cached === 0
          ? json({ error: UNAVAILABLE }, 502)
          : json({ translations, cached, translated: rows.length });
      } catch (error) {
        return internalErrorResponse(FUNCTION, error, corsHeaders);
      }
    },
    "visitors",
  ),
);
