import { assertEquals } from "jsr:@std/assert@1.0.19";
import { clinilabsPageTime, londonHealthPageTime } from "./page-result-time.ts";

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

// Clinilabs. The check of 31/12/2026 recorded "same day, sample by 4pm" and
// "5 days", and a badge "1 Biomarker". The first live run confirms the shape.
Deno.test(
  "Clinilabs: the page's time is read in the words of its badge",
  () => {
    for (const [body, expected] of [
      ["<p>Results: same day, sample by 4pm</p>", "Same Day"],
      ["<li>Same day (sample taken before 4pm)</li>", "Same Day"],
      ["<p>Samples taken by 4pm report the same day.</p>", "Same Day"],
      ["<div><span>Results</span><b>5 days</b></div>", "5 Days"],
      [
        "<dl><dt>Turnaround time</dt><dd>2-3 working days</dd></dl>",
        "2\u20133 Working Days",
      ],
      ["<ul><li>1 Biomarker</li><li>Same Day</li></ul>", "Same Day"],
      ["<ul><li>5 Days</li><li>163 Biomarkers</li></ul>", "5 Days"],
      ["<p>Your results are ready in 1 day.</p>", "1 Day"],
      // Two times: the later one, so no result is promised too soon.
      ["<p>Same-day results.</p><p>Results within 2 days.</p>", "2 Days"],
    ] as const)
      assertEquals(clinilabsPageTime(page(body)), expected, body);
  },
);

Deno.test(
  "Clinilabs: an appointment, a fast or a general remark is no result time",
  () => {
    for (const body of [
      "",
      "<p>Book a same-day slot online.</p>",
      "<p>Same-day appointments are available, and results come by email.</p>",
      "<p>Cancel up to 2 days before your visit.</p>",
      "<p>Stop biotin 3 days before, as it can affect results.</p>",
      "<p>Fast for 12 hours for accurate results.</p>",
      "<p>Repeat the test after 90 days to compare your results.</p>",
      "<p>Most tests give same-day results.</p>",
      "<p>Results of some specialist tests take 10 days.</p>",
      "<p>Open 7 days a week</p>",
      "<ul><li>5 Days</li><li>Clinic visit</li></ul>",
    ])
      assertEquals(clinilabsPageTime(page(body)), null, body);
    // Another product's badge, after this one's, is not read.
    assertEquals(
      clinilabsPageTime(
        page(
          "<p>Results same day</p><h2>Related products</h2><ul><li>5 Days</li><li>1 Biomarker</li></ul>",
        ),
      ),
      "Same Day",
    );
  },
);
