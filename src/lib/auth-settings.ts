/**
 * Reads the sign-in server's own public settings so the sign-in page only
 * offers what the server will accept. Anything short of a clear "on" from the
 * server (loading, error, timeout, malformed body) means sign-in only.
 */
export interface AuthSettings {
  signupEnabled: boolean;
  googleEnabled: boolean;
}

export const SIGN_IN_ONLY: AuthSettings = {
  signupEnabled: false,
  googleEnabled: false,
};

export const AUTH_SETTINGS_TIMEOUT_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseAuthSettings(body: unknown): AuthSettings {
  if (!isRecord(body)) return SIGN_IN_ONLY;
  const external = body["external"];
  return {
    signupEnabled: body["disable_signup"] === false,
    googleEnabled: isRecord(external) && external["google"] === true,
  };
}

interface FetchAuthSettingsOptions {
  baseUrl?: string | undefined;
  publishableKey?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function fetchAuthSettings(
  options: FetchAuthSettingsOptions = {},
): Promise<AuthSettings> {
  const baseUrl =
    "baseUrl" in options
      ? options.baseUrl
      : (import.meta.env["VITE_SUPABASE_URL"] as string | undefined);
  const publishableKey =
    "publishableKey" in options
      ? options.publishableKey
      : (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as
          string | undefined);
  if (!baseUrl || !publishableKey) return SIGN_IN_ONLY;

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? AUTH_SETTINGS_TIMEOUT_MS,
  );
  try {
    const response = await fetchImpl(`${baseUrl}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
      signal: controller.signal,
    });
    if (!response.ok) return SIGN_IN_ONLY;
    return parseAuthSettings(await response.json());
  } catch {
    return SIGN_IN_ONLY;
  } finally {
    clearTimeout(timer);
  }
}

let pageLoadSettings: Promise<AuthSettings> | null = null;

/** One request per page load, shared by every caller. Browser only. */
export function loadAuthSettings(): Promise<AuthSettings> {
  pageLoadSettings ??= fetchAuthSettings();
  return pageLoadSettings;
}
