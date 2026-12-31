import { assertEquals } from "jsr:@std/assert@1.0.19";
import { londonHealthPageTime } from "./london-health-page.ts";

// The check of 31/12/2026 read "1–2 working days" on the shop's pages, outside
// the product text. No page could be saved, so these are the ways a theme
// prints such a line. The first live run confirms the shape.
const page = (body: string) => `<!doctype html><html><head>
<script>window.theme = {"eta": "Results in 9 working days"}</script></head>
<body><nav><a href="/pages/reviews">Reviews</a></nav>
<h1>Ferritin Blood Test Kit</h1>${body}</body></html>`;

Deno.test("the page's result time is read outside the product text", () => {
  for (const [body, expected] of [
    [
      "<p>Results within 1–2 working days of your sample arriving.</p>",
      "Results in 1–2 working days",
    ],
    [
      "<div><span>Results in</span><strong>1-2 working days</strong></div>",
      "Results in 1–2 working days",
    ],
    [
      "<dl><dt>Turnaround</dt><dd>1–2 working days</dd></dl>",
      "Results in 1–2 working days",
    ],
    [
      "<ul><li>1–2 working days</li><li>Results by email</li></ul>",
      "Results in 1–2 working days",
    ],
    ["<p>Results are reported within 24 hours.</p>", "Results within 24 hours"],
  ] as const)
    assertEquals(londonHealthPageTime(page(body)), expected, body);
});

Deno.test("a time that is not about results is never a result time", () => {
  for (const body of [
    "",
    "<p>Free delivery in 1–2 working days.</p>",
    "<ul><li>Dispatched within</li><li>1 working day</li></ul>",
    "<p>Avoid hard exercise for 48 hours, as it can affect your results.</p>",
    "<p>Refunds are paid within 14 working days.</p>",
    "<p>Results are emailed to you.</p><p>Kits are posted in 2 working days.</p>",
    "<h2>Customer reviews</h2><p>Lovely kit, 5 stars.</p>",
  ])
    assertEquals(londonHealthPageTime(page(body)), null, body);
});

Deno.test("of two result times the later one counts", () => {
  assertEquals(
    londonHealthPageTime(
      page(
        "<p>Results in 1–2 working days</p><p>Your report is emailed to you within 7 working days of your sample arriving.</p>",
      ),
    ),
    "Results within 7 working days",
  );
  // Another product's time, after this one, is not read.
  assertEquals(
    londonHealthPageTime(
      page(
        "<p>Results in 1–2 working days</p><h2>You may also like</h2><p>Food test. Results in 7 working days</p>",
      ),
    ),
    "Results in 1–2 working days",
  );
});
