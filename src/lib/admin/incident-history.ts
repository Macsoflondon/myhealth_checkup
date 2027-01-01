import { formatInt } from "@/lib/os/format";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;
const signals = (value: unknown): string | null =>
  typeof value === "number"
    ? `${formatInt(value)} ${value === 1 ? "signal" : "signals"}`
    : null;

/**
 * What a line of an incident's history says beside its kind and time, in
 * words, or null when the kind says it all. The names of the actions come from
 * the playbooks. Ids are left out: they say nothing to an admin.
 */
export function incidentEventText(
  kind: string,
  detail: unknown,
  actionLabel: (key: string) => string | null,
): string | null {
  if (!isRecord(detail)) return null;
  const severity = textOf(detail["severity"]);
  if (kind === "signal_added") {
    const added = signals(detail["added"]);
    return (
      [added && `${added} added`, severity && `severity ${severity}`]
        .filter(Boolean)
        .join(", ") || null
    );
  }
  if (kind === "created") {
    const first = signals(detail["signal_count"]);
    return first && `Opened with ${first}`;
  }
  const label = actionLabel(textOf(detail["action"]) ?? "");
  if (label) {
    const affected = detail["affected"];
    return typeof affected === "number"
      ? `${label}: ${formatInt(affected)} changed`
      : label;
  }
  return textOf(detail["note"]) ?? textOf(detail["reason"]) ?? severity;
}
