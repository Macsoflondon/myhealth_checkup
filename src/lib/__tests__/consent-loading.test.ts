import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOKIEBOT_SCRIPT_ID,
  leaveThirdPartyScriptsOnSignIn,
  loadCookiebotWhenIdle,
  mayLoadThirdPartyScript,
} from "@/lib/consent";
import { hasStoredSession } from "@/lib/stored-session";

const SESSION = "sb-clvuioagsgfadynuvodj-auth-token";
const banner = () => document.getElementById(COOKIEBOT_SCRIPT_ID);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  banner()?.remove();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a session in storage", () => {
  it("is seen whole or split, and nothing else is taken for one", () => {
    expect(hasStoredSession()).toBe(false);
    for (const [key, value, expected] of [
      [SESSION, "{}", true],
      [`${SESSION}.0`, "base64-x", true],
      [SESSION, "", false],
      [`${SESSION}-code-verifier`, "x", false],
      ["theme", "dark", false],
    ] as const) {
      localStorage.clear();
      localStorage.setItem(key, value);
      expect(hasStoredSession(), key).toBe(expected);
    }
  });

  it("cannot exist where storage is switched off", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(hasStoredSession()).toBe(false);
  });
});

describe("the consent script", () => {
  it("loads on a public page for a signed-out visitor", () => {
    loadCookiebotWhenIdle();
    vi.runAllTimers();
    expect(banner()).not.toBeNull();
  });

  it("does not load on any page while a session is stored", () => {
    localStorage.setItem(SESSION, "{}");
    for (const path of ["/", "/compare", "/cookies", "/control", "/auth"]) {
      expect(mayLoadThirdPartyScript(path), path).toBe(false);
      window.history.replaceState(null, "", path);
      loadCookiebotWhenIdle();
      vi.runAllTimers();
      expect(banner(), path).toBeNull();
    }
  });

  it("does not load when the sign-in comes after the load was scheduled", () => {
    loadCookiebotWhenIdle();
    localStorage.setItem(SESSION, "{}");
    vi.runAllTimers();
    expect(banner()).toBeNull();
  });

  it("does not load while the address still carries a sign-in's tokens", () => {
    window.history.replaceState(null, "", "/#access_token=x&type=recovery");
    expect(mayLoadThirdPartyScript("/")).toBe(false);
    window.history.replaceState(null, "", "/#prices");
    expect(mayLoadThirdPartyScript("/")).toBe(true);
  });

  it("does not load where a password is typed, signed in or not", () => {
    for (const path of ["/admin/login", "/auth", "/reset-password", "/portal"])
      expect(mayLoadThirdPartyScript(path), path).toBe(false);
  });
});

describe("a sign-in in another tab", () => {
  const signIn = (key: string, newValue: string | null) =>
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

  it("loads this tab afresh when the consent script runs in it", () => {
    const reload = vi.fn();
    const stop = leaveThirdPartyScriptsOnSignIn(reload);
    // No script here, so nothing to leave behind.
    signIn(SESSION, "{}");
    expect(reload).not.toHaveBeenCalled();

    loadCookiebotWhenIdle();
    vi.runAllTimers();
    signIn("theme", "dark");
    signIn(SESSION, null); // a sign-out
    expect(reload).not.toHaveBeenCalled();
    signIn(SESSION, "{}");
    expect(reload).toHaveBeenCalledTimes(1);

    stop();
    signIn(SESSION, "{}");
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
