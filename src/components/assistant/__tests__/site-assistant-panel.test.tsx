import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TestProviders } from "@/test/test-providers";
import { ChatPanel } from "../site-assistant-panel";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    hash,
    children,
  }: {
    to: string;
    hash?: string;
    children: ReactNode;
  }) => <a href={hash ? `${to}#${hash}` : to}>{children}</a>,
}));
const chat = vi.hoisted(() => ({ messages: [] as unknown[] }));
vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: chat.messages,
    status: "ready",
    sendMessage: vi.fn(),
    stop: vi.fn(),
    setMessages: vi.fn(),
  }),
}));

const open = (messages: unknown[]) => {
  chat.messages = messages;
  Element.prototype.scrollIntoView ??= vi.fn();
  return render(<ChatPanel onClose={vi.fn()} />, { wrapper: TestProviders });
};
const user = (text: string) => ({
  id: text,
  role: "user",
  parts: [{ type: "text", text }],
});

describe("ChatPanel", () => {
  it("says before the first question who gets the words", async () => {
    open([]);
    expect(
      await screen.findByText(/Claude, made\s+by Anthropic/),
    ).toHaveTextContent(
      /do not type your name, contact details or health details/,
    );
    expect(screen.getByRole("link", { name: "How we use AI" })).toHaveAttribute(
      "href",
      "/privacy-policy#ai-tools",
    );
  });

  it("shows urgent advice at once, without waiting for a reply", async () => {
    open([user("I have crushing chest pain"), user("Cheapest ferritin test?")]);
    expect(await screen.findAllByText("Please read this first.")).toHaveLength(
      1,
    );
    expect(screen.getByText(/call 999/)).toBeInTheDocument();
    // The page translator must never pick up a visitor's words.
    expect(
      screen
        .getByText("I have crushing chest pain")
        .closest('[data-no-translate="true"]'),
    ).not.toBeNull();
  });

  it("lists what a search found with a link, the price and what it covers", async () => {
    open([
      user("ferritin"),
      {
        id: "a",
        role: "assistant",
        parts: [
          {
            type: "tool-search_tests",
            toolCallId: "t",
            state: "output-available",
            input: { query: "ferritin" },
            output: {
              tests: [
                {
                  name: "Ferritin Blood Test",
                  provider: "Clinilabs",
                  page: "/provider/clinilabs/tests/1",
                  prices: [{ way: "Clinic blood draw", price: "From £75.00" }],
                },
                { name: "No price" },
              ],
            },
          },
        ],
      },
    ]);
    await userEvent.click(
      await screen.findByRole("button", { name: /Searched the catalogue/ }),
    );
    expect(
      await screen.findByRole("link", { name: "Ferritin Blood Test" }),
    ).toHaveAttribute("href", "/provider/clinilabs/tests/1");
    expect(screen.getByText("From £75.00")).toBeInTheDocument();
    expect(screen.getByText("Clinic blood draw")).toBeInTheDocument();
    expect(screen.queryByText("No price")).toBeNull();
  });
});
