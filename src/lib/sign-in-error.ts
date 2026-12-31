/**
 * Why a sign-in or a reset email did not go through, in a person's words.
 * Only a refused password is called one: an outage or the server's own limit
 * on attempts says so. The sign-in server does the limiting. The site keeps
 * no count of its own, and no account is locked.
 */
export const TOO_MANY_ATTEMPTS = "Too many attempts. Wait and try again.";
export const SIGN_IN_UNREACHABLE =
  "The sign-in service did not answer. Check your connection and try again.";

interface AuthFailure {
  message?: string;
  name?: string;
  code?: string | undefined;
  status?: number | undefined;
}

export function signInErrorMessage(error: AuthFailure): string {
  const message = error.message ?? "";
  if (error.status === 429 || /^over_\w+_rate_limit$/.test(error.code ?? ""))
    return TOO_MANY_ATTEMPTS;
  if (
    error.code === "invalid_credentials" ||
    /invalid login credentials/i.test(message)
  )
    return "Invalid email or password.";
  if (
    error.code === "email_not_confirmed" ||
    /email not confirmed/i.test(message)
  )
    return "Please confirm your email address before signing in.";
  if (
    error.name === "AuthRetryableFetchError" ||
    /failed to fetch|networkerror|load failed/i.test(message) ||
    (error.status ?? 0) >= 500
  )
    return SIGN_IN_UNREACHABLE;
  return message || "The sign-in did not work. Try again.";
}
