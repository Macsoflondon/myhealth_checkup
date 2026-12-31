/** What Crux Control's door does when a check fails, and between sessions. */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  user: { id: "admin-1" } as { id: string } | null,
  role: { data: { role: "admin" } as unknown, error: null as unknown },
  roleReads: 0,
  aal: "aal2",
  factors: {
    data: { totp: [{ status: "verified" }] } as unknown,
    error: null as unknown,
  },
  listeners: [] as ((event: string) => void)[],
  navigate: vi.fn(),
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: world.user, isLoading: false }),
}));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => world.navigate }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => {
          world.roleReads++;
          return world.role;
        },
      };
      return query;
    },
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t" } } }),
      signOut: vi.fn(),
      refreshSession: async () => ({ data: { session: null } }),
      onAuthStateChange: (listener: (event: string) => void) => {
        world.listeners.push(listener);
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
      mfa: {
        listFactors: async () => world.factors,
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: world.aal },
          error: null,
        }),
      },
    },
  },
}));

import { AdminRoute } from "./AdminRoute";

const verify = vi.fn<() => Promise<Response>>();
const answer =
  (body: object, status = 200) =>
  async () =>
    Response.json(body, { status });
const admin = (mfaVerified: boolean) => ({
  isAdmin: true,
  hasMFA: true,
  mfaVerified,
  requiresMFA: true,
  userId: "admin-1",
  message: "",
});
const emit = (event: string) =>
  act(() => world.listeners.forEach((listener) => listener(event)));
const open = () =>
  render(
    <AdminRoute>
      <p>Crux Control</p>
    </AdminRoute>,
  );

beforeEach(() => {
  world.listeners.forEach((listener) => listener("SIGNED_OUT"));
  world.user = { id: "admin-1" };
  world.role = { data: { role: "admin" }, error: null };
  world.factors = { data: { totp: [{ status: "verified" }] }, error: null };
  world.aal = "aal2";
  world.roleReads = 0;
  world.navigate.mockReset();
  verify.mockReset();
  vi.stubGlobal("fetch", verify);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a session", () => {
  it("is asked once, and asked again after signing out and in", async () => {
    verify.mockImplementation(answer(admin(true)));
    const first = open();
    expect(await screen.findByText("Crux Control")).toBeInTheDocument();
    first.unmount();
    open().unmount();
    expect(verify).toHaveBeenCalledTimes(1);

    // The same account, signed in with the password alone, inside five minutes.
    emit("SIGNED_OUT");
    emit("SIGNED_IN");
    world.aal = "aal1";
    verify.mockImplementation(answer(admin(false)));
    open();
    expect(await screen.findByText("Verify your identity")).toBeInTheDocument();
    expect(screen.queryByText("Crux Control")).toBeNull();
    expect(verify).toHaveBeenCalledTimes(2);
    expect(world.roleReads).toBe(2);
  });

  it("never lends its answer to another account", async () => {
    verify.mockImplementation(answer(admin(true)));
    const view = open();
    expect(await screen.findByText("Crux Control")).toBeInTheDocument();
    world.user = { id: "member-2" };
    world.role = { data: null, error: null };
    verify.mockImplementation(answer({ ...admin(false), isAdmin: false }));
    view.rerender(
      <AdminRoute>
        <p>Crux Control</p>
      </AdminRoute>,
    );
    expect(screen.queryByText("Crux Control")).toBeNull();
    await waitFor(() => expect(world.navigate).toHaveBeenCalledWith("/"));
  });
});

describe("a check that failed", () => {
  it("says so and can be repeated, and is never read as a refusal", async () => {
    verify.mockRejectedValue(new TypeError("Failed to fetch"));
    open();
    expect(
      await screen.findByText("Your access could not be checked"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Access Denied")).toBeNull();
    expect(screen.queryByText(/Failed to fetch/)).toBeNull();

    verify.mockImplementation(answer(admin(true)));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Crux Control")).toBeInTheDocument();
  });

  it("a 500 is not an answer, whatever its body says, and is not kept", async () => {
    // What the function sent with a 500 until 31/12/2026.
    verify.mockImplementation(
      answer({ ...admin(false), isAdmin: false, error: "x" }, 500),
    );
    const view = open();
    // The client's own check stands in, and the database still enforces it.
    expect(await screen.findByText("Crux Control")).toBeInTheDocument();
    view.unmount();
    open();
    await waitFor(() => expect(verify).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Crux Control")).toBeInTheDocument();
  });

  it("when the client's own check fails too, says so", async () => {
    verify.mockImplementation(answer({ error: "x" }, 500));
    world.factors = { data: null, error: new Error("down") };
    open();
    expect(
      await screen.findByText("Your access could not be checked"),
    ).toBeInTheDocument();
  });

  it("a role that cannot be read keeps the admin here, with a way on", async () => {
    verify.mockImplementation(answer(admin(true)));
    world.role = { data: null, error: { message: "timeout" } };
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(world.roleReads).toBe(2));
    expect(world.navigate).not.toHaveBeenCalled();
    world.role = { data: { role: "admin" }, error: null };
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Crux Control")).toBeInTheDocument();
  });
});

it("an account with no admin role is sent away", async () => {
  world.role = { data: null, error: null };
  verify.mockImplementation(answer({ ...admin(false), isAdmin: false }));
  open();
  await waitFor(() => expect(world.navigate).toHaveBeenCalledWith("/"));
  expect(screen.queryByText("Crux Control")).toBeNull();
});
