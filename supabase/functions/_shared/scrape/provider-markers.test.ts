import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  clinilabsSingleMarker,
  countQualifier,
  parseGoodbodyMarkers,
  splitMarkerList,
} from "./provider-markers.ts";

const facts = (label: string, text: string, extra = "") =>
  `<p>Intro</p><h2>Key facts</h2><ul><li><strong>Price:</strong> £49</li>
   <li>\n<strong>${label}:</strong> ${text}</li><li><strong>Results:</strong> 3 days</li></ul>${extra}`;

Deno.test(
  "a Measures line becomes one entry per marker when it matches the stated count",
  () => {
    assertEquals(
      parseGoodbodyMarkers(
        facts(
          "Measures",
          "ALT, gamma GT, ALP, total bilirubin, albumin, globulin and total protein; all seven are reported from the finger-prick sample",
        ),
        7,
      ).list,
      [
        "ALT",
        "Gamma GT",
        "ALP",
        "Total bilirubin",
        "Albumin",
        "Globulin",
        "Total protein",
      ],
    );
    assertEquals(
      parseGoodbodyMarkers(
        facts(
          "Measures",
          "total cholesterol, HDL, LDL, non-HDL cholesterol, total cholesterol to HDL ratio and triglycerides, all in mmol/L",
        ),
        6,
      ).list?.length,
      6,
    );
    assertEquals(
      parseGoodbodyMarkers(
        facts(
          "Measures",
          "total cholesterol, HDL, LDL, non-HDL, total cholesterol to HDL ratio, triglycerides, apolipoprotein B, apolipoprotein A1, ApoB to ApoA1 ratio, lipoprotein(a) and PLAC activity",
        ),
        11,
      ).list?.slice(-3),
      ["ApoB to ApoA1 ratio", "Lipoprotein(a)", "PLAC activity"],
    );
  },
);

Deno.test("single-analyte tests store the analyte itself", () => {
  assertEquals(
    parseGoodbodyMarkers(
      facts(
        "Measures",
        "anti-Mullerian hormone (AMH), reported in pmol/L against age-specific ranges",
      ),
      1,
    ).list,
    ["Anti-Mullerian hormone (AMH)"],
  );
  assertEquals(
    parseGoodbodyMarkers(
      facts("Measures", "HbA1c (glycated haemoglobin), reported in mmol/mol"),
      1,
    ).list,
    ["HbA1c (glycated haemoglobin)"],
  );
  assertEquals(
    parseGoodbodyMarkers(
      facts(
        "Measures",
        "quantitative serum beta-hCG, the exact level of pregnancy hormone rather than just positive or negative",
      ),
      1,
    ).list,
    ["Quantitative serum beta-hCG"],
  );
  assertEquals(
    parseGoodbodyMarkers(
      facts(
        "Reports",
        "ABO blood group (A, B, AB or O) and RhD status (positive or negative)",
      ),
      1,
    ).list,
    ["ABO blood group and RhD status"],
  );
});

Deno.test("commas and 'and' inside brackets do not split a marker", () => {
  assertEquals(
    splitMarkerList(
      "iron, total iron binding capacity (TIBC, UIBC and more) and eGFR",
    ),
    ["Iron", "Total iron binding capacity (TIBC, UIBC and more)", "eGFR"],
  );
});

Deno.test(
  "no list is returned when the text does not account for the stated count",
  () => {
    for (const [label, text, count] of [
      [
        "Measures",
        "five protein markers (including PSA and free PSA) plus more than 100 genetic markers, combined with your age",
        100,
      ],
      [
        "Tests",
        "295 individual allergens plus total IgE: tree, grass and weed pollens",
        300,
      ],
      ["Analyses", "circulating tumour DNA across 74 genes", 74],
      ["Measures", "ferritin and iron", 5],
    ] as const)
      assertEquals(
        parseGoodbodyMarkers(facts(label, text), count).list,
        null,
        text,
      );
    assertEquals(parseGoodbodyMarkers(null, 3).list, null);
    assertEquals(parseGoodbodyMarkers("<p>No key facts</p>", null).list, null);
  },
);

Deno.test(
  "a 'grouped below' panel reads the Area and Markers table and never names uncounted indices",
  () => {
    const table = `<table><thead><tr><th>Area</th><th>Markers</th></tr></thead><tbody>
    <tr><td>Prostate</td><td>PSA</td></tr>
    <tr><td>Kidneys</td><td>Creatinine, eGFR, sodium</td></tr>
    <tr><td>Full blood count</td><td>Haemoglobin, red cells, white cells, platelets and the 11 related indices</td></tr>
    </tbody></table>
    <table><tr><th>Test</th><th>Markers</th><th>Price</th></tr><tr><td>General Health</td><td>20</td><td>£69</td></tr></table>`;
    const parsed = parseGoodbodyMarkers(
      facts("Markers", "19, grouped below", table),
      19,
    );
    assertEquals(parsed.list, [
      "PSA",
      "Creatinine",
      "eGFR",
      "Sodium",
      "Haemoglobin",
      "Red cells",
      "White cells",
      "Platelets",
    ]);
    assertEquals(
      parsed.reason,
      "8 named, 11 counted but not named by the provider",
    );
    // A table that does not add up to the stated count is not used.
    assertEquals(
      parseGoodbodyMarkers(facts("Markers", "30, grouped below", table), 30)
        .list,
      null,
    );
  },
);

Deno.test(
  "Clinilabs single-marker products give the analyte from the title",
  () => {
    const product = (
      handle: string,
      title: string,
      product_type = "Single Marker",
    ) => ({ handle, title, product_type });
    assertEquals(
      clinilabsSingleMarker(
        product("amylase-blood-test", "Amylase Blood Test"),
      ),
      "Amylase",
    );
    assertEquals(
      clinilabsSingleMarker(
        product(
          "creatine-kinase-blood-test",
          "Creatine Kinase (CK) Blood Test",
        ),
      ),
      "Creatine Kinase (CK)",
    );
    assertEquals(
      clinilabsSingleMarker(product("igf-1-blood-test", "IGF-1 Blood Test")),
      "IGF-1",
    );
    assertEquals(
      clinilabsSingleMarker(
        product("toxoplasmosis-blood-test", "Toxoplasmosis Blood Test"),
      ),
      "Toxoplasma gondii IgG and IgM antibodies",
    );
    // A panel is never treated as one analyte.
    assertEquals(
      clinilabsSingleMarker(
        product("well-man", "Well Man Blood Test", "Blood Test"),
      ),
      null,
    );
  },
);

Deno.test("a remark beside a marker is not part of its name", () => {
  assertEquals(
    splitMarkerList(
      "NAD+ (the oxidised form), NADH (the reduced form) and the NAD+ to NADH ratio",
    ),
    ["NAD+", "NADH", "NAD+ to NADH ratio"],
  );
  // The full name of a marker is.
  assertEquals(splitMarkerList("TSH (thyroid-stimulating hormone), PSA"), [
    "TSH (thyroid-stimulating hormone)",
    "PSA",
  ]);
});

Deno.test("a count keeps the word the provider puts before it", () => {
  for (const [before, expected] of [
    ["Up to ", "up to"],
    ["Over ", "over"],
    ["measures more than ", "over"],
    ["At least ", "at least"],
    ["", null],
    ["Moreover ", null],
    ["Follow up to see ", null],
  ] as const)
    assertEquals(countQualifier(before), expected, before);
});
