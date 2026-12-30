/**
 * Reads one run of the link check (scrape-and-verify) from scrape_run_log. The
 * check answers at once and works on for about three minutes, so its result is
 * this row and nothing else.
 */
import { providerName } from "@/lib/os/format";

export interface LinkCheckRow {
  id: string;
  started_at: string;
  completed_at: string | null;
  status: string;
  details: unknown;
}

interface LinkCheckProvider {
  providerId: string;
  total: number;
  ok: number;
  broken: number;
  unchecked: number;
}

export interface LinkCheckResult {
  state: "running" | "stopped" | "completed" | "partial" | "failed";
  tone: "ok" | "warn" | "error" | "idle";
  label: string;
  /** What was found, in a sentence. */
  summary: string;
  total: number;
  ok: number;
  broken: number;
  unchecked: number;
  providers: LinkCheckProvider[];
}

/** No run lasts longer. A row still "running" after this was cut off. */
const RUN_LIMIT_MS = 7 * 60_000;

/** A run of the link check or the promotion job that can still finish. */
export const isWorking = (
  row: Pick<LinkCheckRow, "status" | "started_at">,
  now: number = Date.now(),
): boolean =>
  row.status === "running" && now - Date.parse(row.started_at) < RUN_LIMIT_MS;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const links = (n: number): string => `${n} ${n === 1 ? "link" : "links"}`;

export function describeLinkCheck(
  row: LinkCheckRow,
  now: number = Date.now(),
): LinkCheckResult {
  const details = isObject(row.details) ? row.details : {};
  const byProvider = isObject(details["summary"]) ? details["summary"] : {};
  const providers = Object.entries(byProvider)
    .filter((entry): entry is [string, Json] => isObject(entry[1]))
    .map(([providerId, result]) => {
      const total = count(result["total"]);
      const ok = count(result["ok"]);
      const broken = count(result["broken"]);
      return {
        providerId,
        total,
        ok,
        broken,
        unchecked: Math.max(0, total - ok - broken),
      };
    })
    .sort((a, b) => a.providerId.localeCompare(b.providerId));
  const total = count(details["total"]);
  const ok = count(details["ok"]);
  const broken = count(details["broken"]);
  const figures = {
    total,
    ok,
    broken,
    unchecked: Math.max(0, total - ok - broken),
    providers,
  };

  if (row.status === "running")
    return isWorking(row, now)
      ? {
          ...figures,
          state: "running",
          tone: "idle",
          label: "Running",
          summary:
            "The check is running. It takes about three minutes, and its result appears here by itself.",
        }
      : {
          ...figures,
          state: "stopped",
          tone: "error",
          label: "Cut off",
          summary: "The check stopped before it could save a result.",
        };

  const known = total > 0;
  const found = known
    ? `${ok} of ${links(total)} work, ${broken} ${broken === 1 ? "is" : "are"} broken and ${figures.unchecked} could not be checked.`
    : "The run saved no figures.";
  const missed = providers.filter((provider) => provider.unchecked > 0);
  const problem =
    typeof details["problem"] === "string" && details["problem"].trim()
      ? details["problem"].trim()
      : missed.length > 0
        ? `Not checked: ${missed.map((p) => `${providerName(p.providerId)} (${p.unchecked} of ${p.total})`).join(", ")}.`
        : "";
  const summary = `${found}${problem ? ` ${problem}` : ""}`;
  if (row.status === "completed" && known)
    return {
      ...figures,
      state: "completed",
      tone: broken > 0 ? "warn" : "ok",
      label: "Finished",
      summary,
    };
  if (row.status === "partial")
    return {
      ...figures,
      state: "partial",
      tone: "warn",
      label: "Partly checked",
      summary,
    };
  return {
    ...figures,
    state: "failed",
    tone: "error",
    label: "Failed",
    summary,
  };
}
