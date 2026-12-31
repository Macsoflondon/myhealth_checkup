// Pure incident rules for soc-cluster. No Deno, npm or network imports, so the
// tests exercise the same code the function runs.
//
// 2026-12-14: an incident is keyed by its source and entity, not by the hour.
// A new signal joins the open or acknowledged incident for the same source
// and entity. An incident is created only when none is open. The hour used to
// be part of the match, so one ongoing problem opened a new incident every
// hour.

export type Severity = "critical" | "high" | "medium" | "low" | "info";
const SEV_RANK: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};
export const higherSeverity = (a: Severity, b: Severity): Severity =>
  SEV_RANK[a] >= SEV_RANK[b] ? a : b;

export const MAX_SAMPLE_IDS = 20;
export const SCRAPER_ALERTS_CLEARED_NOTE =
  "Underlying scraper alerts acknowledged";

export interface RawSignal {
  id: string;
  source: string;
  entity: string;
  severity: Severity;
  title: string;
  summary: string;
  occurredAt: string;
  /**
   * A scheduled call that failed. The health check emails the job as failed, so
   * the incident is opened without a second email.
   */
  jobFailure?: boolean;
}

export interface Cluster {
  /** Stored on a newly created incident. Never used to find one. */
  cluster_key: string;
  /** "base", "anomaly" or "pattern:<rule>". Kinds never share an incident. */
  kind: string;
  source: string;
  entity: string;
  severity: Severity;
  title: string;
  summary: string;
  first_seen_at: string;
  last_seen_at: string;
  signals: Array<{ id: string; at: string }>;
  /** Every signal is a failed scheduled call. */
  jobFailure?: boolean;
}

/**
 * How bad one failed function call is. A handler that threw is logged with
 * no HTTP status at all, and that is the worst failure there is: until
 * 31/12/2026 it was rated "info", opened at the lowest severity and sent no
 * email.
 */
export function edgeFailureSeverity(row: {
  status?: string | null;
  http_status?: number | null;
}): Severity {
  const http = row.http_status;
  if (typeof http === "number")
    return http >= 500 ? "high" : http >= 400 ? "medium" : "info";
  return row.status === "error" ? "high" : "info";
}

/**
 * Who a refused call came from, as an incident names it: the account, else
 * the network by the first twelve characters of its keyed hash.
 * public.soc_signal_counts() names it the same way: keep the two in step.
 */
export function refusedCaller(row: {
  caller_id?: string | null;
  ip_address?: string | null;
}): string {
  if (row.caller_id) return row.caller_id;
  const network = row.ip_address;
  if (!network) return "unknown";
  return /^[0-9a-f]{64}$/.test(network)
    ? `network:${network.slice(0, 12)}`
    : network;
}

export function hourBucket(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}T${d.getUTCHours()}`;
}

/** The kind of incident a stored cluster_key belongs to, old keys included. */
export function incidentKind(clusterKey: string): string {
  if (clusterKey.startsWith("anomaly::")) return "anomaly";
  if (clusterKey.startsWith("pattern::"))
    return `pattern:${clusterKey.split("::")[1] ?? ""}`;
  return "base";
}

/** One cluster per source and entity, whatever hour its signals arrived. */
export function clusterSignals(signals: RawSignal[]): Cluster[] {
  const clusters = new Map<string, Cluster>();
  for (const s of signals) {
    const key = `${s.source}::${s.entity}`;
    const existing = clusters.get(key);
    if (existing) {
      existing.signals.push({ id: s.id, at: s.occurredAt });
      existing.severity = higherSeverity(existing.severity, s.severity);
      if (s.occurredAt < existing.first_seen_at)
        existing.first_seen_at = s.occurredAt;
      if (s.occurredAt > existing.last_seen_at)
        existing.last_seen_at = s.occurredAt;
      existing.jobFailure &&= s.jobFailure === true;
    } else {
      clusters.set(key, {
        cluster_key: `${key}::${hourBucket(s.occurredAt)}`,
        kind: "base",
        source: s.source,
        entity: s.entity,
        severity: s.severity,
        title: s.title,
        summary: s.summary,
        first_seen_at: s.occurredAt,
        last_seen_at: s.occurredAt,
        signals: [{ id: s.id, at: s.occurredAt }],
        jobFailure: s.jobFailure === true,
      });
    }
  }
  return Array.from(clusters.values());
}

// A surge is the last hour against the seven days before it. Both figures
// are counted in the database (public.soc_signal_counts), never from the
// rows this job happened to read: a read stops at 1,000 rows, and past that
// the week looked quieter than it was, so an ordinary hour read as a surge.

/** One row of public.soc_signal_counts. */
export interface SignalCount {
  source: string;
  entity: string;
  signals: number;
}

/** Fewer signals than this in an hour is never a surge. */
export const ANOMALY_MIN_SIGNALS = 5;
/** The hour must hold this many times the week's hourly average. */
export const ANOMALY_RATIO = 4;
const WEEK_HOURS = 7 * 24;

/**
 * Sources anyone can write to, whose signals are rated low. How many arrive
 * is the sender's choice, so no number of them makes a surge that emails or
 * that only a person can close.
 */
const LOW_SIGNAL_SOURCES: ReadonlySet<string> = new Set(["csp"]);

const surgeSeverity = (source: string, count: number): Severity =>
  LOW_SIGNAL_SOURCES.has(source) ? "medium" : count >= 20 ? "critical" : "high";

/**
 * The surges in the last hour. `recent` holds the signals of that hour that
 * were read as rows: they give the samples, the last time and whether every
 * one was a failed scheduled job. When a source's rows were cut off the
 * count still stands.
 */
export function findAnomalies(input: {
  hour: readonly SignalCount[];
  week: readonly SignalCount[];
  recent: readonly RawSignal[];
  nowIso: string;
  hourAgoIso: string;
}): Cluster[] {
  const keyOf = (source: string, entity: string) => `${source}::${entity}`;
  const weekCounts = new Map(
    input.week.map((row) => [keyOf(row.source, row.entity), row.signals]),
  );
  const anomalies: Cluster[] = [];
  for (const row of input.hour) {
    const count = Number(row.signals);
    if (!Number.isFinite(count) || count < ANOMALY_MIN_SIGNALS) continue;
    const key = keyOf(row.source, row.entity);
    const expected = Math.max((weekCounts.get(key) ?? 0) / WEEK_HOURS, 0.5);
    const ratio = count / expected;
    if (ratio < ANOMALY_RATIO) continue;

    const behind = input.recent.filter(
      (signal) => signal.source === row.source && signal.entity === row.entity,
    );
    const last = behind.reduce(
      (latest, signal) =>
        Date.parse(signal.occurredAt) > Date.parse(latest)
          ? signal.occurredAt
          : latest,
      behind[0]?.occurredAt ?? input.nowIso,
    );
    anomalies.push({
      cluster_key: `anomaly::${key}::${hourBucket(input.nowIso)}`,
      source: row.source,
      entity: row.entity,
      severity: surgeSeverity(row.source, count),
      title: `Anomaly · ${count} ${row.source} signals for ${row.entity}`,
      summary: `${count} signals in last hour vs baseline of ${expected.toFixed(2)}/h (ratio ${ratio.toFixed(1)}x)`,
      kind: "anomaly",
      first_seen_at: input.hourAgoIso,
      last_seen_at: last,
      signals: behind
        .map((signal) => ({ id: signal.id, at: signal.occurredAt }))
        .slice(0, MAX_SAMPLE_IDS),
      jobFailure:
        behind.length > 0 &&
        behind.every((signal) => signal.jobFailure === true),
    });
  }
  return anomalies;
}

export interface OpenIncident {
  id: string;
  cluster_key: string;
  signal_count: number | null;
  sample_signal_ids: string[] | null;
  severity: string;
  last_seen_at: string;
}

/** The open incident a cluster belongs to: same kind, most recently seen. */
export function findOpenIncident(
  candidates: OpenIncident[],
  cluster: Cluster,
): OpenIncident | null {
  return (
    candidates
      .filter((incident) => incidentKind(incident.cluster_key) === cluster.kind)
      .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))[0] ?? null
  );
}

export interface IncidentMerge {
  added: number;
  new_ids: string[];
  patch: {
    signal_count: number;
    sample_signal_ids: string[];
    severity: Severity;
    last_seen_at: string;
  };
}

/**
 * What attaching a cluster to an open incident changes, or null when it
 * brings nothing new. A signal counts once: it is new when its id is not
 * among the samples and, once the 20 samples are full, when it arrived after
 * the incident was last seen.
 */
export function mergeIntoIncident(
  incident: OpenIncident,
  cluster: Cluster,
): IncidentMerge | null {
  const samples = [...(incident.sample_signal_ids ?? [])];
  const known = new Set(samples);
  const full = samples.length >= MAX_SAMPLE_IDS;
  const lastSeen = Date.parse(incident.last_seen_at);
  const fresh = cluster.signals.filter(
    (signal) =>
      !known.has(signal.id) && (!full || Date.parse(signal.at) > lastSeen),
  );
  if (fresh.length === 0) return null;
  for (const signal of fresh) {
    if (samples.length >= MAX_SAMPLE_IDS) break;
    samples.push(signal.id);
  }
  return {
    added: fresh.length,
    new_ids: fresh.slice(0, 10).map((signal) => signal.id),
    patch: {
      signal_count: (incident.signal_count ?? 0) + fresh.length,
      sample_signal_ids: samples,
      severity: higherSeverity(incident.severity as Severity, cluster.severity),
      last_seen_at:
        Date.parse(cluster.last_seen_at) > lastSeen
          ? cluster.last_seen_at
          : incident.last_seen_at,
    },
  };
}

/**
 * True when every scraper alert behind an incident has been acknowledged.
 * An alert that no longer exists counts as cleared. An incident with no
 * sample ids is never auto-resolved.
 */
export function scraperAlertsCleared(
  sampleIds: readonly string[] | null,
  alerts: ReadonlyArray<{ id: string; acknowledged: boolean }>,
): boolean {
  if (!sampleIds || sampleIds.length === 0) return false;
  const state = new Map(alerts.map((alert) => [alert.id, alert.acknowledged]));
  return sampleIds.every((id) => state.get(id) !== false);
}

// 2026-12-16: a resolution holds until a new signal arrives. The job re-reads
// 24 hours of signals on every run, so without this a resolved incident was
// re-opened by the same signals five minutes later.

export interface ClosedIncident {
  cluster_key: string;
  sample_signal_ids: string[] | null;
  /** When it was resolved or suppressed. */
  closed_at: string | null;
}

/**
 * What is left of a cluster once the signals a resolved or suppressed
 * incident already covered are dropped, or null when nothing new is left.
 * Only used when no open or acknowledged incident exists for the cluster's
 * source and entity. A signal is covered when its id is among a closed
 * incident's samples, or when it is no newer than the latest close.
 */
export function dropResolvedSignals(
  cluster: Cluster,
  closed: readonly ClosedIncident[],
): Cluster | null {
  const sameKind = closed.filter(
    (incident) => incidentKind(incident.cluster_key) === cluster.kind,
  );
  if (sameKind.length === 0) return cluster;
  const covered = new Set(
    sameKind.flatMap((incident) => incident.sample_signal_ids ?? []),
  );
  const closedAt = Math.max(
    ...sameKind
      .map((incident) =>
        incident.closed_at ? Date.parse(incident.closed_at) : Number.NaN,
      )
      .filter((time) => Number.isFinite(time)),
    Number.NEGATIVE_INFINITY,
  );
  const fresh = cluster.signals.filter((signal) => {
    if (covered.has(signal.id)) return false;
    const at = Date.parse(signal.at);
    return Number.isFinite(at) && at > closedAt;
  });
  if (fresh.length === 0) return null;
  if (fresh.length === cluster.signals.length) return cluster;
  const times = fresh.map((signal) => signal.at).sort();
  return {
    ...cluster,
    signals: fresh,
    first_seen_at: times[0] ?? cluster.first_seen_at,
    last_seen_at: times[times.length - 1] ?? cluster.last_seen_at,
  };
}

// An incident closes by itself once its cause has stopped. Until 29/12/2026
// nothing closed one, so eight incidents about calls refused before 28/12/2026
// stayed open. Critical ones, and high ones that are not about a fault in our
// own functions and jobs, always wait for a person. A burst of refused calls is
// one of those: it can be someone trying the door.

const HOUR_MS = 3_600_000;
/** Our own function or job: quiet this long, and it has worked since. */
export const WORKED_QUIET_HOURS = 24;
/** Refused protected calls and CSP reports, medium or lower. */
export const QUIET_HOURS = 72;
/** Our own function or job that nothing has called since. Twice a weekly job's gap. */
export const UNCALLED_QUIET_HOURS = 14 * 24;

/**
 * Sources where each occurrence is a new signal, so silence means it stopped.
 * A scraper or operational alert is one row that stays open while the problem
 * lasts, with nothing new to see: its incident closes when that row does, or by
 * hand.
 */
const QUIET_MEANS_STOPPED: ReadonlySet<string> = new Set([
  "protected-call",
  "csp",
]);

export interface QuietIncident {
  source: string;
  severity: string;
  last_seen_at: string;
}

/** Whether an incident is about one of our own functions or scheduled jobs. */
export const isOwnWork = (source: string): boolean =>
  source === "edge-function" || source === "cron";

/**
 * The note an incident is closed with, or null when it stays open. workedAt is
 * the last time the function or job finished without an error, refusedCalls
 * whether a call behind the incident was refused (401 or 403).
 */
export function automaticCloseNote(
  incident: QuietIncident,
  now: number,
  workedAt: string | null,
  refusedCalls = false,
): string | null {
  const lastSeen = Date.parse(incident.last_seen_at);
  const quietHours = (now - lastSeen) / HOUR_MS;
  if (!Number.isFinite(quietHours) || incident.severity === "critical")
    return null;
  if (isOwnWork(incident.source)) {
    if (incident.severity === "high" && refusedCalls) return null;
    const worked = workedAt === null ? Number.NaN : Date.parse(workedAt);
    if (worked > lastSeen)
      return quietHours >= WORKED_QUIET_HOURS
        ? `Closed automatically: nothing new for ${WORKED_QUIET_HOURS} hours, and it has worked since.`
        : null;
    return incident.severity !== "high" && quietHours >= UNCALLED_QUIET_HOURS
      ? "Closed automatically: nothing new for 14 days, and nothing has called it since."
      : null;
  }
  return QUIET_MEANS_STOPPED.has(incident.source) &&
    incident.severity !== "high" &&
    quietHours >= QUIET_HOURS
    ? `Closed automatically: no new signal for ${QUIET_HOURS} hours.`
    : null;
}

// One email per critical or high incident: when it opens, or when an open one
// becomes critical or high. Never for a signal that only joins one, and never
// for a failed scheduled job, which the health check emails.

/**
 * Incident emails in an hour, from each of two budgets. Past it an incident
 * still opens, and its history says that no email went.
 */
export const INCIDENT_EMAILS_PER_HOUR = 10;

/**
 * The budget an incident's email comes from. Anyone can make refused calls,
 * and each network that does opens its own incident, so those have a budget
 * of their own: a caller with ten networks must not be able to stop the
 * emails about our own failures.
 */
export const emailBudget = (source: string): string =>
  source === "protected-call" ? "soc-cluster-refused" : "soc-cluster";
export const EMAIL_HELD_NOTE = `No email was sent: ${INCIDENT_EMAILS_PER_HOUR} incident emails already went this hour, or the count could not be read.`;

export const SOC_WATCH_URL = "https://myhealthcheckup.co.uk/control/soc-watch";
export const INCIDENT_ALERT_TYPE = "soc_incident_opened";

const isUrgent = (severity: string): boolean =>
  severity === "critical" || severity === "high";

export function shouldNotifyIncident(
  cluster: Pick<Cluster, "severity" | "source" | "jobFailure">,
  /** Severity of the open incident the cluster joined, null for a new one. */
  before: string | null = null,
): boolean {
  if (!isUrgent(cluster.severity)) return false;
  if (cluster.jobFailure || cluster.source === "cron") return false;
  return before === null || !isUrgent(before);
}

export interface IncidentAlert {
  alert_type: typeof INCIDENT_ALERT_TYPE;
  subject: string;
  lines: string[];
}

/** The security-alert-notify payload for an incident. */
export function incidentAlert(cluster: Cluster): IncidentAlert {
  return {
    alert_type: INCIDENT_ALERT_TYPE,
    subject: `[MHC] ${cluster.title}`.slice(0, 200),
    lines: [
      `Severity: ${cluster.severity}`,
      `What happened: ${cluster.summary}`,
      `Source: ${cluster.source}`,
      `Entity: ${cluster.entity}`,
      `Signal count: ${cluster.signals.length}`,
      `SOC watch: ${SOC_WATCH_URL}`,
    ],
  };
}
