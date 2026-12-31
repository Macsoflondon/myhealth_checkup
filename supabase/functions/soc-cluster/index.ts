// SOC clustering job: groups signals into incidents, looks for anomalies and
// patterns, and closes incidents whose cause has stopped. Runs every 5 minutes
// via pg_cron. It answers 500 when a source of signals could not be read: a
// quiet dashboard must mean that nothing happened, not that nobody looked.

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import { isAdminCaller } from "./admin-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

import {
  automaticCloseNote,
  type ClosedIncident,
  type Cluster,
  clusterSignals,
  dropResolvedSignals,
  edgeFailureSeverity,
  EMAIL_HELD_NOTE,
  findAnomalies,
  findOpenIncident,
  incidentAlert,
  INCIDENT_EMAILS_PER_HOUR,
  isOwnWork,
  shouldNotifyIncident,
  hourBucket,
  mergeIntoIncident,
  type OpenIncident,
  type RawSignal,
  refusedCaller,
  SCRAPER_ALERTS_CLEARED_NOTE,
  scraperAlertsCleared,
  type Severity,
  type SignalCount,
  WORKED_QUIET_HOURS,
} from "./cluster.ts";
import { outboundEmailAllowed } from "../_shared/rate-limit.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { closeAlertsForDelistedTests } from "../_shared/scrape/broken-url-alerts.ts";

function normSev(v: unknown): Severity {
  if (typeof v !== "string") return "info";
  const s = v.trim().toLowerCase();
  if (s === "critical" || s === "emergency" || s === "severe")
    return "critical";
  if (s === "high" || s === "error" || s === "failed") return "high";
  if (s === "warning" || s === "warn" || s === "medium" || s === "denied")
    return "medium";
  if (s === "low") return "low";
  return "info";
}

/** The most rows one read of a source returns. */
const READ_LIMIT = 1000;

/**
 * Reads every source of signals since a moment, newest first. unread
 * collects the name of every table that could not be read, capped the name
 * of every table that held more rows than one read returns: the newest are
 * the ones read, and the counts never come from these rows (see
 * detectAnomalies).
 */
async function collectSignals(
  supabase: SupabaseClient,
  since: string,
  unread: Set<string>,
  capped: Set<string>,
): Promise<RawSignal[]> {
  const signals: RawSignal[] = [];
  const note = (
    table: string,
    error: unknown,
    rows: readonly unknown[] | null,
  ): void => {
    if (error) unread.add(table);
    else if ((rows?.length ?? 0) >= READ_LIMIT) capped.add(table);
  };

  const { data: denied, error: deniedError } = await supabase
    .from("protected_call_log")
    .select("id, function_name, status, caller_id, ip_address, created_at")
    .eq("status", "denied")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(READ_LIMIT);
  note("protected_call_log", deniedError, denied);
  for (const r of denied ?? []) {
    const entity = refusedCaller(r);
    signals.push({
      id: r.id,
      source: "protected-call",
      entity,
      severity: "medium",
      title: `Denied protected call · ${r.function_name}`,
      summary: `Caller ${entity} denied on ${r.function_name}`,
      occurredAt: r.created_at,
    });
  }

  const { data: scraperAlerts, error: scraperError } = await supabase
    .from("scraper_alerts")
    .select(
      "id, provider_id, alert_type, severity, message, created_at, acknowledged",
    )
    .eq("acknowledged", false)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(READ_LIMIT);
  note("scraper_alerts", scraperError, scraperAlerts);
  for (const r of scraperAlerts ?? []) {
    signals.push({
      id: r.id,
      source: "scraper-alert",
      entity: `${r.provider_id}:${r.alert_type}`,
      severity: normSev(r.severity),
      title: `Scraper alert · ${r.alert_type}`,
      summary: r.message ?? r.alert_type,
      occurredAt: r.created_at,
    });
  }

  const { data: opsAlerts, error: opsError } = await supabase
    .from("operational_alerts")
    .select(
      "id, title, message, severity, source, entity_type, entity_name, last_seen_at, is_resolved",
    )
    .eq("is_resolved", false)
    .gte("last_seen_at", since)
    .order("last_seen_at", { ascending: false })
    .limit(READ_LIMIT);
  note("operational_alerts", opsError, opsAlerts);
  for (const r of opsAlerts ?? []) {
    signals.push({
      id: r.id,
      source: "operational-alert",
      entity: `${r.source}:${r.entity_type ?? "?"}:${r.entity_name ?? "?"}`,
      severity: normSev(r.severity),
      title: r.title,
      summary: r.message ?? r.title,
      occurredAt: r.last_seen_at,
    });
  }

  const { data: edgeFails, error: edgeError } = await supabase
    .from("edge_function_logs")
    .select(
      "id, function_name, status, error_message, http_status, triggered_by, created_at",
    )
    .or("status.eq.error,http_status.gte.500")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(READ_LIMIT);
  note("edge_function_logs", edgeError, edgeFails);
  for (const r of edgeFails ?? []) {
    signals.push({
      id: r.id,
      source: "edge-function",
      entity: r.function_name ?? "unknown",
      severity: edgeFailureSeverity(r),
      title: `Edge function failure · ${r.function_name}`,
      summary:
        r.error_message ??
        (r.http_status ? `HTTP ${r.http_status}` : "The function threw."),
      occurredAt: r.created_at,
      // A refused call may come from outside, whatever it calls itself.
      jobFailure:
        r.triggered_by === "cron" &&
        r.http_status !== 401 &&
        r.http_status !== 403,
    });
  }

  const { data: cronErr, error: cronError } = await supabase
    .from("cron_run_log")
    .select("id, job_name, status, error_message, started_at")
    .eq("status", "error")
    .gte("started_at", since)
    .order("started_at", { ascending: false })
    .limit(READ_LIMIT);
  note("cron_run_log", cronError, cronErr);
  for (const r of cronErr ?? []) {
    signals.push({
      id: r.id,
      source: "cron",
      entity: r.job_name,
      severity: "high",
      title: `Cron failure · ${r.job_name}`,
      summary: r.error_message ?? "cron job failed",
      occurredAt: r.started_at,
    });
  }

  const { data: cspReports, error: cspError } = await supabase
    .from("csp_reports")
    .select("id, blocked_uri, document_uri, violated_directive, received_at")
    .gte("received_at", since)
    .order("received_at", { ascending: false })
    .limit(READ_LIMIT);
  note("csp_reports", cspError, cspReports);
  for (const r of cspReports ?? []) {
    signals.push({
      id: r.id,
      source: "csp",
      entity: r.violated_directive ?? "csp",
      severity: "low",
      title: `CSP violation · ${r.violated_directive ?? "unknown"}`,
      summary: `${r.blocked_uri ?? ""} on ${r.document_uri ?? ""}`,
      occurredAt: r.received_at,
    });
  }

  return signals;
}

// Attach to the open or acknowledged incident for the same source and entity,
// and create one only when none is open.
async function upsertIncident(
  supabase: SupabaseClient,
  open: Cluster,
  notify: (cluster: Cluster, incidentId: string) => Promise<void>,
): Promise<"created" | "updated" | "skipped"> {
  const { data: candidates, error: lookupError } = await supabase
    .from("soc_incidents")
    .select(
      "id, cluster_key, signal_count, sample_signal_ids, severity, last_seen_at",
    )
    .eq("source", open.source)
    .eq("entity", open.entity)
    .in("status", ["open", "acknowledged"])
    .order("last_seen_at", { ascending: false })
    .limit(50);
  // A failed lookup must not open a duplicate.
  if (lookupError) return "skipped";
  const existing = findOpenIncident((candidates ?? []) as OpenIncident[], open);

  if (existing) {
    const merge = mergeIntoIncident(existing, open);
    if (!merge) return "skipped";
    const { error } = await supabase
      .from("soc_incidents")
      .update(merge.patch)
      .eq("id", existing.id);
    if (error) return "skipped";
    await supabase.from("soc_incident_events").insert({
      incident_id: existing.id,
      actor_id: null,
      event_type: "signal_added",
      detail: {
        added: merge.added,
        new_ids: merge.new_ids,
        severity: merge.patch.severity,
      },
    });
    if (
      shouldNotifyIncident(
        { ...open, severity: merge.patch.severity },
        existing.severity,
      )
    )
      await notify({ ...open, severity: merge.patch.severity }, existing.id);
    return "updated";
  }

  // No open incident. A resolved or suppressed one for the same source and
  // entity holds until a signal arrives that it did not already cover.
  const { data: closedRows, error: closedError } = await supabase
    .from("soc_incidents")
    .select("cluster_key, sample_signal_ids, resolved_at, updated_at")
    .eq("source", open.source)
    .eq("entity", open.entity)
    .in("status", ["resolved", "suppressed"])
    .order("updated_at", { ascending: false })
    .limit(200);
  // A failed lookup must not re-open a resolved incident.
  if (closedError) return "skipped";
  const c = dropResolvedSignals(
    open,
    (
      (closedRows ?? []) as Array<{
        cluster_key: string;
        sample_signal_ids: string[] | null;
        resolved_at: string | null;
        updated_at: string | null;
      }>
    ).map((row): ClosedIncident => ({
      cluster_key: row.cluster_key,
      sample_signal_ids: row.sample_signal_ids,
      closed_at: row.resolved_at ?? row.updated_at,
    })),
  );
  if (!c) return "skipped";

  const { data: ins, error } = await supabase
    .from("soc_incidents")
    .insert({
      cluster_key: c.cluster_key,
      source: c.source,
      entity: c.entity,
      severity: c.severity,
      status: "open",
      title: c.title,
      summary: c.summary,
      first_seen_at: c.first_seen_at,
      last_seen_at: c.last_seen_at,
      signal_count: c.signals.length,
      sample_signal_ids: c.signals.slice(0, 20).map((signal) => signal.id),
    })
    .select("id")
    .single();

  if (error || !ins) return "skipped";
  await supabase.from("soc_incident_events").insert({
    incident_id: ins.id,
    actor_id: null,
    event_type: "created",
    detail: {
      signal_count: c.signals.length,
      source: c.source,
      entity: c.entity,
    },
  });
  if (shouldNotifyIncident(c)) await notify(c, ins.id);
  return "created";
}

// Resolve a scraper-alert incident once every alert behind it is acknowledged.
async function resolveClearedScraperIncidents(
  supabase: SupabaseClient,
): Promise<number> {
  const { data: incidents, error } = await supabase
    .from("soc_incidents")
    .select("id, sample_signal_ids")
    .eq("source", "scraper-alert")
    .in("status", ["open", "acknowledged"])
    .limit(500);
  if (error || !incidents?.length) return 0;
  const ids = [
    ...new Set(
      incidents.flatMap((i) => (i.sample_signal_ids ?? []) as string[]),
    ),
  ];
  const alerts: Array<{ id: string; acknowledged: boolean }> = [];
  for (let at = 0; at < ids.length; at += 200) {
    const { data, error: alertError } = await supabase
      .from("scraper_alerts")
      .select("id, acknowledged")
      .in("id", ids.slice(at, at + 200));
    // Without the alert rows nothing can be shown to be cleared.
    if (alertError) return 0;
    alerts.push(...((data ?? []) as typeof alerts));
  }
  let resolved = 0;
  for (const incident of incidents) {
    if (!scraperAlertsCleared(incident.sample_signal_ids, alerts)) continue;
    const now = new Date().toISOString();
    const { error: updateError } = await supabase
      .from("soc_incidents")
      .update({
        status: "resolved",
        resolved_at: now,
        resolution_note: SCRAPER_ALERTS_CLEARED_NOTE,
      })
      .eq("id", incident.id)
      .in("status", ["open", "acknowledged"]);
    if (updateError) continue;
    await supabase.from("soc_incident_events").insert({
      incident_id: incident.id,
      actor_id: null,
      event_type: "note",
      detail: { note: SCRAPER_ALERTS_CLEARED_NOTE, automatic: true },
    });
    resolved++;
  }
  return resolved;
}

// Close the incidents whose cause has stopped (rules in ./cluster.ts).
async function closeQuietIncidents(
  supabase: SupabaseClient,
  unread: Set<string>,
): Promise<number> {
  const now = Date.now();
  const { data, error } = await supabase
    .from("soc_incidents")
    .select("id, source, entity, severity, last_seen_at, sample_signal_ids")
    .in("status", ["open", "acknowledged"])
    .neq("severity", "critical")
    .lte(
      "last_seen_at",
      new Date(now - WORKED_QUIET_HOURS * 3_600_000).toISOString(),
    )
    .order("last_seen_at", { ascending: true })
    .limit(500);
  if (error) {
    unread.add("soc_incidents");
    return 0;
  }

  // The last good finish of each function or job, read once per name.
  const lastWorked = new Map<string, string | null>();
  const workedAt = async (
    source: string,
    entity: string,
  ): Promise<string | null> => {
    const key = `${source}::${entity}`;
    const known = lastWorked.get(key);
    if (known !== undefined) return known;
    const { data: rows, error: readError } =
      source === "cron"
        ? await supabase
            .from("cron_run_log")
            .select("at:started_at")
            .eq("job_name", entity)
            .eq("status", "success")
            .order("started_at", { ascending: false })
            .limit(1)
        : await supabase
            .from("edge_function_logs")
            .select("at:created_at")
            .eq("function_name", entity)
            .eq("status", "success")
            // A visitor's refused call is logged as a success of the function.
            .lt("http_status", 400)
            .order("created_at", { ascending: false })
            .limit(1);
    if (readError) unread.add("edge_function_logs");
    const at = (rows?.[0] as { at?: string } | undefined)?.at ?? null;
    lastWorked.set(key, at);
    return at;
  };

  /** Whether a call behind the incident was refused. Unknown counts as yes. */
  const hadRefusedCalls = async (ids: string[]): Promise<boolean> => {
    if (ids.length === 0) return true;
    const { data: rows, error: readError } = await supabase
      .from("edge_function_logs")
      .select("id")
      .in("id", ids)
      .in("http_status", [401, 403])
      .limit(1);
    if (readError) unread.add("edge_function_logs");
    return Boolean(readError) || (rows ?? []).length > 0;
  };

  let closed = 0;
  for (const incident of data ?? []) {
    const note = automaticCloseNote(
      incident,
      now,
      isOwnWork(incident.source)
        ? await workedAt(incident.source, incident.entity ?? "")
        : null,
      incident.severity === "high" && incident.source === "edge-function"
        ? await hadRefusedCalls(
            (incident.sample_signal_ids as string[] | null) ?? [],
          )
        : false,
    );
    if (!note) continue;
    const { data: updated, error: updateError } = await supabase
      .from("soc_incidents")
      .update({
        status: "resolved",
        resolved_at: new Date(now).toISOString(),
        resolution_note: note,
      })
      .eq("id", incident.id)
      .in("status", ["open", "acknowledged"])
      .eq("last_seen_at", incident.last_seen_at)
      .select("id");
    if (updateError || !updated?.length) continue;
    await supabase.from("soc_incident_events").insert({
      incident_id: incident.id,
      actor_id: null,
      event_type: "note",
      detail: { note, automatic: true },
    });
    closed++;
  }
  return closed;
}

// ============ COR-2 anomaly baselines ============
// The last hour against the seven days before it, for each source and
// entity. Both figures are counted in the database (soc_signal_counts): the
// rows read above stop at READ_LIMIT, so they give the samples and never the
// counts. The rule itself is findAnomalies in ./cluster.ts.
async function detectAnomalies(
  supabase: SupabaseClient,
  signals: readonly RawSignal[],
  unread: Set<string>,
): Promise<Cluster[]> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const hourAgo = now - 60 * 60 * 1000;
  const hourAgoIso = new Date(hourAgo).toISOString();
  const weekAgoIso = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

  const counts = async (since: string): Promise<SignalCount[] | null> => {
    const { data, error } = await supabase.rpc("soc_signal_counts", {
      p_since: since,
    });
    if (error || !Array.isArray(data)) {
      unread.add("soc_signal_counts");
      return null;
    }
    return data as SignalCount[];
  };
  const hour = await counts(hourAgoIso);
  const week = hour ? await counts(weekAgoIso) : null;
  if (!hour || !week) return [];

  return findAnomalies({
    hour,
    week,
    recent: signals.filter((s) => Date.parse(s.occurredAt) >= hourAgo),
    nowIso,
    hourAgoIso,
  });
}

// ============ COR-4 pattern rules ============
// Hand-written detectors that fuse multiple sources.
async function detectPatterns(
  supabase: SupabaseClient,
  unread: Set<string>,
): Promise<Cluster[]> {
  const patterns: Cluster[] = [];
  const now = new Date();
  const nowIso = now.toISOString();
  const fifteenMinAgo = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();

  // Pattern 1: role granted + protected-call denial spike from same actor within 1h
  const { data: recentGrants, error: grantsError } = await supabase
    .from("role_audit_log")
    .select("id, actor_id, target_user_id, role, created_at")
    .eq("action", "granted")
    .gte("created_at", oneHourAgo)
    .order("created_at", { ascending: false })
    .limit(50);
  if (grantsError) unread.add("role_audit_log");
  for (const g of recentGrants ?? []) {
    if (!g.target_user_id) continue;
    const { count } = await supabase
      .from("protected_call_log")
      .select("id", { count: "exact", head: true })
      .eq("caller_id", g.target_user_id)
      .eq("status", "denied")
      .gte("created_at", g.created_at);
    if ((count ?? 0) >= 3) {
      patterns.push({
        cluster_key: `pattern::role-grant-abuse::${g.target_user_id}::${hourBucket(nowIso)}`,
        source: "operational-alert",
        entity: `user:${g.target_user_id}`,
        severity: "high",
        title: `Pattern · role grant followed by ${count} denied calls`,
        summary: `User ${g.target_user_id} was granted role ${g.role} at ${g.created_at} and then triggered ${count} denied protected calls`,
        kind: "pattern:role-grant-abuse",
        first_seen_at: g.created_at,
        last_seen_at: nowIso,
        signals: [{ id: g.id, at: g.created_at }],
      });
    }
  }

  // Pattern 2: same caller_id denied ≥5 times across ≥2 distinct functions in 15 min
  const { data: denials, error: denialsError } = await supabase
    .from("protected_call_log")
    .select("id, caller_id, ip_address, function_name, created_at")
    .eq("status", "denied")
    .gte("created_at", fifteenMinAgo)
    .order("created_at", { ascending: false })
    .limit(READ_LIMIT);
  if (denialsError) unread.add("protected_call_log");
  const grouped = new Map<
    string,
    { fns: Set<string>; ids: string[]; last: string }
  >();
  for (const d of denials ?? []) {
    const key = refusedCaller(d);
    const rec = grouped.get(key) ?? {
      fns: new Set<string>(),
      ids: [] as string[],
      last: d.created_at,
    };
    rec.fns.add(d.function_name ?? "unknown");
    rec.ids.push(d.id);
    if (d.created_at > rec.last) rec.last = d.created_at;
    grouped.set(key, rec);
  }
  for (const [caller, rec] of grouped) {
    if (rec.ids.length >= 5 && rec.fns.size >= 2) {
      patterns.push({
        cluster_key: `pattern::caller-fanout::${caller}::${hourBucket(nowIso)}`,
        source: "protected-call",
        entity: caller,
        severity: "high",
        title: `Pattern · ${rec.ids.length} denied calls across ${rec.fns.size} functions from ${caller}`,
        summary: `Functions probed: ${Array.from(rec.fns).slice(0, 5).join(", ")}`,
        kind: "pattern:caller-fanout",
        first_seen_at: fifteenMinAgo,
        last_seen_at: rec.last,
        signals: rec.ids.slice(0, 20).map((id) => ({ id, at: rec.last })),
      });
    }
  }

  // Pattern 3: CSP burst — ≥10 distinct blocked URIs in 15 min for same directive
  const { data: csp, error: cspError } = await supabase
    .from("csp_reports")
    .select("id, blocked_uri, violated_directive, received_at")
    .gte("received_at", fifteenMinAgo)
    .order("received_at", { ascending: false })
    .limit(READ_LIMIT);
  if (cspError) unread.add("csp_reports");
  const cspGrouped = new Map<
    string,
    { uris: Set<string>; ids: string[]; last: string }
  >();
  for (const r of csp ?? []) {
    const key = r.violated_directive ?? "unknown";
    const rec = cspGrouped.get(key) ?? {
      uris: new Set<string>(),
      ids: [] as string[],
      last: r.received_at,
    };
    if (r.blocked_uri) rec.uris.add(r.blocked_uri);
    rec.ids.push(r.id);
    if (r.received_at > rec.last) rec.last = r.received_at;
    cspGrouped.set(key, rec);
  }
  for (const [directive, rec] of cspGrouped) {
    if (rec.uris.size >= 10) {
      patterns.push({
        cluster_key: `pattern::csp-burst::${directive}::${hourBucket(nowIso)}`,
        source: "csp",
        entity: directive,
        severity: "medium",
        title: `Pattern · CSP burst · ${rec.uris.size} distinct URIs on ${directive}`,
        summary: `${rec.ids.length} reports covering ${rec.uris.size} unique blocked URIs in the last 15 min`,
        kind: "pattern:csp-burst",
        first_seen_at: fifteenMinAgo,
        last_seen_at: rec.last,
        signals: rec.ids.slice(0, 20).map((id) => ({ id, at: rec.last })),
      });
    }
  }

  return patterns;
}

Deno.serve(
  withInvocationLog("soc-cluster", async (req) => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: corsHeaders });

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) {
      return new Response(JSON.stringify({ error: "server not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // AuthN: accept cron secret header, service-role bearer, or admin JWT.
    const cronSecret = Deno.env.get("SCRAPER_CRON_SECRET") ?? "";
    const cronHeader = req.headers.get("x-cron-secret") ?? "";
    const authHeader = req.headers.get("Authorization") ?? "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

    let allowed = Boolean(cronSecret) && cronHeader === cronSecret;
    if (!allowed && bearer && bearer === serviceKey) allowed = true;
    if (!allowed && bearer) {
      const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
      if (anonKey) allowed = await isAdminCaller(url, anonKey, authHeader);
    }
    if (!allowed) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(url, serviceKey, {
      auth: { persistSession: false },
    });
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // Calls security-alert-notify with the service role, within one hourly
    // budget for all incidents. A failed email never fails the clustering run.
    let emailsHeldBack = 0;
    const notify = async (
      cluster: Cluster,
      incidentId: string,
    ): Promise<void> => {
      if (
        !(await outboundEmailAllowed(
          supabase,
          "soc-cluster",
          INCIDENT_EMAILS_PER_HOUR,
        ))
      ) {
        emailsHeldBack++;
        await supabase.from("soc_incident_events").insert({
          incident_id: incidentId,
          actor_id: null,
          event_type: "note",
          detail: { note: EMAIL_HELD_NOTE, automatic: true },
        });
        return;
      }
      try {
        const res = await fetch(`${url}/functions/v1/security-alert-notify`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceKey}`,
          },
          body: JSON.stringify(incidentAlert(cluster)),
          signal: AbortSignal.timeout(15_000),
        });
        await res.body?.cancel();
        if (!res.ok)
          console.error("[soc-cluster] incident email failed:", res.status);
      } catch {
        console.error("[soc-cluster] incident email could not be sent");
      }
    };

    // Delisted tests close their broken_url alerts before incidents are checked.
    const alertsClosed = await closeAlertsForDelistedTests(supabase);
    const unread = new Set<string>();
    const capped = new Set<string>();
    const cleared = await resolveClearedScraperIncidents(supabase);
    const signals = await collectSignals(supabase, since, unread, capped);
    const baseClusters = clusterSignals(signals);
    const anomalies = await detectAnomalies(supabase, signals, unread);
    const patterns = await detectPatterns(supabase, unread);

    let created = 0,
      updated = 0;
    for (const c of [...baseClusters, ...anomalies, ...patterns]) {
      const result = await upsertIncident(supabase, c, notify);
      if (result === "created") created++;
      else if (result === "updated") updated++;
    }
    // After the new signals have joined their incidents, so a cause that is still
    // there is seen first.
    const quiet =
      unread.size === 0 ? await closeQuietIncidents(supabase, unread) : 0;

    return new Response(
      JSON.stringify({
        ok: unread.size === 0,
        ...(unread.size > 0
          ? {
              error: `Signals could not be read from ${[...unread].sort().join(", ")}.`,
            }
          : {}),
        signals_scanned: signals.length,
        // Sources that held more rows than one read returns. Their newest
        // rows were read, and their counts come from the database.
        ...(capped.size > 0 ? { capped_sources: [...capped].sort() } : {}),
        base_clusters: baseClusters.length,
        anomalies: anomalies.length,
        patterns: patterns.length,
        ...(emailsHeldBack > 0 ? { emails_held_back: emailsHeldBack } : {}),
        incidents_created: created,
        incidents_updated: updated,
        incidents_auto_resolved: cleared + quiet,
        broken_url_alerts_closed: alertsClosed,
        window_since: since,
      }),
      {
        status: unread.size === 0 ? 200 : 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }),
);
