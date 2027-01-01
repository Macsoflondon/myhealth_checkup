import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const ID = "ef460159-82b6-4407-bca1-467ebad44d1f";
const world = vi.hoisted(() => ({
  address: "",
  answer: { data: null, error: null } as unknown,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useSearchParams: () => [new URLSearchParams(world.address), () => {}],
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/contact/contact.functions", () => ({
  submitContactMessage: vi.fn(),
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: () => null }));
const stub = queryStub(() => world.answer);
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => stub.from(table) },
}));
import ContactPage from "../ContactPage";

const open = (address: string) => {
  world.address = address;
  stub.queries.length = 0;
  return render(
    <HelmetProvider>
      <ContactPage />
    </HelmetProvider>,
  );
};
const subject = () => screen.getByLabelText<HTMLInputElement>("Subject").value;

it("names the test the visitor came to ask about", async () => {
  world.answer = {
    data: { test_name: "Iron Profile", provider_id: "randox" },
    error: null,
  };
  open(`test=${ID}`);
  await waitFor(() =>
    expect(subject()).toBe("Iron Profile from Randox Health"),
  );
});

it("leaves the subject empty for a test we do not list, and asks nothing for rubbish", async () => {
  world.answer = { data: null, error: null };
  const page = open(`test=${ID}`);
  await Promise.resolve();
  expect(subject()).toBe("");
  page.unmount();
  open("test=<script>");
  expect(stub.queries).toHaveLength(0);
});
