/**
 * Work an admin starts by hand in Crux Control through a function of ours, and
 * the change log action each leaves. The words for them are in
 * src/lib/admin/change-log-labels.ts, which the types hold to this list.
 * Pure, so the site and Deno both load it.
 */
export const ADMIN_RUNS = {
  leaked_password_tested: {
    type: "edge_function",
    about: "Sign-in service",
  },
  link_check_started: { type: "edge_function", about: "Every listed test" },
  popular_tests_refreshed: {
    type: "edge_function",
    about: "Medichecks, Goodbody Clinic and Lola Health",
  },
  // Whose account it was for is in the protected call log, by id.
  recovery_token_sent: {
    type: "admin_account",
    about: "Another admin's account",
  },
  sitemap_sent: { type: "edge_function", about: "Google Search Console" },
  test_counts_checked: { type: "edge_function", about: "Every provider" },
} as const;

export type AdminRun = keyof typeof ADMIN_RUNS;

const field = (body: unknown, name: string): string | null => {
  const value =
    body !== null && typeof body === "object"
      ? (body as Record<string, unknown>)[name]
      : null;
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/** Why a run did not do its work, from its own answer. Null: it did. */
export function runFailure(
  run: AdminRun,
  ok: boolean,
  body: unknown,
): string | null {
  if (!ok)
    return (field(body, "error") ?? "It stopped and gave no reason.").slice(
      0,
      500,
    );
  const answer = (body ?? {}) as Record<string, unknown>;
  if (run === "link_check_started" && answer["already_running"] === true)
    return "A check was already running, so no new one started.";
  if (run === "leaked_password_tested" && answer["status"] === "unknown")
    return field(body, "detail") ?? "The test gave no result.";
  return null;
}
