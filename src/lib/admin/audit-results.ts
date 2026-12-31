/**
 * What each Audit centre button's server function answered, in a sentence.
 * An answer without the figures it should hold is said to be that, never
 * "complete".
 */
import { formatDateTime, formatInt, formatTime } from "@/lib/os/format";

export interface TaskResult {
  tone: "ok" | "warn" | "error";
  message: string;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const number = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;
const list = (parts: (string | false)[]): string =>
  parts.filter((part) => part !== false).join(", ");

const NO_RESULT: TaskResult = {
  tone: "warn",
  message:
    "The job answered, but without a result this page can read. Check it again before you rely on it.",
};

export function describeImageRun(answer: unknown): TaskResult {
  const counts = isObject(answer) ? answer["counts"] : null;
  const checked = isObject(answer) ? number(answer["checked"]) : null;
  if (!isObject(counts) || checked === null) return NO_RESULT;
  const n = (key: string) => number(counts[key]) ?? 0;
  const message = `${formatInt(checked)} pictures checked: ${list([
    `${formatInt(n("ok"))} fine`,
    `${formatInt(n("missing"))} with no picture stored`,
    n("placeholder") > 0 && `${formatInt(n("placeholder"))} placeholders`,
    n("unreachable") > 0 && `${formatInt(n("unreachable"))} that did not load`,
    n("wrong_type") > 0 &&
      `${formatInt(n("wrong_type"))} that are not pictures`,
    n("wrong_host") > 0 &&
      `${formatInt(n("wrong_host"))} on another site's address`,
  ])}.`;
  return { tone: n("ok") === checked ? "ok" : "warn", message };
}

export function describeSecurityScan(answer: unknown): TaskResult {
  if (!isObject(answer) || number(answer["total_findings"]) === null)
    return NO_RESULT;
  const errors = number(answer["error_count"]) ?? 0;
  const found = `${formatInt(number(answer["total_findings"]))} findings: ${errors} errors, ${number(answer["warn_count"]) ?? 0} warnings.`;
  const diff = isObject(answer["diff"]) ? answer["diff"] : {};
  if (diff["has_diff"] !== true)
    return {
      tone: errors > 0 ? "warn" : "ok",
      message: `${found} Nothing changed since the last scan.`,
    };
  return {
    tone: "warn",
    message: `${found} Changed since the last scan: ${number(diff["added_count"]) ?? 0} new, ${number(diff["removed_count"]) ?? 0} gone, ${number(diff["modified_count"]) ?? 0} different. Review it on Security diff.`,
  };
}

export function describeLeakedPasswords(answer: unknown): TaskResult {
  const status = isObject(answer) ? answer["status"] : null;
  const detail = (isObject(answer) && text(answer["detail"])) || "";
  if (status === "enabled")
    return {
      tone: "ok",
      message:
        `On. Passwords found in known leaks are refused. ${detail}`.trim(),
    };
  if (status === "disabled")
    return {
      tone: "error",
      message:
        `Off. A password from a known leak was accepted. ${detail}`.trim(),
    };
  if (status === "unknown")
    return {
      tone: "warn",
      message: `Not known. ${detail || "The test gave no reason."}`,
    };
  return NO_RESULT;
}

export function describeIndexNow(answer: unknown): TaskResult {
  const total = isObject(answer) ? number(answer["total"]) : null;
  const submitted = isObject(answer) ? number(answer["submitted"]) : null;
  if (!isObject(answer) || total === null || submitted === null)
    return NO_RESULT;
  if (submitted === total && total > 0)
    return {
      tone: "ok",
      message: `IndexNow took all ${formatInt(total)} addresses.${answer["recorded"] === false ? " The change log could not be written, so note the time." : ""}`,
    };
  const batches = Array.isArray(answer["batches"]) ? answer["batches"] : [];
  const refused = batches
    .filter(isObject)
    .map((batch) => number(batch["status"]) ?? 0)
    .find((status) => status < 200 || status >= 300);
  const why =
    refused === undefined
      ? ""
      : refused === 0
        ? " The rest got no answer."
        : refused === 429
          ? " It asked us to slow down (HTTP 429). Try again tomorrow."
          : ` It refused the rest (HTTP ${refused}).`;
  return {
    tone: "error",
    message: `IndexNow took ${formatInt(submitted)} of ${formatInt(total)} addresses.${why}`,
  };
}

export function describeSitemap(answer: unknown): TaskResult {
  if (!isObject(answer) || answer["ok"] !== true) return NO_RESULT;
  const at = text(answer["submitted_at"]);
  const accepted = `Google took the sitemap${at ? ` at ${formatTime(at)}` : ""}.`;
  const google = answer["google"];
  if (!isObject(google))
    return {
      tone: "warn",
      message: `${accepted} Its own status could not be read.`,
    };
  const errors = number(google["errors"]) ?? 0;
  const urls = number(google["urls"]);
  const read = text(google["last_downloaded"]);
  return {
    tone: errors > 0 ? "warn" : "ok",
    message: `${accepted} ${read ? `Google last read it on ${formatDateTime(read)}` : "Google has not read it yet"}${urls === null ? "" : `: ${formatInt(urls)} addresses`}, ${errors} errors, ${number(google["warnings"]) ?? 0} warnings.`,
  };
}
