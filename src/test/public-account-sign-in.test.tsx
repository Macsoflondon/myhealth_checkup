import { readFileSync, readdirSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({
  auth: { user: null as object | null, isLoading: false },
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    ...auth,
    mfaStepUpRequired: false,
    refreshMfaState: () => undefined,
  }),
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => {
    throw new Error("nobody is sent anywhere");
  },
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/PageBanner", () => ({
  default: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Route } from "@/routes/auth";

const TITLE = "Member accounts are not open yet";

describe("public account sign-in, withdrawn for launch", () => {
  it("/auth is a page of its own, kept out of search results", () => {
    expect(Route.options.beforeLoad).toBeUndefined();
    expect(Route.options.component).toBeDefined();
    expect(JSON.stringify(Route.options.head!({} as never))).toContain(
      "noindex",
    );
  });

  it("an account address tells a signed-out visitor so, with no way to the admin sign-in", async () => {
    auth.user = null;
    const { container } = render(<ProtectedRoute>private</ProtectedRoute>);
    await screen.findByRole("heading", { name: TITLE });
    expect(container.textContent).not.toMatch(/private|sign in|admin/i);
    for (const link of screen.getAllByRole("link"))
      expect(link.getAttribute("href")).toMatch(
        /^\/(compare|find-test|biomarker-database)$/,
      );
  });

  it("still opens for a signed-in account, and waits while that is unknown", () => {
    auth.user = { id: "u" };
    const view = render(<ProtectedRoute>private</ProtectedRoute>);
    expect(view.container.textContent).toBe("private");
    auth.user = null;
    auth.isLoading = true;
    view.rerender(<ProtectedRoute>private</ProtectedRoute>);
    expect(view.container.textContent).toBe("");
  });

  it("no public route redirects to the admin sign-in", () => {
    const routes = readdirSync("src/routes").filter(
      (file) => file.endsWith(".tsx") && !/^(admin|control)\b/.test(file),
    );
    expect(
      routes.filter((file) =>
        readFileSync(`src/routes/${file}`, "utf8").includes("/admin/login"),
      ),
    ).toEqual([]);
  });
});
