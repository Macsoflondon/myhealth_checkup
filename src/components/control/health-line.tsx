import { StatusPill } from "@/components/os/ui";
import { usePlatformHealth } from "@/hooks/os/use-control-figures";
import { usePriceSyncStatus } from "@/hooks/os/use-price-sync";
import { platformHealth } from "@/lib/admin/platform-health";
import { errorText } from "@/lib/admin/read-error";
import { formatTime } from "@/lib/os/format";
import { Link } from "@/lib/router-compat";

const TONE = {
  good: "ok",
  warn: "warn",
  bad: "error",
  unknown: "idle",
} as const;

/** The health score and what costs it most, on the page admins land on. */
export function HealthLine() {
  const health = usePlatformHealth();
  const syncs = usePriceSyncStatus();
  const error =
    (health.data ? null : health.error) ?? (syncs.data ? null : syncs.error);
  const result =
    health.data && syncs.data ? platformHealth(health.data, syncs.data) : null;
  // A refresh that failed after a good read leaves the older figures in place.
  const refresh = result ? (health.error ?? syncs.error) : null;
  const readAt = Math.min(health.dataUpdatedAt, syncs.dataUpdatedAt);

  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm">
      <span className="font-medium">Platform health</span>
      {error ? (
        <span role="alert">Not known. {errorText(error)}</span>
      ) : !result ? (
        <span role="status" className="text-muted-foreground">
          Loading
        </span>
      ) : (
        <>
          <StatusPill tone={TONE[result.state]}>
            {result.score === null ? "No score yet" : `${result.score} of 100`}
          </StatusPill>
          <span className="min-w-0 break-words text-muted-foreground">
            {result.score === null
              ? "No health check has run on this copy of the database."
              : result.reasons.length === 0
                ? "Every check passes and no incident is open."
                : `${result.reasons
                    .slice(0, 2)
                    .map((reason) => reason.label)
                    .join(
                      ", ",
                    )}${result.reasons.length > 2 ? ` and ${result.reasons.length - 2} more` : ""}.`}
          </span>
          {refresh ? (
            <span role="alert" className="min-w-0 break-words">
              {`The last refresh failed, so this is from ${formatTime(new Date(readAt).toISOString())}. ${errorText(refresh)}`}
            </span>
          ) : null}
          <Link
            to="/control/overview"
            className="font-medium underline underline-offset-2"
          >
            See why
          </Link>
        </>
      )}
    </p>
  );
}
