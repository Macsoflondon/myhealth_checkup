import { assertEquals } from "jsr:@std/assert@1.0.19";
import { pickMaster, type MasterRow } from "./match.ts";

const master = (
  id: string,
  test_name: string,
  category: string,
  created_at: string,
): MasterRow => ({ id, test_name, category, created_at });

// 260 unrelated masters in the category: more than the old sample of 50.
const crowd = Array.from({ length: 260 }, (_, i) =>
  master(`crowd-${i}`, `Unrelated marker ${i} zq${i}`, "general-health", "2026-01-01T00:00:00Z"),
);
const kept = master("kept", "Core Health 45", "general-health", "2025-10-03T01:13:59Z");
const listing = { test_name: "Core Health 45", canonical_category: "general-health" };

Deno.test("a master is found however many others share its category", () => {
  assertEquals(pickMaster(listing, [...crowd, kept]), "kept");
  assertEquals(pickMaster(listing, [kept, ...crowd]), "kept");
});

Deno.test("after surplus copies are deactivated the kept master still matches", () => {
  // Deactivated copies are not in the active list at all.
  assertEquals(pickMaster(listing, [...crowd, kept]), "kept");
  // With copies still active, the oldest one wins every time.
  const copy = master("copy", "Core Health 45", "general-health", "2026-08-23T06:35:12Z");
  assertEquals(pickMaster(listing, [copy, ...crowd, kept]), "kept");
});

Deno.test("the same name in another category is reused, not created again", () => {
  const fertility = master("f", "Oestradiol Blood Test", "fertility", "2026-08-23T04:19:35Z");
  assertEquals(
    pickMaster(
      { test_name: "Oestradiol Blood Test", canonical_category: "hormones" },
      [...crowd, fertility],
    ),
    "f",
  );
});

Deno.test("a listing keeps the active master it is already mapped to", () => {
  const other = master("other", "Core Health", "general-health", "2025-01-01T00:00:00Z");
  assertEquals(pickMaster(listing, [other, kept], ["other"]), "other");
  // A mapping to a master that is no longer active is ignored.
  assertEquals(pickMaster(listing, [kept], ["gone"]), "kept");
});

Deno.test("fuzzy matches stay inside the category; nothing close means create", () => {
  const near = master("near", "Core Health 45 Blood Test Panel", "general-health", "2026-02-01T00:00:00Z");
  const wrongCategory = master("wrong", "Core Health 45 Profile", "thyroid", "2025-01-01T00:00:00Z");
  assertEquals(pickMaster(listing, [...crowd, wrongCategory, near]), "near");
  assertEquals(pickMaster(listing, [...crowd, wrongCategory]), null);
  assertEquals(pickMaster({ test_name: "|", canonical_category: "x" }, crowd), null);
});

Deno.test("curly and straight apostrophes are the same name", () => {
  const m = master("w", "Women\u2019s Health Check", "womens-health", "2025-01-01T00:00:00Z");
  assertEquals(
    pickMaster({ test_name: "Women's Health Check", canonical_category: "general-health" }, [m]),
    "w",
  );
});
