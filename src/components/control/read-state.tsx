import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { BusyButton } from "@/components/control/busy-button";
import { LoadingRows } from "@/components/os/ui";
import { errorText } from "@/lib/admin/read-error";
import { formatTime } from "@/lib/os/format";

/** The parts of a TanStack Query result this needs. */
export interface ReadQuery<T> {
  data: T | undefined;
  error: unknown;
  isFetching: boolean;
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  refetch: () => unknown;
}

const SLOW_MS = 8_000;

function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  return slow;
}

const clock = (at: number): string =>
  formatTime(new Date(at).toISOString(), { seconds: true });

/**
 * Shows a slow, failed or out-of-date read for what it is. The children only
 * ever get figures that were read, so a failed read cannot show as 0 or as
 * "all good".
 */
export function ReadState<T>({
  query,
  what,
  rows = 4,
  children,
}: {
  query: ReadQuery<T>;
  /** Names the figures in a sentence: "The price sync status". */
  what: string;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  const { data, error } = query;
  const failed = error !== null && error !== undefined;
  const slow = useSlow(data === undefined && !failed);

  if (data === undefined && !failed)
    return (
      <div role="status" className="space-y-3">
        <LoadingRows rows={rows} />
        <p className="text-xs text-muted-foreground">
          {slow
            ? `${what}: still loading. This takes longer than usual.`
            : `${what}: loading`}
        </p>
      </div>
    );

  return (
    <>
      {failed && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-rose-600/30 bg-rose-600/5 p-3 text-sm text-rose-800 dark:text-rose-300"
        >
          <p className="flex min-w-0 flex-1 basis-60 gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              {data === undefined
                ? `${what} could not be loaded. `
                : `The refresh at ${clock(query.errorUpdatedAt)} failed, so these figures are from ${clock(query.dataUpdatedAt)}. `}
              {errorText(error)}
            </span>
          </p>
          <BusyButton
            size="sm"
            variant="outline"
            className="h-9 shrink-0"
            busy={query.isFetching}
            busyText="Trying again"
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? "Trying" : "Try again"}
          </BusyButton>
        </div>
      )}
      {data !== undefined && children(data)}
    </>
  );
}
