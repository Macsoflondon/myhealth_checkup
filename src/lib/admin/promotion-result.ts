/** What the Promotion button shows after promote-provider-tests answers. */
export interface PromotionRunResult {
  ok: boolean;
  /** HTTP status the job answered with, or null when it could not be reached. */
  status: number | null;
  processed: number;
  masterCreated: number;
  mappingsUpserted: number;
  skipped: number;
  errorCount: number;
  message: string;
}

const count = (body: Record<string, unknown>, key: string): number => {
  const value = body[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
};

/** "2 left out: it has no category page yet (2)." or nothing. */
const skippedText = (
  body: Record<string, unknown>,
  skipped: number,
): string => {
  if (skipped === 0) return "";
  const reasons = body["skipped_reasons"];
  const parts =
    reasons !== null && typeof reasons === "object"
      ? Object.entries(reasons).map(
          ([reason, tests]) =>
            `${reason.charAt(0).toLowerCase()}${reason.slice(1).replace(/\.$/, "")} (${String(tests)})`,
        )
      : [];
  return ` ${skipped} left out${parts.length > 0 ? `: ${parts.join(", ")}` : ""}.`;
};

/** Turns the job's answer into the result shown in Crux Control. Never throws. */
export function toPromotionResult(
  status: number | null,
  body: unknown,
): PromotionRunResult {
  const record =
    body !== null && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};
  const errors = record["errors"];
  const result = {
    status,
    processed: count(record, "processed"),
    masterCreated: count(record, "master_created"),
    mappingsUpserted: count(record, "mappings_upserted"),
    skipped: count(record, "skipped"),
    errorCount:
      count(record, "error_count") ||
      (Array.isArray(errors) ? errors.length : 0),
  };
  if (status === null)
    return {
      ...result,
      ok: false,
      message: "The promotion job could not be reached.",
    };
  if (status === 401 || status === 403)
    return {
      ...result,
      ok: false,
      message: "The promotion job refused the server's credentials.",
    };
  // A run that left tests out answers with an error status and its counts.
  if (result.processed === 0)
    return {
      ...result,
      ok: false,
      message: `The promotion job answered ${status}. Nothing is reported as promoted.`,
    };
  const base = `${result.processed} listings read, ${result.mappingsUpserted} mappings written, ${result.masterCreated} new master tests.${skippedText(record, result.skipped)}`;
  const failures =
    result.errorCount > 0 ? ` ${result.errorCount} writes failed.` : "";
  return {
    ...result,
    ok: record["success"] === true && result.errorCount === 0,
    message: `${base}${failures}`,
  };
}
