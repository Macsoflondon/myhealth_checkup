import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  automaticallyRetired,
  notATestTitle,
  sameNameKey,
  sectionKey,
  sharedFacts,
} from "./listing-rules.ts";

const change = (id: string, type: string, at: string) => ({
  provider_test_id: id,
  change_type: type,
  created_at: at,
});

Deno.test(
  "only a test whose last change is a job's delisting counts as retired by a job",
  () => {
    const retired = automaticallyRetired([
      change("job", "delisted_auto", "2026-10-28T00:00:00Z"),
      // The lead relisted it, then the job retired it again.
      change("twice", "delisted_auto", "2026-10-28T00:00:00Z"),
      change("twice", "relisted_manual", "2026-10-29T00:00:00Z"),
      change("twice", "delisted_auto", "2026-10-31T00:00:00Z"),
      change("person", "delisted_manual", "2026-10-28T00:00:00Z"),
      // A person's decision stands even when a job acted later.
      change("both", "delisted_manual", "2026-10-01T00:00:00Z"),
      change("both", "delisted_auto", "2026-10-28T00:00:00Z"),
      // Brought back, then switched off without an entry: a person did that.
      change("later", "delisted_auto", "2026-10-28T00:00:00Z"),
      change("later", "relisted_auto", "2026-11-28T00:00:00Z"),
      change("other", "price_changed", "2026-11-28T00:00:00Z"),
    ]);
    assertEquals([...retired].sort(), ["job", "twice"]);
  },
);

Deno.test(
  "two names are the same only when every word is, digits and letters too",
  () => {
    assertEquals(
      sameNameKey("TruCheck™ - Early Cancer Screening"),
      sameNameKey("trucheck early cancer  screening"),
    );
    for (const [a, b] of [
      ["PrenatalSAFE 3", "PrenatalSAFE 5"],
      ["Hepatitis B Test", "Hepatitis C Test"],
      ["Vitamin D Blood Test", "Vitamin Blood Test"],
      ["NAD Test", "NAD+ Test"],
    ] as const)
      assertEquals(sameNameKey(a) === sameNameKey(b), false, a);
  },
);

Deno.test("titles that are not tests are named, and tests are not", () => {
  for (const title of [
    "GP Consultation",
    "Blood Draw Appointment",
    "Full Body MRI Scan - Gold",
    "Gift Card",
    "NAD+ Injection Kits by Vivere",
    "ECG Holter - Heart Recording",
    "Purple Tube and 4 x Lancets",
    "Subscription - Cancellation Balance",
    "Iron Test Add-on",
    "Phlebotomy Training Course",
    "Replacement kit",
    "Pharmacogenomics (PGx) Test with Consultation",
  ])
    assertEquals(typeof notATestTitle(title), "string", title);
  for (const title of [
    "NAD Blood Test",
    "Coeliac Screen Blood Test",
    "Galleri® Multi-Cancer Early Detection Blood Test",
    "HPV Cervical Cancer Screening Home Test",
    "Blood Count Test Kit – At-Home Haemoglobin, Red & White Cells, Platelets",
    "Stool Test",
    // Tests named after a treatment. All three are listed today.
    "TRT (Testosterone Replacement Therapy) Blood Test",
    "Weight Loss Injection (GLP-1) Monitoring Blood Test",
    "Accutane (Isotretinoin) Treatment Blood Test",
  ])
    assertEquals(notATestTitle(title), null, title);
});

Deno.test(
  "a laboratory fact is shared only when every active test agrees",
  () => {
    assertEquals(
      sharedFacts(
        [
          { a: true, b: true, c: null },
          { a: true, b: false, c: null },
        ],
        ["a", "b", "c"],
      ),
      { a: true },
    );
    assertEquals(sharedFacts([], ["a"]), {});
  },
);

Deno.test("a section key is the one the database derives", () => {
  assertEquals(sectionKey("Men's Health & Vitamins"), "men-s-health-vitamins");
  assertEquals(sectionKey(" Cancer "), "cancer");
});
