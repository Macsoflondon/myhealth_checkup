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
    errorCount: Array.isArray(errors) ? errors.length : 0,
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
  if (status < 200 || status >= 300 || record["success"] !== true)
    return {
      ...result,
      ok: false,
      message: `The promotion job answered ${status}. Nothing is reported as promoted.`,
    };
  const base = `${result.processed} listings read, ${result.mappingsUpserted} mappings written, ${result.masterCreated} new master tests, ${result.skipped} skipped.`;
  return result.errorCount > 0
    ? {
        ...result,
        ok: false,
        message: `${base} ${result.errorCount} rows failed (first 20 kept in the job's answer).`,
      }
    : { ...result, ok: true, message: base };
}
