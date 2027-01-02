import { describe, expect, it } from "vitest";
import {
  edgeLinks,
  edgePublicationDate,
  parseEdgeProduct,
} from "./edge-source";

describe("EDGE source rules", () => {
  it.each([120, 125, 129, 130, 99])(
    "reads exact £%s product price, never the £35 navigation offer",
    (price) => {
      const product = parseEdgeProduct(
        `<nav>Build your own from £35</nav><h1>Blood Test for<br>Male Runners</h1><div><p>Provider's original description.</p><p id="p-price-normal">£${price}<span>per test</span></p></div>`,
        "https://www.sportsbloodtests.co.uk/blood-tests/runners/runner-male/",
      );
      expect(product.price).toBe(price);
      expect(product.description).toBe("Provider's original description.");
    },
  );
  const productPage = (beside: string, list: string) =>
    `<h1>RED-S</h1><section><p id="p-price-normal">£129</p><div><p class="mb-0">
      ${beside}</p></div></section><section><ul>
      <li><i class="fa-check"></i>A kit, which will be delivered within 2-3 working days</li>
      ${list}</ul></section>
      <section><p>We aim to deliver your results within 2 working days of your sample arriving.</p>
      <p class="mb-0">Results in 1 working day</p></section>`;
  const listed = (text: string) =>
    `<li><i class="fa-check"></i>${text}, once your sample arrives at the lab</li>`;
  it.each([
    // Both places, as on the live pages read on 29/12/2026.
    [
      "Results in 3 working days",
      listed("Results within 3-5 working days"),
      "Results within 3-5 working days",
    ],
    [
      "Results in 2 working days",
      listed("Results within 2 working days"),
      "Results within 2 working days",
    ],
    // The later time counts, whichever place states it.
    [
      "Results in 4 working days",
      listed("Results within 2 working days"),
      "Results in 4 working days",
    ],
    ["Results in 2 working days", "", "Results in 2 working days"],
    ["", listed("Results in 1 working day"), "Results in 1 working day"],
    // Not stated: never the FAQ answer, the kit's delivery or another card.
    ["", "", null],
    ["Fast results", listed("Results soon"), null],
  ])("reads the stated result time from %j and %j", (beside, list, time) => {
    expect(parseEdgeProduct(productPage(beside, list), "source")).toMatchObject(
      { price: 129, resultTime: time },
    );
  });
  it("fails closed when the exact product price is missing", () => {
    expect(() =>
      parseEdgeProduct("<h1>Runner</h1><nav>From £35</nav>", "source"),
    ).toThrow();
  });
  it("accepts fixed product links but excludes category indexes and other hosts", () => {
    expect(
      edgeLinks(
        '<a href="/blood-tests/runners/">Category</a><a href="/blood-tests/runners/runner-male/">Test</a><a href="https://evil.example/blood-tests/runners/runner-male/">Other</a>',
        "blood-tests",
      ),
    ).toEqual([
      "https://www.sportsbloodtests.co.uk/blood-tests/runners/runner-male/",
    ]);
  });
  it("excludes the biomarker index from articles", () => {
    expect(
      edgeLinks(
        '<a href="/biomarkers/">Index</a><a href="/biomarkers/vitamin-d/">Vitamin D</a>',
        "biomarkers",
      ),
    ).toEqual(["https://www.sportsbloodtests.co.uk/biomarkers/vitamin-d/"]);
  });
  it("preserves source publication dates instead of treating a check as publication", () => {
    expect(
      edgePublicationDate(
        '<script type="application/ld+json">{"@graph":[{"datePublished":"2025-05-22T12:06:30+01:00"}]}</script>',
      ),
    ).toBe("2025-05-22");
    expect(
      edgePublicationDate(
        '<meta property="og:updated_time" content="2026-11-06">',
      ),
    ).toBeNull();
  });
});
