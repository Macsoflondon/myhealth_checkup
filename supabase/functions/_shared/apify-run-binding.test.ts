import { assertEquals } from "jsr:@std/assert@1.0.19";
import { matchesApifyRun } from "./apify-run-binding.ts";

const row = {
  provider_id: "clinilabs",
  scraper_function: "apify-scrape-provider",
  metadata: { apify_dataset_id: "dataset1", apify_run_id: "run1" },
};
Deno.test("recorded provider dataset and webhook run are accepted", () => {
  assertEquals(matchesApifyRun(row, "clinilabs", "dataset1", "run1"), true);
  assertEquals(matchesApifyRun(row, "clinilabs", "dataset1"), true);
});
Deno.test(
  "unrecorded, cross-provider, cross-dataset and cross-run imports are refused",
  () => {
    assertEquals(matchesApifyRun(null, "clinilabs", "dataset1"), false);
    assertEquals(matchesApifyRun(row, "randox", "dataset1"), false);
    assertEquals(matchesApifyRun(row, "clinilabs", "dataset2"), false);
    assertEquals(matchesApifyRun(row, "clinilabs", "dataset1", "run2"), false);
    assertEquals(
      matchesApifyRun(
        { ...row, scraper_function: "sync-apify-data" },
        "clinilabs",
        "dataset1",
      ),
      false,
    );
    assertEquals(
      matchesApifyRun(
        { ...row, metadata: { apify_dataset_id: "dataset1" } },
        "clinilabs",
        "dataset1",
      ),
      false,
    );
  },
);
