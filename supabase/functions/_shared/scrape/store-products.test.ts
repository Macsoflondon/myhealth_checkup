import { assertEquals } from "jsr:@std/assert@1.0.19";
import { BiomarkerNames } from "./biomarker-names.ts";
import { type StoreProduct, STORES } from "./store-products.ts";

const goodbody = STORES["goodbody-clinic"]!;
const london = STORES["london-health-company"]!;
const hub = (id: string, name: string, synonyms: string[] = []) => ({
  id,
  name,
  abbreviation: null,
  synonyms,
  status: "active",
  canonical_id: null,
});
const names = new BiomarkerNames([
  hub("1", "Ferritin"),
  hub("2", "Vitamin D"),
  hub("3", "Total Cholesterol : HDL Ratio"),
]);
const facts = (lines: Record<string, string>) =>
  `<ul>${Object.entries(lines)
    .map(([label, text]) => `<li><strong>${label}:</strong> ${text}</li>`)
    .join("")}</ul>`;
const product = (
  options: Array<[string, string, boolean?]>,
  extra: Partial<StoreProduct> = {},
): StoreProduct => ({
  title: "A  Blood Test",
  handle: "a-blood-test",
  variants: options.map(([option1, price, available = true]) => ({
    option1,
    price,
    available,
  })),
  ...extra,
});
const OWN = "Organise my own blood collection";
const CLINIC = "Blood taken by a professional in-clinic";
const NURSE = "Book a home nurse visit to have your blood sample taken";

Deno.test("Goodbody: every option is a route with its own extra cost", () => {
  const test = goodbody.read(
    product([
      [OWN, "1199.00"],
      [CLINIC, "1249.00"],
      [NURSE, "1279.00"],
    ]),
    names,
  );
  assertEquals(test.title, "A Blood Test");
  assertEquals(test.price, 1199);
  assertEquals(test.routes, { own: 0, clinic: 50, nurse: 80 });
  assertEquals(test.fee, {
    collection_fee_type: "self_arranged",
    collection_fee_amount: 50,
  });
  assertEquals(test.sample, "Venous");
  const kit = goodbody.read(
    product([
      ["Blood taken at home via finger-prick kit", "49.00"],
      [CLINIC, "69.00"],
    ]),
    names,
  );
  assertEquals(kit.routes, { kit: 0, clinic: 20 });
  assertEquals(kit.sample, "Finger-prick or venous");
});

Deno.test(
  "Goodbody: a home kit that is not blood says what it takes, or nothing",
  () => {
    const sample = (option: string, text: string) =>
      goodbody.read(
        product([[option, "99.00"]], { body_html: `<p>${text}</p>` }),
        names,
      ).sample;
    assertEquals(
      sample(
        "Collect Sample at Home",
        "a small stool sample collected at home",
      ),
      "Stool",
    );
    assertEquals(
      sample("Collect Sample at Home", "your sperm count and motility"),
      "Semen",
    );
    assertEquals(
      sample("Simple Home Swab", "a vaginal swab you take yourself"),
      "Vaginal swab",
    );
    assertEquals(sample("Collect Sample at Home", "post it back to us"), null);
  },
);

Deno.test(
  "Goodbody: a product with an option that is not a sample is not a test",
  () => {
    assertEquals(
      goodbody.notATest(product([["Collect Sample at Home", "1"]])),
      null,
    );
    assertEquals(
      goodbody.notATest(product([["In clinic appointment", "59.00"]])),
      'sold as "In clinic appointment", not as a sample you give',
    );
    assertEquals(typeof goodbody.notATest(product([])), "string");
    assertEquals(
      goodbody.notATest(
        product([[CLINIC, "45.00"]], { title: "Blood Draw Appointment" }),
      ),
      "a service",
    );
  },
);

Deno.test(
  "Goodbody: the result time comes from the Results fact before the rest of the page",
  () => {
    const read = (body: string) =>
      goodbody.read(product([[CLINIC, "9.00"]], { body_html: body }), names);
    assertEquals(
      read(
        `<p>Our standard tests take 3 to 5 working days.</p>${facts({
          Results:
            "in two stages: first in about 10 working days, the rest in about 20 working days",
        })}`,
      ).turnaround,
      "Results in 10–20 working days",
    );
    assertEquals(
      read("<p>Usually within 5 working days.</p>").turnaround,
      "Results within 5 working days",
    );
    assertEquals(read("<p>We post kits daily.</p>").turnaround, null);
    assertEquals(
      read(facts({ Results: "emailed with a GP report" })).reviewed,
      true,
    );
    // A page that says nothing about a review states none: null, not false.
    assertEquals(
      read(facts({ Results: "see your GP if you are worried" })).reviewed,
      null,
    );
    assertEquals(
      read(
        facts({ Results: "emailed to you. It does not include a GP report" }),
      ).reviewed,
      false,
    );
  },
);

Deno.test(
  "Medichecks and Clinilabs: no review is claimed for the provider",
  () => {
    // Until 31/12/2026 every Medichecks test was stored as reviewed.
    const product = {
      title: "Thyroid Function Blood Test",
      handle: "thyroid-function-blood-test",
      product_type: "Tests",
      tags: ["collection_method_blood_delivery", "info_biomarkers_3"],
      body_html: "<p>Check your thyroid hormones.</p>",
      variants: [{ title: "Default Title", price: "39.00", available: true }],
    };
    const medichecks = STORES["medichecks"]!.read(product, null);
    assertEquals(medichecks.reviewed, null);
    assertEquals("gp_review_included" in (medichecks.extra?.() ?? {}), false);
    assertEquals(STORES["clinilabs"]!.read(product, null).reviewed, null);
    assertEquals(
      STORES["medichecks"]!.read(
        {
          ...product,
          body_html: "<p>Every result is reviewed by a doctor.</p>",
        },
        null,
      ).reviewed,
      true,
    );
  },
);

Deno.test(
  "Goodbody: what is measured is listed only when it adds up or is known",
  () => {
    const read = (
      lines: Record<string, string>,
      stored: number | null = null,
    ) =>
      goodbody.read(
        product([[CLINIC, "9.00"]], { body_html: facts(lines) }),
        names,
        stored,
      );
    assertEquals(read({ Measures: "ferritin and vitamin D" }).markers.list, [
      "Ferritin",
      "Vitamin D",
    ]);
    assertEquals(
      read({
        Measures:
          "nine parameters: a1, b1, c1, d1, e1, f1, g1, h1 and i1, reported in units",
      }).markers.count,
      9,
    );
    assertEquals(
      read({
        Measures: "3 health risk scores, gut diversity and microbial load",
      }).markers,
      {
        list: null,
        count: null,
        reason: "the page describes what is measured but does not itemise it",
      },
    );
    const nipt = read({
      "Screens for":
        "trisomy 21 (Down's syndrome), trisomy 18 (Edwards' syndrome) and trisomy 13 (Patau syndrome); baby's sex optional",
    });
    assertEquals(nipt.measures, "conditions");
    assertEquals(nipt.markers.list?.length, 3);
    const galleri = read({
      "Screens for": "a shared cancer signal across 50+ cancer types",
    });
    assertEquals(
      [galleri.measures, galleri.markers.list, galleri.markers.count],
      ["cancers", null, null],
    );
    const allergy = read({
      Tests: "42 allergens by specific IgE: 23 foods and 19 environmental",
    });
    assertEquals(
      [allergy.measures, allergy.markers.list, allergy.markers.count],
      ["allergens", null, 42],
    );
  },
);

Deno.test(
  "Goodbody: sections are its own shop tags, not its service tags",
  () => {
    const read = (tags: string[]) =>
      goodbody.read(product([[CLINIC, "9.00"]], { tags }), names).sections;
    assertEquals(
      read([
        "All Home Tests",
        "APP-OFFER-5-OFF",
        "General Health Blood Tests",
        "Venous Draw Blood Tests",
      ]),
      [{ key: "general-health", label: "General Health Blood Tests" }],
    );
    assertEquals(read(["home sperm test"]), []);
  },
);

Deno.test(
  "stock follows the options, and is unknown when the feed does not say",
  () => {
    const stock = (...available: Array<boolean | undefined>) =>
      goodbody.read(
        {
          ...product([]),
          variants: available.map((value) => ({
            option1: CLINIC,
            price: "9",
            available: value,
          })),
        },
        names,
      ).inStock;
    assertEquals(stock(false, true), true);
    assertEquals(stock(false, false), false);
    assertEquals(stock(undefined), null);
  },
);

Deno.test(
  "London Health Company: a home kit, sold on its own, with the lowest option price",
  () => {
    const kit = (extra: Partial<StoreProduct> = {}) =>
      product(
        [
          ["Testosterone only (1 biomarker)", "19.99"],
          ["Add free testosterone", "29.00"],
        ],
        {
          product_type: "Blood testing kit",
          body_html:
            "<p>A finger-prick test. Every result is reviewed by a doctor.</p>",
          ...extra,
        },
      );
    const test = london.read(kit(), names);
    assertEquals(
      [test.price, test.routes, test.sample, test.reviewed],
      [19.99, { kit: 0 }, "Finger-prick", true],
    );
    assertEquals(
      london.read(kit({ body_html: "<p>A blood test.</p>" }), names).sample,
      null,
    );
    assertEquals(london.notATest(kit()), null);
    assertEquals(
      london.notATest(kit({ product_type: "" })),
      'product type "not stated", not a blood testing kit',
    );
    assertEquals(
      london.notATest(
        kit({
          body_html:
            "<p>This is an add-on test to an existing purchased test.</p>",
        }),
      ),
      "an add-on to another test",
    );
  },
);

Deno.test(
  "Goodbody: one renamed option leaves the stored routes and fee alone",
  () => {
    const renamed = goodbody.read(
      product([
        ["Sort out your own draw", "1199.00"],
        [CLINIC, "1249.00"],
        [NURSE, "1279.00"],
      ]),
      names,
    );
    // Read from the two options left, the test would cost a clinic draw more
    // although the provider still sells it without one.
    assertEquals(
      [renamed.routes, renamed.fee, renamed.sample],
      [{}, null, null],
    );
    assertEquals(renamed.price, 1199);
    // An option that is not priced is not for sale, so it hides nothing.
    const unpriced = goodbody.read(
      product([
        ["Something else", "0.00"],
        [CLINIC, "1249.00"],
      ]),
      names,
    );
    assertEquals(unpriced.routes, { clinic: 0 });
  },
);

Deno.test(
  "the was price is the feed's compare-at price, only when it is above the price",
  () => {
    const clinilabs = STORES["clinilabs"]!;
    const one = (compare: string | number | null | undefined) =>
      clinilabs.read(
        {
          title: "Ozempic, Wegovy and Mounjaro Blood Test",
          handle: "ozempic",
          variants: [
            {
              title: "Default Title",
              price: "99.00",
              ...(compare === undefined ? {} : { compare_at_price: compare }),
            },
          ],
        },
        null,
      ).wasPrice;
    // Above, as the feed held it on 30/12/2026.
    assertEquals(one("135.00"), 135);
    assertEquals(one(135), 135);
    // Equal, below, absent, empty and unreadable are all "no was price".
    for (const none of ["99.00", "98.99", "0.00", null, undefined, "", "soon"])
      assertEquals(one(none), null, String(none));
  },
);

Deno.test(
  "with several options the was price belongs to the cheapest one, never another's",
  () => {
    const read = (variants: StoreProduct["variants"]) =>
      goodbody.read({ title: "A Blood Test", handle: "a", variants }, names)
        .wasPrice;
    assertEquals(
      read([
        { option1: CLINIC, price: "89.00", compare_at_price: "120.00" },
        { option1: NURSE, price: "129.00", compare_at_price: "400.00" },
      ]),
      120,
    );
    // The dearer option is reduced, the price we show is not.
    assertEquals(
      read([
        { option1: CLINIC, price: "89.00", compare_at_price: null },
        { option1: NURSE, price: "129.00", compare_at_price: "160.00" },
      ]),
      null,
    );
    // Two options at the lowest price: the smaller saving is the one shown.
    assertEquals(
      read([
        { option1: CLINIC, price: "89.00", compare_at_price: "150.00" },
        { option1: OWN, price: "89.00", compare_at_price: "99.00" },
      ]),
      99,
    );
    // An option with no price is not on sale and lends no was price.
    assertEquals(
      read([
        { option1: CLINIC, price: "0.00", compare_at_price: "150.00" },
        { option1: NURSE, price: "129.00" },
      ]),
      null,
    );
  },
);

Deno.test("Clinilabs: a result time is read where the text states one", () => {
  const read = (body: string) =>
    STORES["clinilabs"]!.read(
      product([["x", "35.00"]], { body_html: body }),
      null,
    ).turnaround;
  for (const [body, expected] of [
    // Sentences of its feed, 30/12/2026.
    [
      "<p>Ferritin test in London: £35 test price, with same-day results when your sample is taken at our flagship Fitzrovia clinic by 4pm.</p>",
      "Same Day",
    ],
    [
      "<p>Book a same-day slot online at our clinic \u2014 samples taken by 4pm on a working day report the same day.</p>",
      "Same Day",
    ],
    [
      "<p>Taken in person at our flagship Fitzrovia clinic with results in 5 days and no GP referral needed.</p>",
      "5 Days",
    ],
    ["<p>Results within 1 day.</p>", "1 Day"],
    // An appointment, a fast and a supplement say nothing about results.
    ["<p>Book a same-day slot at our Fitzrovia clinic.</p>", undefined],
    ["<p>Fasting for 8\u201312 hours is recommended.</p>", undefined],
    ["<p>Stop biotin 2 days before. HRT affects results.</p>", undefined],
    ["", undefined],
  ] as const)
    assertEquals(read(body), expected, body);
});

Deno.test(
  "Goodbody: foods are counted as foods, allergens as allergens",
  () => {
    const read = (line: string) => {
      const test = goodbody.read(
        product([[CLINIC, "179.00"]], { body_html: facts({ Tests: line }) }),
        names,
      );
      return [test.measures, test.foodCount, test.markers.count];
    };
    // The two lines of its feed, 30/12/2026.
    assertEquals(
      read(
        "IgG antibodies (all four subclasses) to 200 foods and drinks, including gliadin IgG and IgA for gluten grains",
      ),
      ["foods_and_drinks", 200, null],
    );
    assertEquals(
      read("42 allergens by specific IgE: 23 foods and 19 environmental"),
      ["allergens", null, 42],
    );
  },
);
