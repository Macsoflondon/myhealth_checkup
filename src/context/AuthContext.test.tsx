import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  listener: (() => undefined) as (event: string, session: unknown) => void,
  level: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (listener: typeof auth.listener) => {
        auth.listener = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
      getSession: async () => ({ data: { session: auth.session } }),
      signOut: async () => auth.listener("SIGNED_OUT", null),
      mfa: { getAuthenticatorAssuranceLevel: auth.level },
    },
  },
}));
vi.mock("@/components/auth/MfaStepUp", () => ({
  MfaStepUp: () => <p>code screen</p>,
}));
vi.mock("@/pages/MemberAccountsPage", () => ({
  default: () => <p>accounts are not open</p>,
}));

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AuthProvider } from "./AuthContext";
import { UserPreferencesService } from "@/services/UserPreferencesService";

const mounted = vi.fn();
const Dashboard = () => {
  mounted();
  return <p>dashboard</p>;
};
const show = () =>
  render(
    <AuthProvider>
      <ProtectedRoute>
        <Dashboard />
      </ProtectedRoute>
    </AuthProvider>,
  );
const owed = { data: { currentLevel: "aal1", nextLevel: "aal2" } };
const met = { data: { currentLevel: "aal2", nextLevel: "aal2" } };

describe("the second sign-in step on member pages", () => {
  beforeEach(() => {
    auth.session = { user: { id: "u1" } };
    auth.level.mockReset();
    mounted.mockClear();
    localStorage.clear();
  });

  it("comes before the page, however slow the check is", async () => {
    let answer!: (value: unknown) => void;
    auth.level.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    await waitFor(() => expect(auth.level).toHaveBeenCalled());
    expect(mounted).not.toHaveBeenCalled();
    await act(async () => answer(owed));
    expect(screen.getByText("code screen")).toBeInTheDocument();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("comes before the page when someone signs in while it is open", async () => {
    auth.session = null;
    auth.level.mockResolvedValue(owed);
    show();
    await screen.findByText("accounts are not open");
    act(() => auth.listener("SIGNED_IN", { user: { id: "u1" } }));
    expect(await screen.findByText("code screen")).toBeInTheDocument();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("a renewed token does not take the page down", async () => {
    auth.level.mockResolvedValue(met);
    show();
    await screen.findByText("dashboard");
    auth.level.mockReturnValue(new Promise(() => undefined));
    act(() => auth.listener("TOKEN_REFRESHED", { user: { id: "u1" } }));
    expect(screen.getByText("dashboard")).toBeInTheDocument();
  });

  it("a check that fails still lets the page open", async () => {
    auth.level.mockRejectedValue(new Error("down"));
    show();
    expect(await screen.findByText("dashboard")).toBeInTheDocument();
  });

  it("signing out removes what this browser kept for the account", async () => {
    auth.level.mockResolvedValue(met);
    show();
    await screen.findByText("dashboard");
    UserPreferencesService.setFavoriteOrder("u1", ["a"]);
    UserPreferencesService.setOrderSort("u1", ["b"]);
    UserPreferencesService.setFavoriteOrder("someone-else", ["c"]);
    UserPreferencesService.setTheme("dark");
    act(() => auth.listener("SIGNED_OUT", null));
    expect(Object.keys(localStorage).sort()).toEqual([
      "myhealthcheckup-favorite-order-someone-else",
      "myhealthcheckup-theme",
    ]);
  });
});
