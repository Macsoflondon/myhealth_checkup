import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TestProviders } from "@/test/test-providers";
import { HelmetProvider } from "react-helmet-async";
import type { ReactNode } from "react";
import Auth from "@/pages/Auth";
import type { AuthSettings } from "@/lib/auth-settings";

const navigateMock = vi.fn();
const setSearchParamsMock = vi.fn();
vi.mock("@/lib/router-compat", async () => {
  const actual = await vi.importActual<typeof import("@/lib/router-compat")>(
    "@/lib/router-compat",
  );
  return {
    ...actual,
    useNavigate: () => navigateMock,
    // No router is mounted in unit tests; stub location-derived hooks.
    useSearchParams: () =>
      [new URLSearchParams(), setSearchParamsMock] as const,
    useLocation: () => ({
      pathname: "/auth",
      search: "",
      hash: "",
      state: null,
      key: "/auth",
    }),
    useParams: () => ({}),
    Link: ({ to, children }: { to: string; children?: ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  };
});

const OPEN: AuthSettings = { signupEnabled: true, googleEnabled: true };
const CLOSED: AuthSettings = { signupEnabled: false, googleEnabled: false };
const loadAuthSettings = vi.fn<() => Promise<AuthSettings>>();
vi.mock("@/lib/auth-settings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth-settings")>(
    "@/lib/auth-settings",
  );
  return { ...actual, loadAuthSettings: () => loadAuthSettings() };
});

vi.mock("@/lib/mfa", () => ({
  getAalStatus: () =>
    Promise.resolve({
      stepUpRequired: false,
      currentLevel: "aal1",
      nextLevel: "aal1",
    }),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    isLoading: false,
    session: null,
    signOut: vi.fn(),
  }),
}));

vi.mock("@/components/layout/Header", () => ({ default: () => <header /> }));
vi.mock("@/components/layout/Footer", () => ({ default: () => <footer /> }));

const signInWithPassword = vi.fn();
const signUp = vi.fn();
const resetPasswordForEmail = vi.fn();
const signInWithOAuth = vi.fn();
const invoke = vi
  .fn()
  .mockResolvedValue({ data: { allowed: true }, error: null });

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithPassword: (...a: unknown[]) => signInWithPassword(...a),
      signUp: (...a: unknown[]) => signUp(...a),
      resetPasswordForEmail: (...a: unknown[]) => resetPasswordForEmail(...a),
      signInWithOAuth: (...a: unknown[]) => signInWithOAuth(...a),
    },
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
  },
}));

const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("@/components/ui/sonner", () => ({
  toast: {
    error: (m: string) => toastError(m),
    success: (m: string) => toastSuccess(m),
  },
}));
vi.mock("sonner", () => ({
  toast: {
    error: (m: string) => toastError(m),
    success: (m: string) => toastSuccess(m),
  },
}));

const renderAuth = () =>
  render(
    <HelmetProvider>
      <TestProviders>
        <Auth />
      </TestProviders>
    </HelmetProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  signInWithPassword.mockResolvedValue({ error: null });
  signUp.mockResolvedValue({ error: null });
  resetPasswordForEmail.mockResolvedValue({ error: null });
  signInWithOAuth.mockResolvedValue({ error: null });
  loadAuthSettings.mockResolvedValue(OPEN);
});

const signUpToggle = () =>
  screen.findByRole("button", { name: /don't have an account/i });

describe("Auth page", () => {
  it("renders sign-in UI with remember-me and Google button", async () => {
    renderAuth();
    await signUpToggle();
    expect(
      screen.getByRole("heading", { name: /sign in/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/remember me/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /google/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /forgot password/i }),
    ).toBeInTheDocument();
  });

  it("signs in with valid credentials and navigates to dashboard", async () => {
    const user = userEvent.setup();
    renderAuth();
    await user.type(screen.getByLabelText(/email/i), "test@example.com");
    await user.type(screen.getByLabelText(/^password/i), "password123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() =>
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: "test@example.com",
        password: "password123",
      }),
    );
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/health-dashboard"),
    );
  });

  it("submits form when pressing Enter in the password field", async () => {
    const user = userEvent.setup();
    renderAuth();
    await user.type(screen.getByLabelText(/email/i), "test@example.com");
    const pw = screen.getByLabelText(/^password/i);
    await user.type(pw, "password123{Enter}");
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalled());
  });

  it("shows invalid-credentials error toast", async () => {
    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials" },
    });
    const user = userEvent.setup();
    renderAuth();
    await user.type(screen.getByLabelText(/email/i), "test@example.com");
    await user.type(screen.getByLabelText(/^password/i), "password123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        expect.stringMatching(/invalid email or password/i),
      ),
    );
  });

  it("switches to sign-up mode and shows password strength indicator", async () => {
    const user = userEvent.setup();
    renderAuth();
    await user.click(await signUpToggle());
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^password/i), "Abcdef1!");
    await waitFor(() =>
      expect(screen.getByText(/weak|fair|good|strong/i)).toBeInTheDocument(),
    );
  });

  it("signs up with valid data", async () => {
    const user = userEvent.setup();
    renderAuth();
    await user.click(await signUpToggle());
    await user.type(screen.getByLabelText(/first name/i), "Jane");
    await user.type(screen.getByLabelText(/last name/i), "Doe");
    await user.type(screen.getByLabelText(/email/i), "jane@example.com");
    await user.type(screen.getByLabelText(/^password/i), "StrongPass1!");
    await user.click(screen.getByRole("button", { name: /^sign up$/i }));
    await waitFor(() => expect(signUp).toHaveBeenCalled());
    expect(signUp.mock.calls[0][0].email).toBe("jane@example.com");
  });

  it("triggers forgot-password flow", async () => {
    const user = userEvent.setup();
    renderAuth();
    await user.click(screen.getByRole("button", { name: /forgot password/i }));
    await user.type(screen.getByLabelText(/email/i), "test@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));
    await waitFor(() =>
      expect(resetPasswordForEmail).toHaveBeenCalledWith("test@example.com", {
        redirectTo: `${window.location.origin}/reset-password`,
      }),
    );
  });

  it("initiates Google sign-in", async () => {
    const user = userEvent.setup();
    renderAuth();
    await user.click(await screen.findByRole("button", { name: /google/i }));
    await waitFor(() =>
      expect(signInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "google" }),
      ),
    );
  });

  it("offers sign-in only while the settings are still loading", () => {
    loadAuthSettings.mockReturnValue(new Promise<AuthSettings>(() => {}));
    renderAuth();
    expect(
      screen.queryByRole("button", { name: /don't have an account/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /google/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/or continue with/i)).not.toBeInTheDocument();
    expect(screen.getByText(/accounts are by invitation only/i)).toBeVisible();
  });

  it("hides sign-up and Google and shows the invitation line when both are off", async () => {
    loadAuthSettings.mockResolvedValue(CLOSED);
    renderAuth();
    await waitFor(() => expect(loadAuthSettings).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(
      screen.queryByRole("button", { name: /don't have an account/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /google/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/or continue with/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/accounts are by invitation only\. you can/i),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "compare tests" })).toHaveAttribute(
      "href",
      "/compare",
    );
    expect(
      screen.getByRole("button", { name: /^sign in$/i }),
    ).toBeInTheDocument();
  });

  it("shows sign-up and Google, and no invitation line, when both are on", async () => {
    renderAuth();
    expect(await signUpToggle()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /google/i })).toBeInTheDocument();
    expect(screen.getByText(/or continue with/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/accounts are by invitation only/i),
    ).not.toBeInTheDocument();
  });

  it("offers sign-in only when the settings request fails", async () => {
    // The real helper resolves to sign-in only on any error or timeout.
    const { fetchAuthSettings } = await vi.importActual<
      typeof import("@/lib/auth-settings")
    >("@/lib/auth-settings");
    loadAuthSettings.mockImplementation(() =>
      fetchAuthSettings({
        baseUrl: "https://example.test",
        publishableKey: "pk",
        fetchImpl: async () => {
          throw new Error("offline");
        },
      }),
    );
    renderAuth();
    await waitFor(() => expect(loadAuthSettings).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(
      screen.queryByRole("button", { name: /don't have an account/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /google/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/accounts are by invitation only/i)).toBeVisible();
  });

  it("shows a friendly message and returns to sign-in on signup_disabled", async () => {
    signUp.mockResolvedValue({
      error: {
        code: "signup_disabled",
        message: "Signups not allowed for this instance",
      },
    });
    const user = userEvent.setup();
    renderAuth();
    await user.click(await signUpToggle());
    await user.type(screen.getByLabelText(/first name/i), "Jane");
    await user.type(screen.getByLabelText(/last name/i), "Doe");
    await user.type(screen.getByLabelText(/email/i), "jane@example.com");
    await user.type(screen.getByLabelText(/^password/i), "StrongPass1!");
    await user.click(screen.getByRole("button", { name: /^sign up$/i }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "New accounts are closed. Accounts are by invitation only.",
      ),
    );
    expect(toastError).not.toHaveBeenCalledWith(
      expect.stringMatching(/signups not allowed/i),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^sign in$/i }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByLabelText(/first name/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /don't have an account/i }),
    ).not.toBeInTheDocument();
  });
});
