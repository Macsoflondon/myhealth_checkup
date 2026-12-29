import { assertEquals } from "jsr:@std/assert@1.0.19";
import { summariseCategories } from "./summary.ts";

const tests = (provider_id: string, categories: (string | null)[]) =>
  categories.map((canonical_category, i) => ({
    id: `${provider_id}-${i}`,
    provider_id,
    test_name: `Test ${i}`,
    canonical_category,
  }));

Deno.test("a catalogue on its pages has nothing to report", () => {
  const out = summariseCategories(
    tests("randox", ["heart", "general-health", "diabetes"]),
  );
  assertEquals(out.status, "ok");
  assertEquals(out.providers, [
    { provider: "randox", active: 3, orphan: 0, onlyGeneral: 1, specific: 2 },
  ]);
  assertEquals(summariseCategories([]).status, "ok");
});

Deno.test(
  "a test with no page and a catalogue left on general health are named",
  () => {
    const out = summariseCategories([
      ...tests("randox", ["heart", null]),
      ...tests("clinilabs", ["general-health", "general-health", "heart"]),
    ]);
    assertEquals(out.issues, [
      "clinilabs: 2 of 3 listed tests are on general health.",
      "randox: 1 of 2 listed tests have no category.",
    ]);
    assertEquals(out.orphans, [
      { id: "randox-1", provider_id: "randox", test_name: "Test 1" },
    ]);
  },
);
