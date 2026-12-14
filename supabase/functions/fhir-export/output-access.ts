export interface StoredExportJob {
  user_id: string;
  status: string;
  output: { bundle?: unknown } | null;
  expires_at: string;
}

export interface OutputAccessError {
  status: 403 | 404 | 410 | 425;
  error: string;
}

export async function outputAccessError(
  job: StoredExportJob,
  userId: string,
  hasActiveConsent: () => Promise<boolean>,
  now = Date.now(),
): Promise<OutputAccessError | null> {
  if (job.user_id !== userId) return { status: 403, error: "forbidden" };

  // A completed export remains sensitive after creation. Consent must be active
  // at every download, not only when the export is requested.
  if (!(await hasActiveConsent())) {
    return { status: 403, error: "consent_required" };
  }

  if (job.status !== "completed") return { status: 425, error: "not_ready" };
  if (new Date(job.expires_at).getTime() < now) {
    return { status: 410, error: "expired" };
  }
  if (!job.output?.bundle) return { status: 404, error: "no_bundle" };
  return null;
}
