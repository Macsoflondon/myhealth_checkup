import { useRouterState } from "@tanstack/react-router";
import { isTrackingFreePath } from "@/lib/security-headers";

/**
 * The public assistant sends what is typed to a server function. It has no
 * place on an admin or account page, and neither has the space for its button.
 */
export const useShowsAssistant = (): boolean =>
  useRouterState({
    select: (s) => !isTrackingFreePath(s.location.pathname),
  });
