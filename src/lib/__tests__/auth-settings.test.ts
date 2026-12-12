import { describe, expect, it, vi } from "vitest";
import {
  SIGN_IN_ONLY,
  fetchAuthSettings,
  parseAuthSettings,
} from "@/lib/auth-settings";

const base = { baseUrl: "https://example.test", publishableKey: "pk" };
const respond = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe("parseAuthSettings", () => {
  it("enables sign-up only when disable_signup is exactly false", () => {
    expect(parseAuthSettings({ disable_signup: false }).signupEnabled).toBe(
      true,
    );
    expect(parseAuthSettings({ disable_signup: true }).signupEnabled).toBe(
      false,
    );
    expect(parseAuthSettings({}).signupEnabled).toBe(false);
    expect(parseAuthSettings({ disable_signup: "false" }).signupEnabled).toBe(
      false,
    );
  });

  it("enables Google only when external.google is exactly true", () => {
    expect(
      parseAuthSettings({ external: { google: true } }).googleEnabled,
    ).toBe(true);
    expect(
      parseAuthSettings({ external: { google: false, email: true } })
        .googleEnabled,
    ).toBe(false);
    expect(parseAuthSettings({ external: null }).googleEnabled).toBe(false);
  });

  it("treats a malformed body as sign-in only", () => {
    expect(parseAuthSettings(null)).toEqual(SIGN_IN_ONLY);
    expect(parseAuthSettings("nope")).toEqual(SIGN_IN_ONLY);
    expect(parseAuthSettings([])).toEqual(SIGN_IN_ONLY);
  });
});

describe("fetchAuthSettings", () => {
  it("requests the settings endpoint with the publishable key", async () => {
    const fetchImpl = respond({
      disable_signup: false,
      external: { google: true },
    });
    await expect(fetchAuthSettings({ ...base, fetchImpl })).resolves.toEqual({
      signupEnabled: true,
      googleEnabled: true,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://example.test/auth/v1/settings");
    expect(init.headers).toEqual({ apikey: "pk" });
  });

  it("returns sign-in only for the live closed configuration", async () => {
    const fetchImpl = respond({
      disable_signup: true,
      external: { email: true, google: false, github: false },
    });
    await expect(fetchAuthSettings({ ...base, fetchImpl })).resolves.toEqual(
      SIGN_IN_ONLY,
    );
  });

  it("returns sign-in only on a network error or a non-200 answer", async () => {
    const failing = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(
      fetchAuthSettings({ ...base, fetchImpl: failing }),
    ).resolves.toEqual(SIGN_IN_ONLY);
    await expect(
      fetchAuthSettings({
        ...base,
        fetchImpl: respond({ disable_signup: false }, false),
      }),
    ).resolves.toEqual(SIGN_IN_ONLY);
  });

  it("returns sign-in only when the request times out", async () => {
    const hanging = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    );
    await expect(
      fetchAuthSettings({ ...base, fetchImpl: hanging, timeoutMs: 10 }),
    ).resolves.toEqual(SIGN_IN_ONLY);
  });

  it("makes no request without a server address or key", async () => {
    const fetchImpl = respond({ disable_signup: false });
    await expect(
      fetchAuthSettings({
        baseUrl: undefined,
        publishableKey: "pk",
        fetchImpl,
      }),
    ).resolves.toEqual(SIGN_IN_ONLY);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
