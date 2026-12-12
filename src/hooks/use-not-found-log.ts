import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { logger } from "@/lib/logger";

/**
 * Decides whether a not-found path should be logged. `resolved` is the path
 * of the navigation that has finished, so a link clicked on the not-found
 * page (still pending) is never reported as missing.
 */
export const nextNotFoundLog = (
  resolved: string | undefined,
  lastLogged: string | null,
): string | null => (resolved && resolved !== lastLogged ? resolved : null);

/** Logs the path that actually 404'd, once per path. */
export const useNotFoundLog = (): void => {
  const resolvedPathname = useRouterState({
    select: (state) => state.resolvedLocation?.pathname,
  });
  const lastLogged = useRef<string | null>(null);

  useEffect(() => {
    const path = nextNotFoundLog(resolvedPathname, lastLogged.current);
    if (!path) return;
    lastLogged.current = path;
    logger.error(
      "404 Error: User attempted to access non-existent route:",
      path,
    );
  }, [resolvedPathname]);
};
