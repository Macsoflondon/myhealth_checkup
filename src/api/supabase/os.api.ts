import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { toReadError, toWriteError } from "@/lib/admin/read-error";
import { edgeInvoke } from "@/lib/edgeInvoke";
import type { OsRange } from "@/lib/os/range";
import type {
  ClicksSummary,
  OsFact,
  OsInsightInput,
  OsStatusResponse,
  OsStoredBrief,
  OsSyncResponse,
  OsTestResponse,
  PluginSettingsRow,
  PluginSnapshotRow,
  PluginSyncLogRow,
  RevenueSummary,
  SecretStatusRow,
} from "@/lib/os/types";

const FUNCTION = "os-plugins";
/** The status reads settings and Vault only, so a longer wait is a fault. */
const STATUS_TIMEOUT_MS = 20_000;

export async function fetchClicksSummary(
  from: Date,
  to: Date,
): Promise<ClicksSummary> {
  const { data, error } = await supabase.rpc("os_clicks_summary", {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) throw toReadError(error);
  return data as unknown as ClicksSummary;
}

export async function fetchRevenueSummary(
  from: Date,
  to: Date,
): Promise<RevenueSummary> {
  const { data, error } = await supabase.rpc("os_revenue_summary", {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) throw toReadError(error);
  return data as unknown as RevenueSummary;
}

/** Every plugin snapshot in one request (a few dozen rows at most). */
export async function fetchPluginSnapshots(): Promise<PluginSnapshotRow[]> {
  const { data, error } = await supabase
    .from("os_plugin_snapshots")
    .select(
      "plugin_id, dataset, payload, period_start, period_end, fetched_at",
    );
  if (error) throw toReadError(error);
  return (data ?? []) as PluginSnapshotRow[];
}

export async function fetchPluginSettings(): Promise<PluginSettingsRow[]> {
  const { data, error } = await supabase
    .from("os_plugin_settings")
    .select("plugin_id, enabled, config, updated_at, updated_by");
  if (error) throw toReadError(error);
  return (data ?? []) as PluginSettingsRow[];
}

export async function savePluginSettings(row: {
  plugin_id: string;
  enabled: boolean;
  config: Record<string, unknown>;
}): Promise<void> {
  const { error } = await supabase
    .from("os_plugin_settings")
    .upsert(
      { ...row, config: row.config as NonNullable<Json> },
      { onConflict: "plugin_id" },
    );
  if (error) throw toWriteError(error);
}

export async function fetchSyncLog(limit = 50): Promise<PluginSyncLogRow[]> {
  const { data, error } = await supabase
    .from("os_plugin_sync_log")
    .select(
      "id, plugin_id, trigger, status, started_at, finished_at, records, message",
    )
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw toReadError(error);
  return (data ?? []) as PluginSyncLogRow[];
}

export async function fetchPluginLastRuns(): Promise<PluginSyncLogRow[]> {
  const { data, error } = await supabase.rpc("os_plugin_last_runs");
  if (error) throw toReadError(error);
  return (data ?? []) as PluginSyncLogRow[];
}

export async function fetchSecretStatus(): Promise<SecretStatusRow[]> {
  const { data, error } = await supabase.rpc("os_plugin_secret_status");
  if (error) throw toReadError(error);
  return data ?? [];
}

/** Stores a credential in Vault. An empty value removes it. Never read back. */
export async function setPluginSecret(
  scope: string,
  key: string,
  value: string,
): Promise<void> {
  const { error } = await supabase.rpc("os_set_plugin_secret", {
    p_plugin: scope,
    p_key: key,
    p_value: value,
  });
  // The database's own sentence says why a write was refused.
  if (error) throw toWriteError(error);
}

function invoke<T>(body: Record<string, unknown>): Promise<T> {
  return edgeInvoke<T>(FUNCTION, body);
}

export function fetchPluginStatus(): Promise<OsStatusResponse> {
  return edgeInvoke<OsStatusResponse>(
    FUNCTION,
    { action: "status" },
    { timeoutMs: STATUS_TIMEOUT_MS },
  );
}

export function syncPlugins(plugins?: string[]): Promise<OsSyncResponse> {
  return invoke<OsSyncResponse>({ action: "sync", plugins, trigger: "manual" });
}

export function testPlugin(plugin: string): Promise<OsTestResponse> {
  return invoke<OsTestResponse>({ action: "test", plugin });
}

/** Asks Claude for a briefing and stores it. Uses AI credits. */
export function writeBriefing(
  range: OsRange,
  facts: OsFact[],
  insights: OsInsightInput[],
): Promise<OsStoredBrief> {
  return invoke<OsStoredBrief>({ action: "brief", range, facts, insights });
}
