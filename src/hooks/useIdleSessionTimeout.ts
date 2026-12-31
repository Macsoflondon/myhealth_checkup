import { useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";

// Sonner loads when a session notice is actually shown (after minutes of
// inactivity), not with the entry script of every page.
async function notify(
  kind: "warning" | "info",
  message: string,
  options: { description: string; duration: number },
): Promise<void> {
  const { toast } = await import("sonner");
  toast[kind](message, options);
}

/**
 * UK Cyber Essentials Compliance: Idle Session Timeout
 *
 * Automatically logs out users after a period of inactivity.
 * Default: 30 minutes (configurable)
 *
 * This addresses the Cyber Essentials requirement for:
 * "User access control - accounts should be locked after a period of inactivity"
 *
 * The session belongs to the browser, not to one tab, and signing out in one
 * tab ends it in all. So the tabs share the time of the last activity: a tab
 * left alone signs nobody out while another one is in use.
 */

const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes idle
const ABSOLUTE_MAX_MS = 12 * 60 * 60 * 1000; // 12-hour hard cap (CE+ session control)
const ABSOLUTE_START_KEY = "mhc.session.startedAt";
const ACTIVITY_KEY = "mhc.session.lastActivity";
/** A busy tab tells the others at most this often. */
const SHARE_EVERY_MS = 10_000;
const WARNING_BEFORE_MS = 2 * 60 * 1000; // 2 minutes warning

const ACTIVITY_EVENTS = [
  "mousedown",
  "mousemove",
  "keydown",
  "scroll",
  "touchstart",
  "click",
];

interface UseIdleSessionTimeoutOptions {
  timeoutMs?: number;
  warningMs?: number;
}

/** A stored time, or 0 when there is none or it lies ahead of the clock. */
function readTime(key: string): number {
  try {
    const at = Number(localStorage.getItem(key) ?? "");
    return Number.isFinite(at) && at > 0 && at <= Date.now() + 1_000 ? at : 0;
  } catch {
    return 0;
  }
}

function writeTime(key: string, at: number): void {
  try {
    localStorage.setItem(key, String(at));
  } catch {
    // Storage is off: this tab counts on its own.
  }
}

function forgetTimes(): void {
  try {
    localStorage.removeItem(ABSOLUTE_START_KEY);
    localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    /* ignore */
  }
}

export function useIdleSessionTimeout({
  timeoutMs = DEFAULT_TIMEOUT_MS,
  warningMs = WARNING_BEFORE_MS,
}: UseIdleSessionTimeoutOptions = {}): void {
  const { user, isLoading, signOut } = useAuth();
  // The client hands out a new user object whenever it refreshes the session,
  // which is not activity. Only another account starts the clock again.
  const userId = user?.id;
  const signOutRef = useRef(signOut);
  useEffect(() => {
    signOutRef.current = signOut;
  });

  useEffect(() => {
    // Until the session has been read nobody is known to be signed out.
    if (isLoading) return;
    if (!userId) {
      forgetTimes();
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let ended = false;
    let warned = false;
    let ownActivity = 0;
    let sharedAt = 0;

    const record = () => {
      const now = Date.now();
      ownActivity = now;
      warned = false;
      if (now - sharedAt >= SHARE_EVERY_MS) {
        sharedAt = now;
        writeTime(ACTIVITY_KEY, now);
      }
    };

    // The cap counts from the first page of the session, whichever tab.
    const startedAt = readTime(ABSOLUTE_START_KEY) || Date.now();
    writeTime(ABSOLUTE_START_KEY, startedAt);

    const end = (message: string, description: string) => {
      ended = true;
      clearTimeout(timer);
      void notify("warning", message, { description, duration: 5000 });
      void signOutRef.current();
    };

    /** Ends the session if its time is up, else looks again when it can be. */
    const check = () => {
      if (ended) return;
      clearTimeout(timer);
      const now = Date.now();
      const capLeft = startedAt + ABSOLUTE_MAX_MS - now;
      if (capLeft <= 0) {
        end(
          "Session reached its maximum length",
          "Please sign in again to continue.",
        );
        return;
      }
      const lastActivity = Math.max(ownActivity, readTime(ACTIVITY_KEY));
      const idleLeft = lastActivity + timeoutMs - now;
      if (idleLeft <= 0) {
        end(
          "Session expired due to inactivity",
          "You have been logged out for security.",
        );
        return;
      }
      if (idleLeft > warningMs) warned = false;
      else if (!warned) {
        warned = true;
        void notify("info", "Session expiring soon", {
          description:
            "Your session will expire in 2 minutes due to inactivity. Move your mouse or press a key to stay logged in.",
          duration: 10000,
        });
      }
      const next = idleLeft > warningMs ? idleLeft - warningMs : idleLeft;
      timer = setTimeout(check, Math.min(next, capLeft));
    };

    const onActivity = () => {
      if (Date.now() - ownActivity > 1000) record();
    };
    const onVisibility = () => {
      // The time that passed while the tab was hidden counts first. Coming
      // back is activity only when the session is still good.
      if (document.visibilityState !== "visible") return;
      check();
      if (!ended) record();
    };

    // Opening a page is activity.
    record();
    check();
    for (const event of ACTIVITY_EVENTS)
      document.addEventListener(event, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      ended = true;
      clearTimeout(timer);
      for (const event of ACTIVITY_EVENTS)
        document.removeEventListener(event, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [userId, isLoading, timeoutMs, warningMs]);
}
