import { test, expect, type Page } from "@playwright/test";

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
  await page.route("**/functions/v1/ai-human-context", async (route) => {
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

async function fillAndSubmit(page: Page) {
  await page.goto("/recommendations", { waitUntil: "domcontentloaded" });
  const engine = page.getByTestId("ai-recommendation-engine").first();
  // The heading was once white on white, so it must be visible.
  await expect(
    engine.getByRole("heading", { name: /AI wellness recommendations/i }),
  ).toBeVisible({ timeout: 20_000 });
  const submit = engine.getByRole("button", {
    name: /Get wellness recommendations/i,
  });
  // Typing before hydration is lost, so retry until React enables the button.
  await expect(async () => {
    await engine.locator("textarea").fill(WISH);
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
});
