import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import {
  BiomarkerComparison,
  MAX_REVIEW_ITEMS,
  ReviewItems,
} from "./review-items.ts";
import { reconcileBiomarkerCount } from "./biomarkerParsers.ts";
import { BiomarkerNames } from "./biomarker-names.ts";
import { HUB } from "./biomarker-names.test.ts";

Deno.test("biomarker count differences are review items", () => {
  const review = new ReviewItems();
  const decision = reconcileBiomarkerCount(["A", "B"], 5, "Advanced Well Man");
  if (decision.mismatch) review.add(decision.mismatch);
  assertEquals(review.metadata(), {
    review_items: [
      {
        message:
          "Advanced Well Man: provider states 5 biomarkers, page lists 2",
      },
    ],
    review_count: 1,
  });
});

Deno.test("review items are capped at 50 while the count stays exact", () => {
  const review = new ReviewItems();
  for (let i = 0; i < 120; i++)
    review.add({
      url: `https://p.test/${i}`,
      message: "biomarker list differs from stored list (3 vs 4); not written",
    });
  const metadata = review.metadata();
  assertEquals(metadata.review_items.length, MAX_REVIEW_ITEMS);
  assertEquals(metadata.review_count, 120);
});

const names = new BiomarkerNames(HUB);
const test = (id: string, list: unknown) => ({
  id,
  test_name: `Test ${id}`,
  url: `https://p.test/${id}`,
  biomarkers_list: list,
});
const listed = (...list: string[]) => ({ list, count: null, reason: "" });

Deno.test(
  "a comparison counts matches, differences, unreadable pages and filled lists apart",
  () => {
    const review = new ReviewItems();
    const check = new BiomarkerComparison(review, names, 2);
    assertEquals(
      check.compare(
        test("same", ["Testosterone"]),
        listed("Total testosterone"),
      ),
      { outcome: "match" },
    );
    assertEquals(
      check.compare(
        test("psa", ["Total PSA", "Free PSA", "Ratio of free to total PSA"]),
        listed("Prostate-specific antigen (PSA)"),
      ),
      { outcome: "differ" },
    );
    assertEquals(check.compare(test("empty", []), listed("HDL")), {
      outcome: "fill",
      list: ["HDL"],
    });
    assertEquals(
      check.compare(test("silent", ["HDL"]), {
        list: null,
        count: null,
        reason: "the page does not itemise what is measured",
      }),
      { outcome: "unreadable" },
    );
    check.notCompared(
      { id: "gone", test_name: "Gone", url: null },
      "page answered HTTP 503",
    );
    const { biomarker_check } = check.metadata();
    assertEquals(
      {
        ...biomarker_check,
        unreadable_tests: biomarker_check.unreadable_tests.length,
      },
      {
        part: 2,
        compared: 2,
        match: 1,
        differ: 1,
        unreadable: 2,
        filled: 1,
        unreadable_tests: 2,
      },
    );
    const [item] = review.metadata().review_items;
    assertEquals(
      { ...item, message: "" },
      {
        message: "",
        kind: "biomarkers",
        url: "https://p.test/psa",
        test_id: "psa",
        test_name: "Test psa",
        stored: ["Total PSA", "Free PSA", "Ratio of free to total PSA"],
        provider: ["Prostate-specific antigen (PSA)"],
        stored_count: 3,
        provider_count: 1,
      },
    );
    assertStringIncludes(
      item?.message ?? "",
      "Our list has 3 biomarkers, the provider lists 1.",
    );
    assertStringIncludes(
      item?.message ?? "",
      "Only ours: Free PSA, Ratio of free to total PSA.",
    );
  },
);

Deno.test(
  "a provider that states only a number is compared on the number",
  () => {
    const review = new ReviewItems();
    const check = new BiomarkerComparison(review, names);
    const stated = (count: number) => ({ list: null, count, reason: "" });
    assertEquals(
      check.compare(test("a", ["HDL", "TSH"]), stated(2)).outcome,
      "match",
    );
    assertEquals(
      check.compare(test("b", ["HDL", "TSH"]), stated(3)).outcome,
      "differ",
    );
    const [item] = review.metadata().review_items;
    assertEquals(
      [item?.provider, item?.provider_count, item?.stored_count],
      [null, 3, 2],
    );
    assertStringIncludes(item?.message ?? "", "the provider states 3");
  },
);

Deno.test("nothing is called a match when it was not compared", () => {
  const review = new ReviewItems();
  // The library could not be read: names cannot be compared.
  const check = new BiomarkerComparison(review, null);
  assertEquals(
    check.compare(test("a", ["Testosterone"]), listed("Total testosterone"))
      .outcome,
    "unreadable",
  );
  // No list on either side, and stored values that are not a list at all.
  for (const stored of [null, [], {}, "HDL", [null, 3, " "]])
    assertEquals(
      check.compare(test("b", stored), {
        list: null,
        count: 4,
        reason: "none named",
      }).outcome,
      "unreadable",
    );
  const { biomarker_check } = check.metadata();
  assertEquals([biomarker_check.compared, biomarker_check.match], [0, 0]);
  assertEquals(biomarker_check.unreadable, 6);
  assertEquals(review.count, 0);
});

Deno.test(
  "long lists are cut for storage while their counts stay exact",
  () => {
    const review = new ReviewItems();
    const check = new BiomarkerComparison(review, names);
    const long = Array.from({ length: 300 }, (_, i) => `Allergen ${i}`);
    check.compare(test("long", long), listed("HDL"));
    const [item] = review.metadata().review_items;
    assertEquals([item?.stored?.length, item?.stored_count], [200, 300]);
    assertStringIncludes(item?.message ?? "", "and 294 more");
  },
);

Deno.test(
  "a page that names only part of its markers, or one marker twice, is no difference",
  () => {
    const names = new BiomarkerNames(
      ["Iron", "Ferritin", "Haemoglobin", "Platelets"].map((name, index) => ({
        id: `m${index}`,
        name,
        abbreviation: null,
        synonyms: name === "Iron" ? ["Serum iron"] : [],
        status: "active",
        canonical_id: null,
      })),
    );
    const outcome = (
      stored: string[],
      list: string[],
      count: number | null,
    ) => {
      const review = new ReviewItems();
      const check = new BiomarkerComparison(review, names);
      const result = check.compare(
        { id: "t", test_name: "T", url: null, biomarkers_list: stored },
        { list, count, reason: "" },
      ).outcome;
      return [result, review.metadata().review_items[0]?.message];
    };
    // The page names a panel, or the test itself, where we hold its markers.
    assertEquals(
      outcome(["Iron", "Ferritin"], ["Iron Screen (PCR)"], null)[0],
      "unreadable",
    );
    // A known name of theirs that we lack is a difference, whatever else.
    assertEquals(
      outcome(["Iron", "Ferritin"], ["Platelets"], null)[0],
      "differ",
    );
    // "Iron, ferritin and the 2 related indices": the other two go unnamed.
    assertEquals(
      outcome(
        ["Iron", "Ferritin", "Haemoglobin", "Platelets"],
        ["Iron", "Ferritin"],
        4,
      )[0],
      "match",
    );
    assertEquals(
      outcome(["Iron", "Haemoglobin", "Platelets"], ["Iron", "Ferritin"], 4),
      [
        "differ",
        "Our list has 3 biomarkers, the provider states 4 and names 2. Only ours: Haemoglobin, Platelets. Only theirs: Ferritin.",
      ],
    );
    // The provider writes iron twice, so nothing of ours is wrong.
    assertEquals(
      outcome(["Iron", "Ferritin"], ["Iron", "Serum iron"], 2)[0],
      "match",
    );
    // One name each side, and the library knows neither or only ours.
    assertEquals(
      outcome(["Iron"], ["The iron in a venous sample"], null)[0],
      "unreadable",
    );
  },
);
