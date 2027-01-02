import { test, expect, type Page } from "./helpers/test";

/**
 * The AI wellness recommendations on /recommendations, for a signed-out
 * visitor. The ai-human-context function is answered here, so no test spends
 * AI credits or writes a log row on the live project.
 */
const ANSWER = {
  medicalDisclaimer:
    "This information is for educational purposes only and is not medical advice.",
  analysis: "Thyroid and general wellness tests match what you wrote.",
  generalGuidance: "Consider a general wellness screen.",
  whenToSeeDoctor: "Seek medical advice for persistent symptoms.",
  hasRecommendations: false,
  recommendedTests: [],
};
const WISH = "More energy for early morning runs";

async function answerFunction(page: Page, status: number, body: unknown) {
  const sent: Record<string, unknown>[] = [];
  await page.route("**/functions/v1/ai-human-context*", async (route) => {
    if (route.request().method() === "POST")
      sent.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      },
      body: JSON.stringify(body),
    });
  });
  return sent;
}

async function openEngine(page: Page) {
  await page.goto("/recommendations", { waitUntil: "domcontentloaded" });
  const engine = page.getByTestId("ai-recommendation-engine").first();
  // The heading was once white on white, so it must be visible.
  await expect(
    engine.getByRole("heading", { name: /AI wellness recommendations/i }),
  ).toBeVisible({ timeout: 20_000 });
  return {
    engine,
    submit: engine.getByRole("button", {
      name: /Get wellness recommendations/i,
    }),
    agree: engine.getByRole("checkbox", {
      name: /I agree that you can send/i,
    }),
  };
}

async function fillAndSubmit(page: Page) {
  const { engine, submit, agree } = await openEngine(page);
  // Typing or ticking before hydration is lost, so retry until React enables
  // the button. It waits for the words and for the visitor's agreement.
  await expect(async () => {
    await engine.locator("textarea").fill(WISH);
    await agree.check({ timeout: 1_000 });
    await expect(submit).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await submit.click();
  return page.getByTestId("ai-recommendation-results");
}

test.describe("AI wellness recommendations", () => {
  test("a signed-out visitor gets an answer", async ({ page }) => {
    const sent = await answerFunction(page, 200, ANSWER);
    const results = await fillAndSubmit(page);
    await expect(results).toContainText(ANSWER.analysis);
    await expect(results).toContainText(ANSWER.medicalDisclaimer);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      query_text: WISH,
      age: null,
      gender: null,
      method_preference: null,
    });
  });

  test("a failed answer says so and points to a professional", async ({
    page,
  }) => {
    await answerFunction(page, 503, { error: "Not available" });
    const results = await fillAndSubmit(page);
    await expect(results).toContainText(/couldn't analyse your request/i);
    await expect(results).toContainText(/healthcare professional/i);
  });

  test("nothing is sent until the visitor ticks the box", async ({ page }) => {
    const sent = await answerFunction(page, 200, ANSWER);
    const { engine, submit, agree } = await openEngine(page);
    const reason = engine.getByText(
      "Tick the box to agree before we send anything.",
    );
    // The button keeps focus and can be pressed. A press before hydration
    // does nothing, so press until the page says, in red, why it waits.
    await expect(async () => {
      await engine.locator("textarea").fill(WISH);
      await submit.click({ force: true });
      await expect(reason).toHaveClass(/text-destructive/, { timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await expect(agree).not.toBeChecked();
    await expect(submit).toBeDisabled();
    await expect(page.getByTestId("ai-recommendation-results")).toHaveCount(0);
    expect(sent).toHaveLength(0);

    await agree.check();
    await expect(reason).toHaveCount(0);
    // Words typed before hydration never reach React, and the button then
    // waits for them. The page answers now, so type them again.
    await engine.locator("textarea").fill(WISH);
    await submit.click();
    await expect(page.getByTestId("ai-recommendation-results")).toContainText(
      ANSWER.analysis,
    );
    expect(sent).toHaveLength(1);
  });
});
