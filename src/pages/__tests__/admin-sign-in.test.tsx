/** The admin sign-in page and the new password page say what is true. */
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HelmetProvider } from "react-helmet-async";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  getSession: vi.fn(),
  updateUser: vi.fn(),
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/components/ui/sonner", () => ({ toast }));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: null, isLoading: false }),
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/auth/MfaStepUp", () => ({ MfaStepUp: () => null }));

import AdminAuth from "@/pages/AdminAuth";
import ResetPassword from "@/pages/ResetPassword";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("admin sign-in", () => {
  const attempt = async () => {
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^sign in$/i })).toBeEnabled(),
    );
  };

  it("never claims a lock, however many attempts fail", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { code: "invalid_credentials", status: 400 },
    });
    render(<AdminAuth />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "admin@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "a-wrong-password" },
    });
    for (let n = 0; n < 6; n++) await attempt();
    expect(auth.signInWithPassword).toHaveBeenCalledTimes(6);
    expect(toast.error).toHaveBeenLastCalledWith("Invalid email or password.");
    expect(screen.queryByText(/lock/i)).toBeNull();

    // The server's own limit, and an outage, each said for what they are.
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { status: 429 },
    });
    await attempt();
    expect(toast.error).toHaveBeenLastCalledWith(
      "Too many attempts. Wait and try again.",
    );
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { name: "AuthRetryableFetchError", message: "Failed to fetch" },
    });
    await attempt();
    expect(toast.error).toHaveBeenLastCalledWith(
      expect.stringMatching(/did not answer/),
    );
  });
});

describe("new password page", () => {
  it("states the length the rule wants", async () => {
    auth.getSession.mockResolvedValue({ data: { session: { user: {} } } });
    render(
      <HelmetProvider>
        <ResetPassword />
      </HelmetProvider>,
    );
    const field = await screen.findByLabelText(/^New Password/);
    expect(field).toHaveAttribute("minLength", "12");
    expect(screen.getByText("(minimum 12 characters)")).toBeInTheDocument();
  });

  it("no form states another length or sets pink on turquoise", () => {
    for (const file of [
      "src/pages/ResetPassword.tsx",
      "src/pages/Auth.tsx",
      "src/components/dashboard/ChangePasswordCard.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/minimum \d+ characters/);
      // 2.05 to 1, where 4.5 to 1 is the least a reader needs.
      expect(source, file).not.toMatch(/bg-\[#22c0d4\][^"]*text-\[#e70d69\]/);
    }
  });
});
