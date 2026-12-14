import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  MAX_REVIEW_ITEMS,
  ReviewItems,
  statusFromErrors,
} from "./review-items.ts";
import { reconcileBiomarkerCount } from "./biomarkerParsers.ts";

Deno.test("biomarker count differences are review items, not errors", () => {
  const errors: string[] = [];
  const review = new ReviewItems();
  const decision = reconcileBiomarkerCount(["A", "B"], 5, "Advanced Well Man");
  if (decision.mismatch) review.add(decision.mismatch);
  assertEquals(statusFromErrors(errors.length), "success");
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

Deno.test("only real failures make a run partial", () => {
  assertEquals(statusFromErrors(0), "success");
  assertEquals(statusFromErrors(1), "partial");
});
