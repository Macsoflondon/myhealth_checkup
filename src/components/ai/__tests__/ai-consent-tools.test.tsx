import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { AI_CONSENT_REASON, endAiConsent } from "@/lib/ai/ai-consent";
import { ChatPanel } from "@/components/assistant/site-assistant-panel";
import { StoredBiomarkerAnalysis } from "@/components/dashboard/StoredBiomarkerAnalysis";
import { TestFinderQuiz } from "@/components/testFinder/TestFinderQuiz";
import BloodTestAnalysisPage from "@/pages/BloodTestAnalysisPage";
import { TestProviders } from "@/test/test-providers";
import HiddenGapDetector from "../HiddenGapDetector";
import RecommendationEngine from "../RecommendationEngine";

/** Every request of the page: a function call or a fetch. */
const sent = vi.hoisted(() => vi.fn());
const member = vi.hoisted(() => ({ id: "member" }));
vi.mock("@/integrations/supabase/client", () => {
  const query: Record<string, unknown> = {};
  for (const step of ["select", "order", "range", "in", "eq", "limit"])
    query[step] = () => query;
  query["then"] = (resolve: (value: unknown) => unknown) =>
    resolve({
      data: [
        {
          id: "tsh",
          biomarker_name: "TSH",
          biomarker_code: "TSH",
          category: "Thyroid",
          unit_of_measurement: "mU/L",
          synonyms: [],
        },
      ],
      error: null,
    });
  return {
    supabase: {
      functions: { invoke: sent },
      from: () => query,
      auth: {
        getUser: () => Promise.resolve({ data: { user: member } }),
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: () => undefined } },
        }),
      },
    },
  };
});
vi.mock("@/api/supabase/healthData.api", () => ({
  healthDataApi: {
    getBiomarkerReadings: () =>
      Promise.resolve({
        data: [
          {
            id: "r1",
            biomarker_name: "TSH",
            value: 2,
            unit: "mU/L",
            recorded_at: "2026-12-01T00:00:00Z",
          },
        ],
        error: null,
      }),
  },
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: member }) }));
vi.mock("motion/react", () => ({
  motion: {
    div: ({
      children,
      className,
    }: {
      children?: ReactNode;
      className?: string;
    }) => <div className={className}>{children}</div>,
  },
  AnimatePresence: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("@/lib/funnelTracking", () => ({ trackFunnelEvent: vi.fn() }));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/x">{children}</a>,
}));

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

interface ToolCase {
  name: string;
  ui: ReactNode;
  /** Fills the tool in, up to the moment it could be sent. */
  fill: () => void | Promise<void>;
  send: string | RegExp;
  company: RegExp;
}

const TOOLS: ToolCase[] = [
  {
    name: "test finder",
    ui: <TestFinderQuiz />,
    fill: () => {
      for (const answer of ["Male", "Bowel", "Routine check, no symptoms"])
        fireEvent.click(screen.getByText(answer));
    },
    send: /See Results/,
    company: /Claude, made by Anthropic/,
  },
  {
    name: "recommendation form",
    ui: <RecommendationEngine />,
    fill: () => {
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "always tired" },
      });
    },
    send: "Get Wellness Recommendations",
    company: /Claude, made by Anthropic/,
  },
  {
    name: "hidden gap detector",
    ui: <HiddenGapDetector />,
    fill: () => {
      type("Age", "42");
      type("Gender", "female");
    },
    send: "Show my gaps",
    company: /Claude, made by Anthropic/,
  },
  {
    name: "site assistant",
    ui: <ChatPanel onClose={vi.fn()} />,
    fill: () => {
      fireEvent.change(screen.getByPlaceholderText("Ask a question"), {
        target: { value: "Cheapest ferritin test?" },
      });
    },
    send: "Submit",
    company: /Claude, made by Anthropic/,
  },
  {
    name: "blood test analysis",
    ui: (
      <HelmetProvider>
        <BloodTestAnalysisPage />
      </HelmetProvider>
    ),
    fill: async () => {
      const combobox = () =>
        screen.findByRole("combobox", { name: /biomarker 1/i });
      fireEvent.click(await combobox());
      fireEvent.click(await screen.findByText("TSH"));
      type("Value for TSH", "2");
    },
    send: "Analyse My Results",
    company: /Gemini, made by Google/,
  },
  {
    name: "stored biomarker analysis",
    ui: <StoredBiomarkerAnalysis />,
    fill: async () => {
      fireEvent.click(await screen.findByText("Select all"));
    },
    send: /Analyse Selected Biomarkers/,
    company: /Gemini, made by Google/,
  },
];

const box = () => screen.getByRole("checkbox", { name: /^I agree that you/ });
const show = async (tool: ToolCase) => {
  render(<TestProviders>{tool.ui}</TestProviders>);
  await tool.fill();
  return screen.getByRole("button", { name: tool.send });
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn();
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.localStorage.clear();
  // A failed answer leaves the form in place, so a second send can be tried.
  sent.mockReset().mockResolvedValue({ data: null, error: new Error("no") });
  vi.stubGlobal(
    "fetch",
    vi.fn((...args: unknown[]) => {
      sent(...args);
      return Promise.resolve(Response.json({ error: "No." }, { status: 503 }));
    }),
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  endAiConsent();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(TOOLS)("$name", (tool) => {
  it("sends nothing until the box is ticked, then once, then nothing again", async () => {
    const button = await show(tool);
    expect(box()).not.toBeChecked();
    fireEvent.click(button);
    fireEvent.click(button);
    if (button.closest("form")) fireEvent.submit(button.closest("form")!);
    await Promise.resolve();
    expect(sent).not.toHaveBeenCalled();

    fireEvent.click(box());
    fireEvent.click(button);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));

    // The form is back after the failed answer. A retry needs the box too.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: tool.send }),
      ).not.toHaveAttribute("aria-disabled"),
    );
    fireEvent.click(box());
    // The chat empties its input once a question has gone.
    if (tool.name === "site assistant") await tool.fill();
    fireEvent.click(screen.getByRole("button", { name: tool.send }));
    await Promise.resolve();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("says what is sent, to whom, how to stop, and why the button waits", async () => {
    const button = await show(tool);
    const agreement = box();
    expect(agreement).toHaveAccessibleName(tool.company);
    expect(agreement).toHaveAccessibleName(
      /through Lovable\. This can include information about my health\.$/,
    );
    expect(agreement).toHaveAccessibleDescription(
      /Please do not type your name, contact details .* To stop, untick the box or leave the page\./,
    );
    const link = screen.getByRole("link", { name: /How we use AI/ });
    expect(link).toHaveAttribute("href", "/privacy-policy#ai-tools");
    expect(link).toHaveAttribute("target", "_blank");

    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAccessibleDescription(AI_CONSENT_REASON);
    const reason = screen.getByText(AI_CONSENT_REASON);
    expect(reason.closest('[role="status"]')).not.toBeNull();
    // A stopped send puts new words in the live region, so they are read out.
    fireEvent.click(button);
    expect(reason).not.toBeInTheDocument();
    expect(screen.getByText(AI_CONSENT_REASON)).toBeVisible();

    fireEvent.click(agreement);
    expect(screen.queryByText(AI_CONSENT_REASON)).toBeNull();
    expect(button).not.toHaveAttribute("aria-disabled");
  });

  it("works from the keyboard, box before button, and keeps nothing", async () => {
    const keys = userEvent.setup();
    const write = vi.spyOn(Storage.prototype, "setItem");
    const button = await show(tool);
    expect(
      box().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    box().focus();
    for (let n = 0; n < 12 && document.activeElement !== button; n++)
      await keys.tab();
    expect(button).toHaveFocus();
    await keys.keyboard("{Enter}");
    expect(sent).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
    box().focus();
    await keys.keyboard(" ");
    expect(box()).toBeChecked();
    await keys.keyboard(" ");
    expect(box()).not.toBeChecked();
    expect(write).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
  });
});

describe("the gap detector's form", () => {
  it("stops a press of Enter and a submit from code", async () => {
    const keys = userEvent.setup();
    await show(TOOLS[2]!);
    await keys.type(screen.getByLabelText("Age"), "{Enter}");
    screen.getByLabelText<HTMLInputElement>("Age").form!.requestSubmit();
    expect(sent).not.toHaveBeenCalled();
    fireEvent.click(box());
    await keys.type(screen.getByLabelText("Age"), "{Enter}");
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  });
});

describe("the site assistant", () => {
  const words = () =>
    screen.getByPlaceholderText<HTMLTextAreaElement>("Ask a question");

  it("keeps a question that Enter could not send, then sends it", async () => {
    const keys = userEvent.setup();
    render(<ChatPanel onClose={vi.fn()} />);
    // Nobody can ask before they tick, so the box has the first focus.
    expect(box()).toHaveFocus();
    await keys.type(words(), "Cheapest ferritin test?{Enter}");
    words().form!.requestSubmit();
    await Promise.resolve();
    expect(sent).not.toHaveBeenCalled();
    expect(words()).toHaveValue("Cheapest ferritin test?");
    await keys.click(box());
    await keys.type(words(), "{Enter}");
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(String(sent.mock.calls[0]?.[0])).toBe("/api/public/assistant");
  });

  it("stops a suggested question until the box is ticked", async () => {
    render(<ChatPanel onClose={vi.fn()} />);
    const chip = screen.getByRole("button", { name: "How do you rank tests?" });
    expect(chip).toHaveAccessibleDescription(AI_CONSENT_REASON);
    fireEvent.click(chip);
    await Promise.resolve();
    expect(sent).not.toHaveBeenCalled();
    fireEvent.click(box());
    fireEvent.click(chip);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  });

  it("sends nothing by itself when it opens on a kept chat", async () => {
    window.localStorage.setItem(
      "mhc-assistant-messages",
      JSON.stringify([
        { id: "u", role: "user", parts: [{ type: "text", text: "Ferritin?" }] },
      ]),
    );
    render(<ChatPanel onClose={vi.fn()} />);
    expect(await screen.findByText("Ferritin?")).toBeVisible();
    expect(box()).not.toBeChecked();
    expect(sent).not.toHaveBeenCalled();
  });

  it("still shows urgent advice beside a question it did not send", async () => {
    const keys = userEvent.setup();
    render(<ChatPanel onClose={vi.fn()} />);
    await keys.type(words(), "I have crushing chest pain{Enter}");
    expect(await screen.findByText(/call 999/)).toBeVisible();
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("one agreement", () => {
  it("covers each tool on the page that sends to the same company", async () => {
    render(
      <TestProviders>
        <HiddenGapDetector />
        <ChatPanel onClose={vi.fn()} />
        <StoredBiomarkerAnalysis />
      </TestProviders>,
    );
    await screen.findByText("Select all");
    const claude = screen.getAllByRole("checkbox", { name: /Claude/ });
    expect(claude).toHaveLength(2);
    fireEvent.click(claude[0]!);
    for (const each of claude) expect(each).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Gemini/ })).not.toBeChecked();
  });

  it("says we save nothing only where that is true", async () => {
    render(
      <TestProviders>
        <HiddenGapDetector />
        <StoredBiomarkerAnalysis />
      </TestProviders>,
    );
    await screen.findByText("Select all");
    const saved = /We do not save what you type on our servers/;
    expect(
      screen.getByRole("checkbox", { name: /Claude/ }),
    ).toHaveAccessibleDescription(saved);
    expect(
      screen.getByRole("checkbox", { name: /Gemini/ }),
    ).not.toHaveAccessibleDescription(saved);
  });
});
