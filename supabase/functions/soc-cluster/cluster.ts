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
