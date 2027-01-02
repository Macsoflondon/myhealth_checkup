// Nothing optional may be stored or measured before the visitor accepts it.
// Until 02/01/2027 the page speed id and the detected language were written on
// every first visit.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_DEFAULTS_SCRIPT,
  onConsent,
  openCookieSettings,
} from "@/lib/consent";

const answer = (statistics: boolean): void => {
  window.Cookiebot = { consent: { necessary: true, statistics } };
  window.dispatchEvent(new Event("CookiebotOnConsentReady"));
};

describe("optional storage", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    delete window.Cookiebot;
  });

  it("waits for a yes, ignores a no and starts once", () => {
    const start = vi.fn();
    onConsent("analytics", start);
    expect(start).not.toHaveBeenCalled();
    answer(false);
    expect(start).not.toHaveBeenCalled();
    answer(true);
    answer(true);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("starts as refused for every signal a script reads", () => {
    const sandbox = window as unknown as { dataLayer?: unknown[] };
    delete sandbox.dataLayer;
    new Function(CONSENT_DEFAULTS_SCRIPT)();
    const [entry] = (sandbox.dataLayer ?? []) as unknown as [
      ArrayLike<unknown>,
    ];
    expect(entry[0]).toBe("consent");
    expect(entry[1]).toBe("default");
    expect(entry[2]).toMatchObject({
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    delete sandbox.dataLayer;
  });

  it("stores a language only when the visitor picks one", async () => {
    localStorage.setItem("i18nextLng", "en");
    vi.resetModules();
    const { chooseLanguage } = await import("@/i18n/config");
    expect(localStorage.length).toBe(0);
    chooseLanguage("fr");
    expect(localStorage.getItem("mhc:language")).toBe("fr");
    chooseLanguage("en");
  });

  it("keeps a language the visitor picked before the key changed", async () => {
    localStorage.setItem("i18nextLng", "de");
    vi.resetModules();
    const { default: i18n } = await import("@/i18n/config");
    expect(localStorage.getItem("i18nextLng")).toBeNull();
    expect(localStorage.getItem("mhc:language")).toBe("de");
    await vi.waitFor(() => expect(i18n.language).toBe("de"));
  });

  it("says when the cookie settings could not open", async () => {
    expect(await openCookieSettings()).toBe(false);
  });
});
