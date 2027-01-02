// os-plugins: the AI OS (Crux Control) plugin service.
//
// Actions (POST JSON body { action, ... }):
// - status (admin): readiness of every sync and service plugin, with where
//   each credential was found (never its value).
// - sync (admin or the hourly cron): pulls each ready plugin's API into
//   os_plugin_snapshots and logs the attempt in os_plugin_sync_log. The cron
//   gets 502 and one sentence when a plugin could not do its work.
// - test (admin): one cheap authenticated call for one plugin.
// - brief (admin, on a button press): writes the AI briefing, checks its
//   numbers against the facts sent and stores it for the page to read.
//
// verify_jwt is off in config.toml because lib/auth.ts does its own checks:
// the service role key for the cron, or an admin with an MFA session.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { getOsPlugin, OS_PLUGINS } from "../_shared/os/catalog.ts";
import {
  OS_BRIEF_PLUGIN,
  osBriefAttemptDataset,
  osBriefDataset,
  type OsStatusResponse,
  type OsStoredBrief,
  type OsSyncResponse,
} from "../_shared/os/contract.ts";
import {
  aiCallRow,
  registerPromptVersion,
  writeAiLog,
} from "../_shared/ai-log.ts";
import { resolveClaudeAccess } from "../_shared/claude.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import { getAdapter } from "./adapters/index.ts";
import {
  type BriefAttempt,
  BRIEF_JOB,
  BRIEF_PROMPT_VERSION,
  BRIEF_SYSTEM,
  type BriefInput,
  BriefInputError,
  isBriefRange,
  isTooSoon,
  parseBriefRequest,
  readStoredBrief,
  recentFailure,
  testClaude,
  unavailableBrief,
  waitingBrief,
  writeBrief,
} from "./brief.ts";
import { authenticate, FUNCTION_NAME, json } from "./lib/auth.ts";
import {
  createRuntime,
  pluginState,
  runSync,
  runTest,
  StoreReadError,
  syncFailure,
  syncPlugins,
  toStatus,
} from "./lib/runner.ts";
import { VaultReadError } from "./lib/secrets.ts";
import { withAdminCors } from "../_shared/admin-cors.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const ACTIONS = ["status", "sync", "test", "brief"] as const;
type Action = (typeof ACTIONS)[number];

const MAX_BODY_CHARS = 200_000;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function serviceDb() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (url === "" || key === "") {
    throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(
  withInvocationLog(
    "os-plugins",
    withAdminCors(async (req) => {
      if (req.method !== "POST") {
        return json({ error: "Use POST." }, 405);
      }

      try {
        const auth = await authenticate(req);
        if (!auth.ok) return auth.response;
        const { caller } = auth;

        const raw = await req.text();
        if (raw.length > MAX_BODY_CHARS) {
          return json({ error: "The request is too large." }, 413);
        }
        let body: unknown;
        try {
          body = raw.trim() === "" ? {} : JSON.parse(raw);
        } catch {
          return json({ error: "The request body must be JSON." }, 400);
        }
        if (!isRecord(body) || typeof body.action !== "string") {
          return json({ error: "Say which action to run." }, 400);
        }
        if (!(ACTIONS as readonly string[]).includes(body.action)) {
          const name = body.action.slice(0, 40);
          return json({ error: `Unknown action "${name}".` }, 400);
        }
        const action = body.action as Action;
        if (caller.kind === "service" && action !== "sync") {
          return json({ error: "The service key may only run sync." }, 403);
        }

        const runtime = await createRuntime(serviceDb());

        switch (action) {
          case "status": {
            const plugins = OS_PLUGINS.filter(
              (p) => p.kind === "sync" || p.kind === "service",
            );
            const states = await Promise.all(
              plugins.map((p) => pluginState(runtime, p)),
            );
            const ai = states.find((s) => s.plugin.id === OS_BRIEF_PLUGIN);
            const response: OsStatusResponse = {
              plugins: states.map(toStatus),
              ai_available: Boolean(ai && ai.enabled && ai.readiness.ready),
              checked_at: new Date().toISOString(),
            };
            return json(response);
          }

          case "sync": {
            let pluginIds: string[] | undefined;
            if (body.plugins !== undefined && body.plugins !== null) {
              if (
                !Array.isArray(body.plugins) ||
                !body.plugins.every((p) => typeof p === "string")
              ) {
                return json(
                  { error: "plugins must be a list of plugin ids." },
                  400,
                );
              }
              pluginIds = body.plugins as string[];
            }
            // The trigger follows the caller, whatever the body says.
            const trigger = caller.kind === "service" ? "cron" : "manual";
            const response: OsSyncResponse = {
              results: await runSync(runtime, pluginIds, trigger),
            };
            // The page shows each result. The scheduled job has only the status.
            const failure =
              trigger === "cron" ? syncFailure(response.results) : null;
            return failure
              ? json({ error: failure, ...response }, 502)
              : json(response);
          }

          case "test": {
            const id = typeof body.plugin === "string" ? body.plugin : "";
            if (id === OS_BRIEF_PLUGIN) {
              const plugin = getOsPlugin(OS_BRIEF_PLUGIN);
              if (!plugin) return json({ error: "Unknown plugin." }, 400);
              return json(
                await runTest(runtime, plugin, (state) =>
                  testClaude(
                    resolveClaudeAccess((name) => state.secrets.values[name]),
                  ),
                ),
              );
            }
            const plugin = syncPlugins().find((p) => p.id === id);
            const adapter = plugin ? getAdapter(plugin.id) : undefined;
            if (!plugin || !adapter) {
              return json({ error: "Unknown plugin." }, 400);
            }
            return json(
              await runTest(runtime, plugin, (_state, ctx) =>
                adapter.test(ctx),
              ),
            );
          }

          case "brief": {
            // The page before 29/12/2026 asked on every visit and sent no range.
            const { range } = body;
            if (!isBriefRange(range)) {
              return json(
                unavailableBrief(
                  "This page is out of date. Reload it to ask for a briefing.",
                ),
              );
            }
            let input: BriefInput;
            try {
              input = parseBriefRequest(body);
            } catch (e) {
              if (e instanceof BriefInputError) {
                return json({ error: e.message }, 400);
              }
              throw e;
            }
            const { facts } = input;
            if (facts.length === 0) {
              return json(
                { error: "There are no figures to summarise yet." },
                400,
              );
            }
            const plugin = getOsPlugin(OS_BRIEF_PLUGIN);
            const state = plugin && (await pluginState(runtime, plugin));
            if (!state?.enabled) {
              return json({
                brief: unavailableBrief(
                  "The AI briefing is turned off in Plugins.",
                ),
                facts,
              } satisfies OsStoredBrief);
            }

            const key = {
              plugin_id: OS_BRIEF_PLUGIN,
              dataset: osBriefDataset(range),
            };
            const attemptKey = {
              plugin_id: OS_BRIEF_PLUGIN,
              dataset: osBriefAttemptDataset(range),
            };
            const { data: rows, error: readError } = await runtime.db
              .from("os_plugin_snapshots")
              .select("dataset, payload")
              .eq("plugin_id", OS_BRIEF_PLUGIN)
              .in("dataset", [key.dataset, attemptKey.dataset]);
            // Without the last one there is no way to tell a repeat from a new
            // request, and a repeat costs credits.
            if (readError) {
              throw new StoreReadError("Could not read the last briefing.");
            }
            const payloadOf = (dataset: string): unknown =>
              rows?.find((row) => row.dataset === dataset)?.payload;
            const last = readStoredBrief(payloadOf(key.dataset));
            if (last && isTooSoon(last)) {
              return json({ ...last, repeated: true } satisfies OsStoredBrief);
            }
            const failure = recentFailure(payloadOf(attemptKey.dataset));
            if (failure) {
              return json({
                brief: waitingBrief(failure),
                facts,
              } satisfies OsStoredBrief);
            }

            const { brief, result } = await writeBrief(
              input,
              resolveClaudeAccess((name) => state.secrets.values[name]),
            );
            const store = {
              url: Deno.env.get("SUPABASE_URL") ?? "",
              serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
            };
            await Promise.all([
              writeAiLog(
                store,
                aiCallRow(
                  {
                    jobType: BRIEF_JOB,
                    promptVersion: BRIEF_PROMPT_VERSION,
                    userId: caller.kind === "admin" ? caller.userId : null,
                    metadata: {
                      range,
                      facts: facts.length,
                      points_dropped: brief.dropped,
                    },
                  },
                  result,
                ),
              ),
              registerPromptVersion(store, {
                promptKey: BRIEF_JOB,
                version: BRIEF_PROMPT_VERSION,
                jobType: BRIEF_JOB,
                content: BRIEF_SYSTEM,
              }),
            ]);
            const written: OsStoredBrief = { brief, facts };
            // Claude answered and was paid, but gave nothing to show. A refusal
            // that cost nothing, such as no credits left, can be retried at once.
            const holdRepeat = async (reason: string) => {
              const at = new Date().toISOString();
              const { error } = await runtime.db
                .from("os_plugin_snapshots")
                .upsert(
                  {
                    ...attemptKey,
                    payload: { at, reason } satisfies BriefAttempt,
                    fetched_at: at,
                  },
                  { onConflict: "plugin_id,dataset" },
                );
              if (error) {
                console.error("[os-plugins] the failed attempt was not stored");
              }
            };
            if (brief.mode === "failed" && result.usage !== null) {
              await holdRepeat(brief.reason ?? "");
            }
            if (brief.mode === "ai") {
              const { error } = await runtime.db
                .from("os_plugin_snapshots")
                .upsert(
                  { ...key, payload: written, fetched_at: brief.generated_at },
                  { onConflict: "plugin_id,dataset" },
                );
              if (error) {
                // The page reads the stored copy, so a briefing that was not
                // stored does not exist for it. Say so: the page used to be
                // told "written" and then showed nothing.
                console.error("[os-plugins] the briefing was not stored");
                await holdRepeat("The briefing could not be saved.");
                return json({
                  facts,
                  brief: {
                    ...brief,
                    mode: "failed",
                    headline: null,
                    points: [],
                    reason:
                      "Claude wrote a briefing but it could not be saved. Wait 10 minutes, then try again.",
                  },
                } satisfies OsStoredBrief);
              }
            }
            return json(written);
          }

          default:
            return json({ error: "Unknown action." }, 400);
        }
      } catch (e) {
        if (e instanceof VaultReadError || e instanceof StoreReadError) {
          console.error(`[${FUNCTION_NAME}] ${e.message}`);
          return json({ error: e.message }, 502);
        }
        return internalErrorResponse(FUNCTION_NAME, e, {});
      }
    }),
  ),
);
