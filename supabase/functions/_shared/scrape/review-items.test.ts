import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import {
  BiomarkerComparison,
  type ComparedTest,
  MAX_REVIEW_ITEMS,
  type PublishedMarkers,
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
      { outcome: "match", columns: { biomarker_count: 1 } },
    );
    assertEquals(
      check.compare(
        test("psa", ["Total PSA", "Free PSA", "Ratio of free to total PSA"]),
        listed("Prostate-specific antigen (PSA)"),
      ),
      {
        outcome: "replace",
        columns: {
          biomarkers_list: ["Prostate-specific antigen (PSA)"],
          biomarkers_not_stated: false,
          biomarker_count: 1,
        },
      },
    );
    assertEquals(check.compare(test("empty", []), listed("HDL")), {
      outcome: "fill",
      columns: {
        biomarkers_list: ["HDL"],
        biomarkers_not_stated: false,
        biomarker_count: 1,
      },
    });
    assertEquals(
      check.compare(test("silent", ["HDL"]), {
        list: null,
        count: null,
        reason: "the page does not itemise what is measured",
      }),
      { outcome: "unreadable", columns: { biomarker_count: 1 } },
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
        match: 2,
        differ: 0,
        unreadable: 2,
        filled: 1,
        replaced: 1,
        unreadable_tests: 2,
      },
    );
    const [item] = review.metadata().review_items;
    assertEquals(
      { ...item, message: "" },
      {
        message: "",
        kind: "listing",
        url: "https://p.test/psa",
        test_id: "psa",
        test_name: "Test psa",
      },
    );
    assertStringIncludes(
      item?.message ?? "",
      "Our list had 3 biomarkers and the provider's page lists 1. We now show the provider's list.",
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
    check.compare(test("long", long), {
      ...listed("HDL"),
      fromTitle: true,
    });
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
      "replace",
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
        "replace",
        "Our list had 3 biomarkers and the provider's page lists 2. We now show the provider's list. Only ours: Haemoglobin, Platelets. Only theirs: Ferritin.",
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

/** What one comparison writes over a stored list and count. */
const columnsAfter = (
  list: unknown,
  count: number | null,
  published: Partial<PublishedMarkers>,
) => {
  const review = new ReviewItems();
  const result = new BiomarkerComparison(review, names).compare(
    { ...test("t", list), biomarker_count: count },
    { list: null, count: null, reason: "none named", ...published },
  );
  return [result.outcome, result.columns, review.count];
};

Deno.test(
  "a stored list loses the entries that are not biomarkers, whatever the page says",
  () => {
    // Clinilabs Menopause Profile: the badge was stored as the list.
    assertEquals(columnsAfter(["1 Biomarker"], 1, {}), [
      "unreadable",
      { biomarkers_list: null, biomarkers_not_stated: true },
      0,
    ]);
    // Medical Diagnosis Prostate Profile. The page's list matches the rest.
    assertEquals(
      columnsAfter(["HDL", "TSH", "Premium Report"], 3, {
        list: ["HDL", "TSH", "Premium Report"],
      }),
      [
        "match",
        {
          biomarkers_list: ["HDL", "TSH"],
          biomarkers_not_stated: false,
          biomarker_count: 2,
        },
        0,
      ],
    );
    // An allergy profile: the number in the list is what the provider states.
    assertEquals(
      columnsAfter(["HDL", "40 Individual Allergens"], 2, {
        list: ["HDL", "40 Individual Allergens"],
      }),
      [
        "match",
        {
          biomarkers_list: ["HDL"],
          biomarkers_not_stated: false,
          biomarker_count: 40,
        },
        0,
      ],
    );
    // A clean list that matches is left exactly as it is.
    assertEquals(columnsAfter(["HDL", "TSH"], 2, { list: ["TSH", "HDL"] }), [
      "match",
      {},
      0,
    ]);
  },
);

Deno.test(
  "a page that names panels only removes our list and keeps its number",
  () => {
    const panels = { count: 150, namesNone: true };
    // Randox Everywoman Complete: "Iron" is the panel Iron Status.
    assertEquals(columnsAfter(["Iron"], 1, panels), [
      "clear",
      {
        biomarkers_list: null,
        biomarkers_not_stated: true,
        biomarker_count: 150,
      },
      1,
    ]);
    // Read again, there is nothing to do.
    assertEquals(columnsAfter(null, 150, panels), ["unreadable", {}, 0]);
    // No number either: the test then holds none.
    assertEquals(columnsAfter(["Iron"], 1, { namesNone: true })[1], {
      biomarkers_list: null,
      biomarkers_not_stated: true,
      biomarker_count: null,
    });
    // A list of exactly the stated length came from somewhere better.
    assertEquals(
      columnsAfter(["HDL", "TSH"], 2, { count: 2, namesNone: true }),
      ["match", {}, 0],
    );
    // A page we could not read says nothing about the list.
    assertEquals(columnsAfter(["Iron"], 1, {}), ["unreadable", {}, 0]);
  },
);

Deno.test(
  "the count is the number the provider states, never below the names shown",
  () => {
    const count = (
      list: string[] | null,
      stored: number | null,
      published: Partial<PublishedMarkers>,
    ) =>
      (
        columnsAfter(list, stored, published)[1] as {
          biomarker_count?: number | null;
        }
      ).biomarker_count;
    // Goodbody Complete Allergy: 300 stored, 295 on the page, none named.
    assertEquals(count(null, 300, { count: 295 }), 295);
    // Medichecks Advanced Vitamins states one more than it names.
    assertEquals(count(["HDL", "TSH"], 2, { count: 3 }), 3);
    // Its tag for the Driver's Lifestyle test says 1 beside 40 markers.
    assertEquals(count(["HDL", "TSH"], 2, { count: 1 }), undefined);
    // A page that names fewer than it counts keeps both.
    assertEquals(
      columnsAfter(["HDL", "Testosterone"], 2, {
        list: ["HDL", "TSH", "Zinc"],
        count: 12,
      }),
      [
        "replace",
        {
          biomarkers_list: ["HDL", "TSH", "Zinc"],
          biomarkers_not_stated: false,
          biomarker_count: 12,
        },
        1,
      ],
    );
    // No provider states 0, and a missing count is not 0.
    assertEquals(count([], 0, {}), null);
    assertEquals(count(null, null, {}), undefined);
    assertEquals(count(null, 24, {}), undefined);
  },
);

Deno.test(
  "a name read from a product's title never takes the place of our list",
  () => {
    const single = { list: ["HDL"], count: 1, fromTitle: true };
    assertEquals(columnsAfter(["HDL", "TSH"], 2, single), ["differ", {}, 1]);
    assertEquals(columnsAfter(null, null, single)[0], "fill");
  },
);

Deno.test(
  "the word beside a number is stored with it, and goes with it",
  () => {
    const compare = (
      stored: Partial<ComparedTest>,
      published: Partial<PublishedMarkers>,
    ) =>
      new BiomarkerComparison(new ReviewItems(), null).compare(
        {
          id: "t",
          test_name: "T",
          url: null,
          biomarkers_list: null,
          ...stored,
        },
        { list: null, count: null, reason: "x", ...published },
      ).columns;
    assertEquals(compare({}, { count: 150, qualifier: "up to" }), {
      biomarker_count: 150,
      biomarker_count_qualifier: "up to",
    });
    const held = { biomarker_count: 150, biomarker_count_qualifier: "up to" };
    // The same page again changes nothing, and an unread number leaves both.
    assertEquals(compare(held, { count: 150, qualifier: "up to" }), {});
    assertEquals(compare(held, {}), {});
    // The provider now states the number alone.
    assertEquals(compare(held, { count: 150 }), {
      biomarker_count_qualifier: null,
    });
    // More names than the number: the count is ours, so it has no word.
    assertEquals(
      compare({}, { list: ["A", "B", "C"], count: 2, qualifier: "up to" }),
      {
        biomarkers_list: ["A", "B", "C"],
        biomarkers_not_stated: false,
        biomarker_count: 3,
      },
    );
  },
);
