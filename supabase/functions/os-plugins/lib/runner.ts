// Sync and test orchestration for os-plugins: works out which plugins are
// ready, runs their adapters with time limits, stores the snapshots and
// writes one sync-log row per attempt, begun before the sync starts so a second
// one cannot overlap it. Plugins that are turned off or not set up are skipped
// before any outbound call.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import {
  OS_PLUGINS,
  type OsPluginDefinition,
} from "../../_shared/os/catalog.ts";
import type {
  OsPluginStatus,
  OsSyncResult,
  OsSyncTrigger,
  OsTestResponse,
} from "../../_shared/os/contract.ts";
import { getAdapter } from "../adapters/index.ts";
import type {
  AdapterContext,
  AdapterResult,
  PluginAdapter,
  RpcClient,
} from "../adapters/types.ts";
import { createHttp, errorText, redact } from "./http.ts";
import {
  assessReadiness,
  createVaultReader,
  describeMissing,
  effectiveConfig,
  type Readiness,
  type ResolvedSecrets,
  resolvePluginSecrets,
  type VaultReader,
} from "./secrets.ts";

export type ServiceDb = SupabaseClient;

export const SYNC_TIMEOUT_MS = 60_000;
export const TEST_TIMEOUT_MS = 30_000;
export const MANUAL_COOLDOWN_MS = 60_000;
/** A run still open after this was stopped: the sync limit, and time to save. */
export const RUNNING_LIMIT_MS = SYNC_TIMEOUT_MS + 60_000;
const MESSAGE_MAX = 2000;

const DATASET_RE = /^[a-z0-9_]{1,60}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A table the function depends on could not be read. */
export class StoreReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreReadError";
  }
}

/** The database's own words go to the function's log, ours to the caller. */
function storeFault(
  message: string,
  cause: { message: string } | null,
): StoreReadError {
  console.error(`[os-plugins] ${message}`, cause?.message ?? "no answer");
  return new StoreReadError(message);
}

class TimeLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeLimitError";
  }
}

type PluginSettings = { enabled: boolean; config: Record<string, unknown> };

export type Runtime = {
  db: ServiceDb;
  rpc: RpcClient;
  settings: Map<string, PluginSettings>;
  vault: VaultReader;
};

export type PluginState = {
  plugin: OsPluginDefinition;
  enabled: boolean;
  config: Record<string, unknown>;
  secrets: ResolvedSecrets;
  readiness: Readiness;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Trims to `max` characters without splitting a surrogate pair. */
export function clip(text: string, max = MESSAGE_MAX): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max - 1).join("")}…`;
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function secretList(state: PluginState): string[] {
  return Object.values(state.secrets.values);
}

/** Error text safe for the sync log and the dashboard. */
function failureMessage(e: unknown, secrets: string[]): string {
  console.error(
    "[os-plugins] a plugin failed:",
    e instanceof Error ? redact(`${e.name}: ${e.message}`, secrets) : "unknown",
  );
  const raw = errorText(e, "The plugin stopped on a fault in our code.");
  return clip(redact(raw, secrets));
}

function withTimeLimit<T>(
  work: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeLimitError(message)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

function rpcClient(db: ServiceDb): RpcClient {
  return {
    rpc: (fn, args) => db.rpc(fn, args),
  };
}

export async function createRuntime(db: ServiceDb): Promise<Runtime> {
  const { data, error } = await db
    .from("os_plugin_settings")
    .select("plugin_id, enabled, config");
  if (error) {
    throw storeFault("Could not read the plugin settings.", error);
  }
  const settings = new Map<string, PluginSettings>();
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    if (typeof row.plugin_id !== "string") continue;
    settings.set(row.plugin_id, {
      enabled: row.enabled !== false,
      config: isRecord(row.config) ? row.config : {},
    });
  }
  const rpc = rpcClient(db);
  return { db, rpc, settings, vault: createVaultReader(rpc) };
}

export async function pluginState(
  runtime: Runtime,
  plugin: OsPluginDefinition,
): Promise<PluginState> {
  const saved = runtime.settings.get(plugin.id);
  const config = effectiveConfig(plugin, saved?.config);
  const secrets = await resolvePluginSecrets(plugin, runtime.vault);
  return {
    plugin,
    enabled: saved?.enabled ?? true,
    config,
    secrets,
    readiness: assessReadiness(plugin, config, secrets.values),
  };
}

export function toStatus(state: PluginState): OsPluginStatus {
  return {
    plugin_id: state.plugin.id,
    enabled: state.enabled,
    ready: state.readiness.ready,
    secrets: state.secrets.sources,
    missing_secrets: state.readiness.missing_secrets,
    missing_config: state.readiness.missing_config,
  };
}

/** Catalogue plugins of kind "sync" that have a registered adapter. */
export function syncPlugins(): OsPluginDefinition[] {
  return OS_PLUGINS.filter((p) => p.kind === "sync" && getAdapter(p.id));
}

function buildContext(
  runtime: Runtime,
  state: PluginState,
  previous: Record<string, unknown>,
  now: Date,
): AdapterContext {
  return {
    plugin: state.plugin,
    config: state.config,
    secrets: state.secrets.values,
    http: createHttp(fetch, secretList(state)),
    db: runtime.rpc,
    previous,
    now,
  };
}

async function writeLog(
  runtime: Runtime,
  row: {
    plugin_id: string;
    trigger: OsSyncTrigger | "test";
    status: "ok" | "error" | "skipped";
    started_at: Date;
    records: number | null;
    message: string | null;
  },
): Promise<void> {
  const { error } = await runtime.db.from("os_plugin_sync_log").insert({
    plugin_id: row.plugin_id,
    trigger: row.trigger,
    status: row.status,
    started_at: row.started_at.toISOString(),
    finished_at: new Date().toISOString(),
    records: row.records,
    message: row.message === null ? null : clip(row.message),
  });
  if (error) {
    console.error(
      `[os-plugins] sync log insert failed for ${row.plugin_id}: ${error.message}`,
    );
  }
}

type Claim =
  | { log_id: number }
  | { log_id: null; refused: "running" | "too_soon"; wait_seconds: number };

/** Opens the plugin's log row, or says why another run is in the way. */
async function beginSync(
  runtime: Runtime,
  pluginId: string,
  trigger: OsSyncTrigger,
): Promise<Claim> {
  const { data, error } = await runtime.db.rpc("os_begin_plugin_sync", {
    p_plugin: pluginId,
    p_trigger: trigger,
    p_running_seconds: RUNNING_LIMIT_MS / 1000,
    p_manual_wait_seconds: MANUAL_COOLDOWN_MS / 1000,
  });
  const row = (Array.isArray(data) ? data[0] : null) as Claim | null;
  if (error || !row) {
    throw storeFault("Could not open the sync log.", error);
  }
  return row;
}

/** Closes the row beginSync opened. */
async function finishLog(
  runtime: Runtime,
  logId: number,
  result: Pick<OsSyncResult, "status" | "records" | "message">,
): Promise<void> {
  const { error } = await runtime.db
    .from("os_plugin_sync_log")
    .update({
      status: result.status,
      records: result.records,
      message: result.message === null ? null : clip(result.message),
      finished_at: new Date().toISOString(),
    })
    .eq("id", logId);
  if (error) {
    console.error(
      `[os-plugins] sync log ${logId} was not closed: ${error.message}`,
    );
  }
}

/** Stores each returned dataset; returns warnings for anything left out. */
async function saveDatasets(
  runtime: Runtime,
  plugin: OsPluginDefinition,
  out: AdapterResult,
): Promise<string[]> {
  const warnings: string[] = [];
  const fetchedAt = new Date().toISOString();
  const rows: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const d of Array.isArray(out.datasets) ? out.datasets : []) {
    if (
      !d ||
      typeof d.dataset !== "string" ||
      !DATASET_RE.test(d.dataset) ||
      !plugin.datasets.includes(d.dataset)
    ) {
      warnings.push(
        `Ignored a dataset the catalogue does not list (${String(d?.dataset)}).`,
      );
      continue;
    }
    if (d.payload === undefined || d.payload === null) {
      warnings.push(`Dataset ${d.dataset} came back empty and was not saved.`);
      continue;
    }
    if (seen.has(d.dataset)) continue;
    seen.add(d.dataset);
    rows.push({
      plugin_id: plugin.id,
      dataset: d.dataset,
      payload: d.payload,
      period_start:
        typeof d.period_start === "string" && DATE_RE.test(d.period_start)
          ? d.period_start
          : null,
      period_end:
        typeof d.period_end === "string" && DATE_RE.test(d.period_end)
          ? d.period_end
          : null,
      fetched_at: fetchedAt,
    });
  }
  if (rows.length === 0) return warnings;
  const { error } = await runtime.db
    .from("os_plugin_snapshots")
    .upsert(rows, { onConflict: "plugin_id,dataset" });
  if (error) {
    throw storeFault("Could not save the results.", error);
  }
  return warnings;
}

async function runOne(
  runtime: Runtime,
  state: PluginState,
  adapter: PluginAdapter,
  previous: Record<string, unknown>,
  logId: number,
  now: Date,
): Promise<OsSyncResult> {
  const started = new Date();
  const secrets = secretList(state);
  try {
    const out = await withTimeLimit(
      adapter.sync(buildContext(runtime, state, previous, now)),
      SYNC_TIMEOUT_MS,
      `The sync took longer than ${SYNC_TIMEOUT_MS / 1000} s and was stopped.`,
    );
    const warnings = [
      ...(Array.isArray(out.warnings) ? out.warnings : []),
      ...(await saveDatasets(runtime, state.plugin, out)),
    ].filter((w) => typeof w === "string" && w.trim() !== "");
    const message =
      warnings.length > 0
        ? clip(redact(warnings.map(sentence).join(" "), secrets))
        : null;
    const records =
      typeof out.records === "number" && Number.isFinite(out.records)
        ? Math.max(0, Math.round(out.records))
        : null;
    const result: OsSyncResult = {
      plugin_id: state.plugin.id,
      status: out.failed === true ? "error" : "ok",
      records,
      message,
      duration_ms: Date.now() - started.getTime(),
    };
    await finishLog(runtime, logId, result);
    return result;
  } catch (e) {
    const result: OsSyncResult = {
      plugin_id: state.plugin.id,
      status: "error",
      records: null,
      message: failureMessage(e, secrets),
      duration_ms: Date.now() - started.getTime(),
      not_done: true,
    };
    await finishLog(runtime, logId, result);
    return result;
  }
}

function skipped(pluginId: string, message: string): OsSyncResult {
  return {
    plugin_id: pluginId,
    status: "skipped",
    records: null,
    message,
    duration_ms: 0,
  };
}

async function loadPrevious(
  runtime: Runtime,
  ids: string[],
): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  if (ids.length === 0) return out;
  const { data, error } = await runtime.db
    .from("os_plugin_snapshots")
    .select("plugin_id, dataset, payload")
    .in("plugin_id", ids);
  if (error) {
    throw storeFault("Could not read the previous results.", error);
  }
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    if (typeof row.plugin_id !== "string" || typeof row.dataset !== "string") {
      continue;
    }
    const prev = out.get(row.plugin_id) ?? {};
    prev[row.dataset] = row.payload;
    out.set(row.plugin_id, prev);
  }
  return out;
}

/**
 * Syncs the requested plugins (all sync plugins when `pluginIds` is
 * undefined). Results come back in catalogue order.
 */
export async function runSync(
  runtime: Runtime,
  pluginIds: string[] | undefined,
  trigger: OsSyncTrigger,
): Promise<OsSyncResult[]> {
  const now = new Date();
  const plugins = syncPlugins().filter(
    (p) => pluginIds === undefined || pluginIds.includes(p.id),
  );
  if (plugins.length === 0) return [];

  const results = new Map<string, OsSyncResult>();
  const errorResult = (pluginId: string, message: string): OsSyncResult => ({
    plugin_id: pluginId,
    status: "error",
    records: null,
    message,
    duration_ms: 0,
    not_done: true,
  });

  type Loaded = {
    plugin: OsPluginDefinition;
    state: PluginState | null;
    error: unknown;
  };
  const loaded = await Promise.all(
    plugins.map(async (plugin): Promise<Loaded> => {
      try {
        const state = await pluginState(runtime, plugin);
        return { plugin, state, error: null };
      } catch (e) {
        return { plugin, state: null, error: e };
      }
    }),
  );

  const runnable: PluginState[] = [];
  const notReady: { id: string; message: string }[] = [];
  for (const { plugin, state, error } of loaded) {
    if (state === null) {
      // Credentials could not be read: no outbound call, but log it.
      const message = failureMessage(error, []);
      await writeLog(runtime, {
        plugin_id: plugin.id,
        trigger,
        status: "error",
        started_at: now,
        records: null,
        message,
      });
      results.set(plugin.id, errorResult(plugin.id, message));
    } else if (!state.enabled) {
      results.set(plugin.id, skipped(plugin.id, "Turned off in Plugins."));
    } else if (!state.readiness.ready) {
      const missing = describeMissing(plugin, state.readiness);
      results.set(plugin.id, skipped(plugin.id, `Not set up yet. ${missing}`));
      notReady.push({ id: plugin.id, message: missing });
    } else {
      runnable.push(state);
    }
  }

  // A plugin that has stored results and is no longer ready has lost a
  // credential or a setting. The hourly run logs that, so it can be alerted.
  // A plugin nobody has connected yet stays out of the log.
  if (trigger === "cron" && notReady.length > 0) {
    const connected = await loadPrevious(
      runtime,
      notReady.map((p) => p.id),
    );
    for (const { id, message } of notReady) {
      if (!connected.has(id)) continue;
      const lost = `This plugin worked before and is no longer set up. ${message}`;
      await writeLog(runtime, {
        plugin_id: id,
        trigger,
        status: "skipped",
        started_at: now,
        records: null,
        message: lost,
      });
      results.set(id, { ...skipped(id, lost), not_done: true });
    }
  }

  // Claim first, read second: the history a sync adds to must include
  // whatever the run before it saved.
  const claimed: { state: PluginState; logId: number }[] = [];
  for (const state of runnable) {
    const { id } = state.plugin;
    try {
      const claim = await beginSync(runtime, id, trigger);
      if (claim.log_id !== null) claimed.push({ state, logId: claim.log_id });
      else
        results.set(
          id,
          skipped(
            id,
            claim.refused === "running"
              ? "A sync of this plugin is already running."
              : "A manual sync of this plugin started less than a minute ago. " +
                  `Try again in ${claim.wait_seconds} s.`,
          ),
        );
    } catch (e) {
      results.set(id, errorResult(id, failureMessage(e, [])));
    }
  }

  if (claimed.length > 0) {
    let previous: Map<string, Record<string, unknown>> | null = null;
    try {
      previous = await loadPrevious(
        runtime,
        claimed.map((c) => c.state.plugin.id),
      );
    } catch (e) {
      // Without the previous payloads an adapter would overwrite its history,
      // so nothing runs.
      const message = failureMessage(e, []);
      for (const { state, logId } of claimed) {
        const result = errorResult(state.plugin.id, message);
        await finishLog(runtime, logId, result);
        results.set(state.plugin.id, result);
      }
    }
    if (previous !== null) {
      const stored = previous;
      const ran = await Promise.all(
        claimed.map(({ state, logId }) =>
          runOne(
            runtime,
            state,
            getAdapter(state.plugin.id) as PluginAdapter,
            stored.get(state.plugin.id) ?? {},
            logId,
            now,
          ),
        ),
      );
      for (const r of ran) results.set(r.plugin_id, r);
    }
  }

  return plugins
    .map((p) => results.get(p.id))
    .filter((r): r is OsSyncResult => r !== undefined);
}

/**
 * One sentence naming the plugins that did not do their work, or null. A
 * checked address that is down is not one: that check did its work, and site
 * status has its own alert.
 */
export function syncFailure(results: readonly OsSyncResult[]): string | null {
  const undone = results.filter((r) => r.not_done === true);
  if (undone.length === 0) return null;
  const reasons = undone.map((r) => {
    const name =
      OS_PLUGINS.find((p) => p.id === r.plugin_id)?.name ?? r.plugin_id;
    return `${name}: ${sentence(r.message ?? "no reason was given")}`;
  });
  return clip(`The hourly sync is not complete. ${reasons.join(" ")}`, 400);
}

/**
 * Runs one adapter's credential test. Not-ready plugins answer ok: false
 * with what is missing, without any outbound call.
 */
export async function runTest(
  runtime: Runtime,
  plugin: OsPluginDefinition,
  test: (state: PluginState, ctx: AdapterContext) => Promise<string>,
): Promise<OsTestResponse> {
  const state = await pluginState(runtime, plugin);
  if (!state.readiness.ready) {
    return {
      plugin_id: plugin.id,
      ok: false,
      message: `Not ready to test. ${describeMissing(plugin, state.readiness)}`,
      duration_ms: 0,
    };
  }
  const started = new Date();
  const secrets = secretList(state);
  try {
    const raw = await withTimeLimit(
      test(state, buildContext(runtime, state, {}, started)),
      TEST_TIMEOUT_MS,
      `The test took longer than ${TEST_TIMEOUT_MS / 1000} s and was stopped.`,
    );
    const message = clip(redact(String(raw || "Connected."), secrets));
    await writeLog(runtime, {
      plugin_id: plugin.id,
      trigger: "test",
      status: "ok",
      started_at: started,
      records: null,
      message,
    });
    return {
      plugin_id: plugin.id,
      ok: true,
      message,
      duration_ms: Date.now() - started.getTime(),
    };
  } catch (e) {
    const message = failureMessage(e, secrets);
    await writeLog(runtime, {
      plugin_id: plugin.id,
      trigger: "test",
      status: "error",
      started_at: started,
      records: null,
      message,
    });
    return {
      plugin_id: plugin.id,
      ok: false,
      message,
      duration_ms: Date.now() - started.getTime(),
    };
  }
}
