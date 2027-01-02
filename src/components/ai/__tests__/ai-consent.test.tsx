// No AI tool may send health details before the visitor ticks the box. Until
// 02/01/2027 every tool sent them after a notice alone.
import "@testing-library/jest-dom/vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "@/components/assistant/site-assistant-panel";
import { BiomarkerInputForm } from "@/components/analysis/BiomarkerInputForm";
import RecommendationEngine from "@/components/ai/RecommendationEngine";
import { TestProviders } from "@/test/test-providers";

const spies = vi.hoisted(() => ({
  invoke: vi.fn(),
  sendMessage: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: [],
    status: "ready",
    sendMessage: spies.sendMessage,
    stop: vi.fn(),
    setMessages: vi.fn(),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: spies.invoke },
    auth: {
      getUser: () => Promise.resolve({ data: { user: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
  },
}));
vi.mock("@/hooks/useBiomarkersLibrary", () => ({
  useBiomarkersLibrary: () => ({
    searchBiomarkers: () => [],
    getBiomarkerInfo: () => undefined,
  }),
}));

const box = () => screen.getByRole("checkbox", { name: /I agree/ });

describe("consent to send health details to an AI service", () => {
  beforeEach(() => {
    spies.invoke.mockReset();
    spies.invoke.mockResolvedValue({ data: null, error: new Error("stop") });
    spies.sendMessage.mockReset();
    Element.prototype.scrollIntoView ??= vi.fn();
  });

  it("is asked before the site assistant sends a question", async () => {
    render(<ChatPanel onClose={vi.fn()} />, { wrapper: TestProviders });
    expect(box()).not.toBeChecked();
    const suggestion = screen.getByRole("button", {
      name: "Which tests include ferritin?",
    });
    await userEvent.click(suggestion);
    await userEvent.type(
      screen.getByPlaceholderText("Ask a question"),
      "hi{Enter}",
    );
    expect(spies.sendMessage).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("tick the box first");

    await userEvent.click(box());
    await userEvent.click(suggestion);
    expect(spies.sendMessage).toHaveBeenCalledWith({
      text: "Which tests include ferritin?",
    });

    // A new conversation withdraws it.
    await userEvent.click(
      screen.getByRole("button", { name: "New conversation" }),
    );
    expect(box()).not.toBeChecked();
  });

  it("is asked before the test suggestions are made", async () => {
    render(<RecommendationEngine />, { wrapper: TestProviders });
    fireEvent.change(screen.getByPlaceholderText(/Describe your wellness/), {
      target: { value: "I feel tired" },
    });
    const send = screen.getByRole("button", { name: /Get Wellness/ });
    await userEvent.click(send);
    expect(spies.invoke).not.toHaveBeenCalled();
    await userEvent.click(box());
    await userEvent.click(send);
    expect(spies.invoke).toHaveBeenCalledTimes(1);
  });

  it("names Google before blood test readings are sent", async () => {
    const onSubmit = vi.fn();
    render(<BiomarkerInputForm onSubmit={onSubmit} isLoading={false} />);
    await userEvent.click(screen.getByText(/Full Blood Count/));
    for (const field of screen.getAllByPlaceholderText(/value|0/i))
      fireEvent.change(field, { target: { value: "5" } });
    const send = screen.getByRole("button", { name: "Analyse My Results" });
    await userEvent.click(send);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(box()).toHaveAccessibleName(/Gemini, made by Google/);
    await userEvent.click(box());
    await userEvent.click(send);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("is checked in every component that calls an AI function", () => {
    const callers = execFileSync("git", ["ls-files", "src"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(
        (file) =>
          /^src\/(?:components|pages)\/.*(?<!\.test)\.tsx$/.test(file) &&
          /detectGaps,|"(?:ai-human-context|blood-test-analysis)",|\/api\/public\/assistant"/.test(
            readFileSync(file, "utf8"),
          ),
      );
    expect(callers.length).toBeGreaterThanOrEqual(5);
    expect(
      callers.filter((file) => {
        // This page sends only what BiomarkerInputForm hands it.
        if (file === "src/pages/BloodTestAnalysisPage.tsx") return false;
        return !readFileSync(file, "utf8").includes("aiConsent.granted()");
      }),
    ).toEqual([]);
  });
});
