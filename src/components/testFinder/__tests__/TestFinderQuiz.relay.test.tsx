import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TestFinderQuiz } from "../TestFinderQuiz";
import { TestProviders } from "@/test/test-providers";

// Mock motion to avoid animation issues in tests
vi.mock("motion/react", () => ({
  motion: {
    div: ({ children, ...props }: MotionProps) => (
      <div {...filterDomProps(props)}>{children}</div>
    ),
  },
  AnimatePresence: ({ children }: MotionProps) => <>{children}</>,
}));

type MotionProps = Record<string, unknown> & { children?: ReactNode };

function filterDomProps(props: Record<string, unknown>) {
  const {
    initial,
    animate,
    exit,
    transition,
    custom,
    whileHover,
    whileTap,
    variants,
    ...rest
  } = props;
  return rest;
}

// Mock supabase
const mockInvoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: { user: { id: "test-user" } } } }),
    },
  },
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

describe("TestFinderQuiz — Medichecks Decision Tree", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it("renders gender question as the first step", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    expect(
      screen.getByText("How would you describe your gender?"),
    ).toBeInTheDocument();
    expect(screen.getByText("Male")).toBeInTheDocument();
    expect(screen.getByText("Female")).toBeInTheDocument();
    expect(screen.getByText("Neither")).toBeInTheDocument();
    expect(screen.getByText("Prefer not to say")).toBeInTheDocument();
  });

  it("shows progress bar starting at 19%", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    expect(screen.getByText("19%")).toBeInTheDocument();
  });

  it("navigates Male → health concerns when Male is selected", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    expect(
      screen.getByText("Do you have any health concerns or areas of interest?"),
    ).toBeInTheDocument();
    expect(screen.getByText("Hormones")).toBeInTheDocument();
    expect(screen.getByText("Thyroid")).toBeInTheDocument();
    expect(screen.getByText("Prostate")).toBeInTheDocument();
  });

  it("navigates Female → health concerns when Female is selected", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Female"));
    expect(
      screen.getByText("Do you have any health concerns or areas of interest?"),
    ).toBeInTheDocument();
    expect(screen.getByText("Hormones")).toBeInTheDocument();
    expect(screen.getByText("Thyroid")).toBeInTheDocument();
    // No Prostate for females
    expect(screen.queryByText("Prostate")).not.toBeInTheDocument();
  });

  it("shows contact fallback for Neither/Prefer not to say", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Neither"));
    expect(
      screen.getByText(/direct you to the correct test/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Contact us")).toBeInTheDocument();
  });

  it("navigates back correctly", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    expect(
      screen.getByText("Do you have any health concerns or areas of interest?"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Back"));
    expect(
      screen.getByText("How would you describe your gender?"),
    ).toBeInTheDocument();
  });

  it("progresses through Male → Thyroid → No → symptoms branch", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Thyroid"));
    expect(
      screen.getByText("Have you been diagnosed with a thyroid condition?"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("No"));
    expect(
      screen.getByText("Are you experiencing any of the following symptoms?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Weight gain, fatigue, low mood/),
    ).toBeInTheDocument();
  });

  it("shows Additional context step on terminal node before AI handover", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Bowel"));
    fireEvent.click(screen.getByText("Routine check, no symptoms"));

    // Should show the Additional context step
    expect(screen.getByText("Additional context")).toBeInTheDocument();
    expect(
      screen.getByText(/What would you like us to know/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /See Results/ }),
    ).toBeInTheDocument();
  });

  it("sends nothing until the visitor ticks the consent box", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Bowel"));
    fireEvent.click(screen.getByText("Routine check, no symptoms"));
    const box = screen.getByRole("checkbox", {
      name: /including any health details, to an AI service/,
    });
    expect(box).not.toBeChecked();
    const results = screen.getByRole("button", { name: /See Results/ });
    fireEvent.click(results);
    expect(screen.getByRole("alert")).toHaveTextContent("tick the box first");
    fireEvent.click(box);
    fireEvent.click(box);
    fireEvent.click(results);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("calls ai-human-context with path and user context on See Results", async () => {
    mockInvoke.mockResolvedValue({
      data: {
        medicalDisclaimer: "Disclaimer",
        analysis: "Analysis",
        recommendedTests: [
          {
            testName: "Thyroid Function",
            provider: "Medichecks",
            providerId: "mc",
            price: 39,
            reason: "Thyroid check",
            category: "Thyroid",
            urgency: "high",
            confidence: 92,
          },
        ],
        generalGuidance: "Guidance",
        whenToSeeDoctor: "See GP if symptoms persist",
        hasRecommendations: true,
      },
      error: null,
    });

    render(<TestFinderQuiz />, { wrapper: TestProviders });

    // Navigate: Male → Thyroid → No → "Weight gain, fatigue..."
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Thyroid"));
    fireEvent.click(screen.getByText("No"));
    fireEvent.click(
      screen.getByText(/Weight gain, fatigue, low mood, sensitivity to cold/),
    );

    // Should show Additional context step
    expect(screen.getByText("Additional context")).toBeInTheDocument();

    // Type in specific concerns
    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, {
      target: { value: "I have been feeling very cold and tired for 6 months" },
    });

    // Click See Results
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    fireEvent.click(screen.getByRole("button", { name: /See Results/ }));

    // Should show analysing state
    await waitFor(() => {
      expect(screen.getByText(/Finding your tests/)).toBeInTheDocument();
    });

    // Verify call to ai-human-context with combined path and user context
    expect(mockInvoke).toHaveBeenCalledWith("ai-human-context", {
      body: {
        query_text:
          "Path: Male \u2192 Thyroid \u2192 No \u2192 Weight gain, fatigue, low mood, sensitivity to cold | User Context: I have been feeling very cold and tired for 6 months",
        gender: "male",
        age: null,
        method_preference: null,
      },
      // Beside the database, wherever the visitor is.
      region: "eu-west-2",
    });

    // Wait for results
    await waitFor(() => {
      expect(screen.getByText("Your personalised results")).toBeInTheDocument();
    });
    expect(await screen.findByText("Thyroid Function")).toBeInTheDocument();
  });

  it("asks why before the context step on a general health check", async () => {
    mockInvoke.mockResolvedValue({ data: null, error: new Error("stop") });
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Female"));
    fireEvent.click(screen.getByText("General health check"));

    expect(
      screen.getByText("What is the main reason for your health check?"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Additional context")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("I feel tired or low on energy"));
    expect(
      screen.getByText(
        "Add as much information as you can to get a better result.",
      ),
    ).toBeInTheDocument();

    const textarea = screen.getByRole("textbox");
    // The notice about the AI service belongs to the input for screen readers.
    expect(textarea).toHaveAccessibleDescription(
      /AI service \(Claude, made by Anthropic\).*Please do not type your name/,
    );
    expect(textarea).toHaveAttribute("maxlength", "2000");
    fireEvent.change(textarea, { target: { value: "x".repeat(2_000) } });
    expect(
      screen.getByText(/2,000 of 2,000 characters used/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    fireEvent.click(screen.getByRole("button", { name: /See Results/ }));

    await waitFor(() => expect(mockInvoke).toHaveBeenCalled());
    const body = mockInvoke.mock.calls[0]?.[1]?.body as { query_text: string };
    expect(body.query_text.length).toBeLessThanOrEqual(2_400);
    expect(body.query_text.endsWith("x".repeat(2_000))).toBe(true);
    expect(body.query_text).toContain(
      "Path: Female \u2192 General health check \u2192 I feel tired or low on energy | User Context: x",
    );
  });

  it("calls ai-human-context with path only when textarea is empty", async () => {
    mockInvoke.mockResolvedValue({
      data: {
        medicalDisclaimer: "Disclaimer",
        analysis: "Bowel analysis",
        recommendedTests: [
          {
            testName: "qFIT Test",
            provider: "Medichecks",
            providerId: "mc",
            price: 49,
            reason: "Bowel screening",
            category: "Bowel",
            urgency: "medium",
            confidence: 88,
          },
        ],
        generalGuidance: "Guidance",
        whenToSeeDoctor: "See GP",
        hasRecommendations: true,
      },
      error: null,
    });

    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Bowel"));
    expect(screen.queryByText("Additional context")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Routine check, no symptoms"));

    // Context step appears
    expect(screen.getByText("Additional context")).toBeInTheDocument();

    // Click See Results without typing anything
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    fireEvent.click(screen.getByRole("button", { name: /See Results/ }));

    await waitFor(() => {
      expect(screen.getByText(/Finding your tests/)).toBeInTheDocument();
    });

    expect(mockInvoke).toHaveBeenCalledWith("ai-human-context", {
      body: {
        query_text: "Path: Male \u2192 Bowel \u2192 Routine check, no symptoms",
        gender: "male",
        age: null,
        method_preference: null,
      },
      // Beside the database, wherever the visitor is.
      region: "eu-west-2",
    });
  });

  it.each([
    ["Male", "Bowel", "I have seen blood in my poo"],
    ["Male", "Prostate", "Prostate cancer runs in my family"],
    ["Female", "Skin", "Hair thinning or hair loss"],
    ["Female", "Weight management", "I find it hard to lose weight"],
  ])(
    "asks a follow-up for %s \u2192 %s and sends the answer",
    async (sex, topic, answer) => {
      mockInvoke.mockResolvedValue({ data: null, error: new Error("stop") });
      render(<TestFinderQuiz />, { wrapper: TestProviders });
      fireEvent.click(screen.getByText(sex));
      fireEvent.click(screen.getByText(topic));
      expect(screen.queryByText("Additional context")).not.toBeInTheDocument();
      fireEvent.click(screen.getByText(answer));
      fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
      fireEvent.click(screen.getByRole("button", { name: /See Results/ }));
      await waitFor(() => expect(mockInvoke).toHaveBeenCalled());
      const body = mockInvoke.mock.calls[0]?.[1]?.body as {
        query_text: string;
      };
      expect(body.query_text).toBe(
        `Path: ${sex} \u2192 ${topic} \u2192 ${answer}`,
      );
    },
  );

  it("allows going back from Additional context step", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Bowel"));
    fireEvent.click(screen.getByText("Routine check, no symptoms"));

    // Context step
    expect(screen.getByText("Additional context")).toBeInTheDocument();

    // Click Back
    fireEvent.click(screen.getByText("Back"));

    // Should be back at the bowel follow-up question
    expect(
      screen.getByText("What is the main reason for your bowel check?"),
    ).toBeInTheDocument();
  });

  it("shows error toast on API failure and returns from loading", async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: new Error("Network error"),
    });
    const { toast } = await import("sonner");

    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText(/General health check/));
    fireEvent.click(screen.getByText("Routine check-up, no symptoms"));

    // Context step appears, click See Results
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    fireEvent.click(screen.getByRole("button", { name: /See Results/ }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Unable to generate recommendations. Please try again.",
      );
    });
  });

  it("allows retaking the quiz after results", async () => {
    mockInvoke.mockResolvedValue({
      data: {
        medicalDisclaimer: "D",
        analysis: "A",
        recommendedTests: [],
        generalGuidance: "G",
        whenToSeeDoctor: "S",
        hasRecommendations: false,
      },
      error: null,
    });

    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Prostate"));
    fireEvent.click(screen.getByText("Routine check, no symptoms"));

    // Context step
    fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
    fireEvent.click(screen.getByRole("button", { name: /See Results/ }));

    await waitFor(() => {
      expect(screen.getByText("Your personalised results")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Retake quiz"));
    expect(
      screen.getByText("How would you describe your gender?"),
    ).toBeInTheDocument();
  });

  it("navigates Female → Hormones → menopause branch correctly", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Female"));
    fireEvent.click(screen.getByText("Hormones"));
    expect(
      screen.getByText("Which of these most applies to you?"),
    ).toBeInTheDocument();
    expect(screen.getByText(/menopause/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/menopause/i));
    expect(screen.getByText("I am taking HRT")).toBeInTheDocument();
  });

  it("increments progress by ~10% per step", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    expect(screen.getByText("19%")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Male"));
    expect(screen.getByText("29%")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Thyroid"));
    expect(screen.getByText("39%")).toBeInTheDocument();

    fireEvent.click(screen.getByText("No"));
    expect(screen.getByText("49%")).toBeInTheDocument();
  });

  it("textarea preserves user input when navigating back and forward", () => {
    render(<TestFinderQuiz />, { wrapper: TestProviders });
    fireEvent.click(screen.getByText("Male"));
    fireEvent.click(screen.getByText("Bowel"));
    fireEvent.click(screen.getByText("Routine check, no symptoms"));

    // Type in textarea
    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "My specific concern" } });
    expect(textarea).toHaveValue("My specific concern");

    // Go back
    fireEvent.click(screen.getByText("Back"));

    // Go forward again
    fireEvent.click(screen.getByText("Routine check, no symptoms"));

    // Textarea should still have the value (state persists)
    const textareaAgain = screen.getByRole("textbox");
    expect(textareaAgain).toHaveValue("My specific concern");
  });
});
