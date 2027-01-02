import {
  test,
  expect,
  type ConsoleMessage,
  type Locator,
  type Page,
} from "./helpers/test";
import { expectPageWorks } from "./helpers/page-works";

/**
 * Render smoke tests: every listed route must mount without a React render
 * crash (dispatcher null, hook-order, hydration failure) or an uncaught error.
 * These guard against regressions like the react-helmet-async dependency
 * re-optimisation race that nulled the React dispatcher mid-render.
 */
const ROUTES: ReadonlyArray<readonly [string, (page: Page) => Locator]> = [
  // What each page is for. A heading stands over a listing that never loads.
  ["/", (page) => page.getByTestId("hero-stage")],
  ["/compare", (page) => page.getByText(/^[1-9]\d* tests? shown$/)],
  ["/compare/results", (page) => page.getByText("No tests selected yet")],
  ["/compare/goals", (page) => mainHeading(page, "Compare by goal")],
  ["/compare/symptoms", (page) => mainHeading(page, "Compare by symptom")],
  ["/providers/compare", (page) => page.getByText(/^[1-9][\d,]* tests?$/)],
  [
    "/cancer-screening-compare",
    (page) => page.locator('main a[href^="/provider/"][href*="/tests/"]'),
  ],
];

const mainHeading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

/** Console/runtime messages that indicate a broken React render tree. */
const FATAL_PATTERNS = [
  /resolveDispatcher/i,
  /Invalid hook call/i,
  /Rendered (more|fewer) hooks/i,
  /Cannot read propert(y|ies) of (null|undefined)/i,
  /null is not an object/i,
  /undefined is not an object/i,
  /Minified React error/i,
  /Hydration failed/i,
  /Text content does not match/i,
  /Element type is invalid/i,
];

const isFatal = (text: string) => FATAL_PATTERNS.some((p) => p.test(text));

function collectErrors(page: Page) {
  const fatal: string[] = [];
  page.on("pageerror", (error) => {
    fatal.push(`pageerror: ${error.message}`);
  });
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (isFatal(text)) fatal.push(`console: ${text}`);
  });
  return fatal;
}

/** Pages poll and animate, so networkidle may never fire — cap the wait. */
async function settle(page: Page) {
  await page.waitForLoadState("load").catch(() => {});
  await page
    .waitForLoadState("networkidle", { timeout: 8_000 })
    .catch(() => {});
  await page.waitForTimeout(800);
}

test.describe.configure({ timeout: 90_000 });

for (const [path, content] of ROUTES) {
  test(`renders ${path} without a React render crash`, async ({ page }) => {
    // Warm-up pass: in dev, the first cold hit compiles the route's lazy chunks
    // on demand, which produces transient dev-only hydration noise. The measured
    // pass below runs against warm chunks so only real crashes surface.
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await settle(page);

    const fatal = collectErrors(page);

    const response = await page.reload({ waitUntil: "domcontentloaded" });
    expect(response?.status(), `HTTP status for ${path}`).toBeLessThan(400);

    await settle(page);

    // A crashed tree leaves an empty root, so assert real content mounted.
    // Until the route's lazy page chunk has loaded, the body holds only the
    // floating controls ("TOP HOME BACK AI assistant chat", 31 characters).
    // On a cold dev server that chunk can still be compiling after settle(),
    // which failed CI intermittently on different routes from 16 December.
    // Wait for content, bounded, as the navigation test below does; a tree
    // that never mounts still fails.
    await expect
      .poll(
        async () => (await page.locator("body").innerText()).trim().length,
        { message: `rendered text length for ${path}`, timeout: 20_000 },
      )
      .toBeGreaterThan(50);
    await expect(page.locator("header, main, h1").first()).toBeVisible();
    // The frame, an error card and a list that never loads all pass the two
    // checks above.
    await expect(content(page).first()).toBeVisible({ timeout: 20_000 });
    await expectPageWorks(page);

    expect(fatal, `fatal render errors on ${path}`).toEqual([]);
  });
}

test("client-side navigation between comparison routes stays stable", async ({
  page,
}) => {
  // Warm-up pass, as in the per-route tests: the first cold hit compiles
  // lazy chunks on demand and produces dev-only hydration noise.
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await settle(page);

  const fatal = collectErrors(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await settle(page);

  // The error card and the page before are long enough to pass a length check,
  // so each page must show its own heading.
  for (const [path, heading] of [
    ["/compare", "Compare blood tests"],
    ["/compare/goals", "Compare by goal"],
    ["/compare/symptoms", "Compare by symptom"],
    // The home page's headline turns with its pictures.
    ["/", null],
  ] as const) {
    await page.evaluate((target) => {
      window.history.pushState({}, "", target);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, path);
    // A crashed tree stays empty, while a route whose chunk the dev server is
    // still compiling (or a dev-only dependency re-optimisation reload) fills
    // in shortly after. A fixed 600 ms wait failed CI on the second kind, so
    // wait for content, bounded, and keep failing on a tree that never mounts.
    await expect
      .poll(
        async () => (await page.locator("body").innerText()).trim().length,
        {
          message: `rendered text length after navigating to ${path}`,
          timeout: 15_000,
        },
      )
      .toBeGreaterThan(50);
    await expect(
      heading === null
        ? page.getByTestId("hero-stage")
        : mainHeading(page, heading),
    ).toBeVisible({ timeout: 15_000 });
  }

  expect(fatal, "fatal render errors during client-side navigation").toEqual(
    [],
  );
});

/**
 * The server's page stays on the screen while React takes over. Until
 * 31/12/2026 the pages were loaded a second time inside the route's own chunk,
 * so a visitor saw the page, then "Loading…" alone, then the page again.
 */
for (const path of [
  "/compare",
  "/tests/thyroid",
  "/at-home-tests",
  "/provider/medichecks",
  "/contact",
]) {
  test(`${path} never blanks after the server's page is shown`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const seen = window as Window & { __headingGone?: number };
      let shown = false;
      const look = () => {
        const there = document.querySelector("h1") !== null;
        if (shown && !there) seen.__headingGone ??= performance.now();
        shown ||= there;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    // React has taken over once a node carries its props.
    await page.waitForFunction(() => {
      const heading = document.querySelector("h1");
      return (
        heading !== null &&
        Object.keys(heading).some((key) => key.startsWith("__reactProps"))
      );
    });
    await settle(page);
    // The page that stands in for a failed one has a main heading too.
    await expectPageWorks(page);
    expect(
      await page.evaluate(
        () => (window as Window & { __headingGone?: number }).__headingGone,
      ),
      "ms after the start when the main heading left the page",
    ).toBeUndefined();
    // An error page has a heading too, and it says nothing about this page.
    expect(response?.status(), `HTTP status for ${path}`).toBeLessThan(400);
  });
}

/**
 * How much HTML the longest listings may send. On 31/12/2026 /at-home-tests
 * sent 3.3 MB from this server and /test/general-health 2.7 MB: every card was
 * rendered at once, and a loader wrote its rows into the page twice.
 */
const MAX_HTML_BYTES = 1_500_000;
const MIN_HTML_BYTES = 200_000;
for (const path of [
  "/at-home-tests",
  "/wellness",
  "/test/general-health",
  "/tests/mens-health",
  "/blog",
]) {
  test(`${path} sends less than 1.5 MB of HTML`, async ({ page }) => {
    const response = await page.request.get(path);
    expect(response.status()).toBe(200);
    // An empty listing is small. On 31/12/2026 these pages sent 370 kB or
    // more, and a page with no listing about 140 kB.
    const { byteLength } = await response.body();
    expect(byteLength).toBeGreaterThan(MIN_HTML_BYTES);
    expect(byteLength).toBeLessThan(MAX_HTML_BYTES);
    expect(response.headers()["x-mhc-degraded"]).toBeUndefined();
  });
}
