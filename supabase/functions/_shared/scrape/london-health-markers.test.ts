import { assertEquals } from "jsr:@std/assert@1.0.19";
import { BiomarkerNames, type HubRow } from "./biomarker-names.ts";
import { parseLondonHealthMarkers } from "./london-health-markers.ts";

// The layouts are the provider's own, the wording around them is not.
const known = [
  "Creatinine",
  "Urea",
  "Uric acid",
  "Calcium",
  "Albumin",
  "Magnesium",
  "Total cholesterol",
  "Cholesterol",
  "HDL",
  "LDL",
  "Triglycerides",
  "Non-HDL cholesterol",
  "Cholesterol:HDL ratio",
  "ApoB",
  "HbA1c",
  "Haemoglobin",
  "Red blood cells",
  "White blood cells",
  "Platelets",
  "PSA",
  "Ferritin",
  "Serum ferritin",
  "Vitamin D",
  "Folate",
  "Progesterone",
  "Cortisol",
  "Free T4",
  "Free T3",
  "TSH",
  "FSH",
  "LH",
  "Oestradiol",
  "hs-CRP",
];
const names = new BiomarkerNames(
  known.map((name, i): HubRow => ({
    id: String(i),
    name,
    abbreviation: null,
    synonyms: name === "PSA" ? ["Prostate-specific antigen"] : null,
    status: "active",
    canonical_id: null,
  })),
);
const read = (title: string, body_html: string | null) =>
  parseLondonHealthMarkers({ title, body_html }, names);
const faq = `<h2>Frequently Asked Questions</h2><h3>What else is there?</h3>
  <p>Our other panel measures 11 biomarkers.</p><ul><li>Zinc</li></ul>`;

Deno.test("one marker a line, with the number checked against the page", () => {
  const body = `<p>Check five kidney and metabolic markers with an at-home test.</p>
    <h2>Biomarkers included</h2><ul>
    <li><strong>Creatinine:</strong> cleared by the kidneys</li>
    <li><strong>Urea:</strong> left over from protein, also cleared there</li>
    <li><strong>Uric acid:</strong> found in some foods. High levels matter.</li>
    <li><strong>Calcium:</strong> a mineral</li>
    <li><strong>Albumin:</strong> a protein, made by the liver</li></ul>
    <h2>Who this test is for</h2><ul><li>Anyone, really</li></ul>${faq}`;
  assertEquals(read("Kidney Test Kit – Creatinine & Urea", body), {
    list: ["Creatinine", "Urea", "Uric acid", "Calcium", "Albumin"],
    count: 5,
    reason: "",
  });
  // A line goes missing: the list no longer adds up, so it is not used.
  const short = body.replace(/<li><strong>Albumin[\s\S]*?<\/li>/, "");
  assertEquals(read("Kidney Test", short).list, null);
  assertEquals(read("Kidney Test", short).count, 5);
});

Deno.test(
  "two markers can share a line, and brackets are kept with their name",
  () => {
    assertEquals(
      read(
        "Menopause Panel (5 Biomarkers)",
        `<h2>What does this test measure?</h2><ul>
       <li> <strong>FSH (follicle-stimulating hormone)</strong> and <strong>LH (luteinising hormone):</strong> both rise</li>
       <li><strong>Oestradiol:</strong> falls</li>
       <li><strong>TSH and free T4:</strong> thyroid, mood and heat</li></ul>`,
      ).list,
      [
        "FSH (follicle-stimulating hormone)",
        "LH (luteinising hormone)",
        "Oestradiol",
        "TSH",
        "Free T4",
      ],
    );
  },
);

Deno.test("grouped lines are read as markers only when they add up", () => {
  const grouped = (heading: string) => `<h2>${heading}</h2><ul>
    <li>Cholesterol (6): total cholesterol, LDL, HDL, non-HDL cholesterol, cholesterol:HDL ratio and triglycerides</li>
    <li>HbA1c (1): your average over 2–3 months</li>
    <li>Blood count (4): haemoglobin, red blood cells, white blood cells and platelets</li></ul>`;
  assertEquals(
    read("Metabolic", grouped("What's tested (11 biomarkers)")).list?.length,
    11,
  );
  const health = `<h2>What's tested (6 biomarkers)</h2><ul>
    <li><strong>Cholesterol (lipid profile):</strong> total cholesterol and HDL</li>
    <li><strong>Kidney function:</strong> creatinine, urea and calcium (albumin is shared with the liver markers)</li>
    <li><strong>Inflammation:</strong> hs-CRP</li></ul>`;
  assertEquals(read("Health Check", health).list, [
    "Total cholesterol",
    "HDL",
    "Creatinine",
    "Urea",
    "Calcium",
    "hs-CRP",
  ]);
  assertEquals(
    read("Health Check", health.replace("6 biomarkers", "9 biomarkers")).list,
    null,
  );
  // With no number to check against, the headings are not taken for markers.
  assertEquals(
    read("Health Check", health.replace(" (6 biomarkers)", "")).list?.length,
    6,
  );
  assertEquals(
    read(
      "Health Check",
      "<h2>What's tested</h2><ul><li><strong>Liver function:</strong> how well it works, day to day</li></ul>",
    ).list,
    null,
  );
});

Deno.test("a single marker is read from the sentence that names it", () => {
  for (const [title, body, expected] of [
    [
      "PSA Kit, Total PSA",
      "<p>Measure your prostate-specific antigen (PSA) level with an at-home finger-prick test.</p>",
      ["Prostate-specific antigen (PSA)"],
    ],
    [
      "Day 21 Check",
      "<p>For day 21.</p><h2>What does a day 21 test measure?</h2><p>It rises later. This test measures progesterone only.</p>",
      ["Progesterone"],
    ],
    [
      "Cortisol Test",
      "<h2>What does the cortisol test measure?</h2><p>This test measures the cortisol level in your blood sample. It varies.</p>",
      ["Cortisol"],
    ],
    [
      "Ferritin Kit",
      "<p>Check your iron stores with an at-home test.</p><h2>What is tested?</h2><p><a href='/x'>Serum ferritin</a>, a measure of stores.</p>",
      ["Serum ferritin"],
    ],
    [
      "Folate Kit",
      "<h2>Parameter tested with this kit</h2> <p><em>Folate (Vitamin B9)</em></p><p>More.</p>",
      ["Folate (Vitamin B9)"],
    ],
    [
      "Electrolytes",
      "<p>Low levels matter.</p><p>An electrolyte test is common.</p><p>This test gives you the levels of Calcium and Magnesium in your blood.</p>",
      ["Calcium", "Magnesium"],
    ],
    [
      "Lipids",
      "<p>Post it back. Your lipid profile report includes total cholesterol, HDL, LDL, triglycerides, non-HDL cholesterol and your cholesterol:HDL ratio. Most are quick.</p>",
      [
        "Total cholesterol",
        "HDL",
        "LDL",
        "Triglycerides",
        "Non-HDL cholesterol",
        "Cholesterol:HDL ratio",
      ],
    ],
  ] as const)
    assertEquals(read(title, body).list, [...expected], title);
});

Deno.test("a title lists the markers when the page does not", () => {
  assertEquals(
    read(
      "Heart Test (ApoB, Cholesterol, LDL, HDL, Triglycerides)",
      "<p>About hearts.</p>",
    ).list,
    ["ApoB", "Cholesterol", "LDL", "HDL", "Triglycerides"],
  );
  assertEquals(
    read(
      "Nutrients Test (UK) | Vitamin D, Ferritin & Folate",
      "<p>Check three key nutrients. By checking these three markers you learn more.</p>",
    ).list,
    ["Vitamin D", "Ferritin", "Folate"],
  );
});

Deno.test(
  "nothing is guessed: prose, unnamed panels and other products never become markers",
  () => {
    // Ten stated, none named.
    assertEquals(
      read(
        "Fatigue Kit (10 Biomarkers)",
        "<p>Check your iron levels and blood health.</p>",
      ),
      {
        list: null,
        count: 10,
        reason: "the page states 10 biomarkers but does not name them",
      },
    );
    // Words the library does not know are not markers.
    assertEquals(
      read(
        "Hormones",
        "<p>Check your testosterone and the protein that carries it with an at-home test.</p>",
      ).list,
      null,
    );
    assertEquals(
      read(
        "Food Test | At-Home Collection & 286-Antigen Report",
        "<p>Measure your IgG response to 286 foods with one test.</p>",
      ).list,
      null,
    );
    // The FAQ and other products' numbers are not this product's.
    assertEquals(
      read("Tube and lancets", `<p>Only order if told to.</p>${faq}`),
      {
        list: null,
        count: null,
        reason: "the page does not itemise what is measured",
      },
    );
    for (const body of [null, "", "  "])
      assertEquals(
        read("Empty", body).reason,
        "the provider publishes no description",
      );
    // Without the library, a sentence cannot be checked, so it is not used.
    assertEquals(
      parseLondonHealthMarkers(
        {
          title: "Cortisol",
          body_html: "<p>Measure your cortisol level with an at-home test.</p>",
        },
        null,
      ).list,
      null,
    );
  },
);
