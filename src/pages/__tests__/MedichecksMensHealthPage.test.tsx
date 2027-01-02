import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const answer = vi.hoisted(() => ({
  current: { data: null as unknown, error: null as unknown },
}));
vi.mock("@/layouts/MainLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/sections/QuizCTABanner", () => ({
  default: () => null,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: queryStub(() => answer.current).from },
}));

import MedichecksMensHealthPage from "@/pages/MedichecksMensHealthPage";
import { TestProviders } from "@/test/test-providers";

describe("the Medichecks men's health page", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("says so when the tests could not be read, never that there are none", async () => {
    answer.current = { data: null, error: { message: "down" } };
    render(<MedichecksMensHealthPage />, { wrapper: TestProviders });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We could not load these tests just now.",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b0 (?:tests|products)/i);
  });
});
