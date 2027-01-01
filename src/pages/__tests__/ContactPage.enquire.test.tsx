import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const ID = "ef460159-82b6-4407-bca1-467ebad44d1f";
const world = vi.hoisted(() => ({
  address: "",
  answer: { data: null, error: null } as unknown,
  sent: [] as { data: Record<string, unknown> }[],
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useSearchParams: () => [new URLSearchParams(world.address), () => {}],
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => async (message: { data: Record<string, unknown> }) => {
    world.sent.push(message);
    return { ok: true, reference: "MHC-1", acknowledged: false };
  },
}));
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

it("tells the server what a robot put in the field no person can reach", async () => {
  const { container } = open("");
  const trap = container.querySelector<HTMLInputElement>('[name="company"]')!;
  // Not drawn, so not for the eye, the keyboard, a screen reader or autofill.
  expect(trap.className).toBe("hidden");
  expect(trap.tabIndex).toBe(-1);
  expect(trap.getAttribute("aria-hidden")).toBe("true");
  for (const [label, value] of [
    ["First Name", "Alex"],
    ["Last Name", "Example"],
    ["Email Address", "alex@example.test"],
    ["Subject", "A question"],
    ["Message", "Is this test sold as a home kit?"],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const send = () =>
    fireEvent.click(screen.getByRole("button", { name: "Send Message" }));
  trap.value = "Robots Ltd";
  send();
  await waitFor(() => expect(world.sent).toHaveLength(1));
  expect(world.sent[0]!.data).toMatchObject({
    hp: "Robots Ltd",
    firstName: "Alex",
  });
});
