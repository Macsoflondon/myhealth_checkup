import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  mappedMasterIds,
  oppositeGender,
  pickMaster,
  singleVersusPanel,
  takenMasterIds,
  wordKey,
  type ListingRef,
  type MappingRef,
  type MasterRow,
} from "./match.ts";

const master = (
  id: string,
  test_name: string,
  category: string,
  created_at: string,
): MasterRow => ({ id, test_name, category, created_at });

// 260 unrelated masters in the category: more than the old sample of 50.
const crowd = Array.from({ length: 260 }, (_, i) =>
  master(
    `crowd-${i}`,
    `Unrelated marker ${i} zq${i}`,
    "general-health",
    "2026-01-01T00:00:00Z",
  ),
);
const kept = master(
  "kept",
  "Core Health 45",
  "general-health",
  "2025-10-03T01:13:59Z",
);
const listing = {
  test_name: "Core Health 45",
  canonical_category: "general-health",
};

Deno.test("a master is found however many others share its category", () => {
  assertEquals(pickMaster(listing, [...crowd, kept]), "kept");
  assertEquals(pickMaster(listing, [kept, ...crowd]), "kept");
});

Deno.test(
  "after surplus copies are deactivated the kept master still matches",
  () => {
    // Deactivated copies are not in the active list at all.
    assertEquals(pickMaster(listing, [...crowd, kept]), "kept");
    // With copies still active, the oldest one wins every time.
    const copy = master(
      "copy",
      "Core Health 45",
      "general-health",
      "2026-08-23T06:35:12Z",
    );
    assertEquals(pickMaster(listing, [copy, ...crowd, kept]), "kept");
  },
);

Deno.test(
  "the same name in another category is reused, not created again",
  () => {
    const fertility = master(
      "f",
      "Oestradiol Blood Test",
      "fertility",
      "2026-08-23T04:19:35Z",
    );
    assertEquals(
      pickMaster(
        { test_name: "Oestradiol Blood Test", canonical_category: "hormones" },
        [...crowd, fertility],
      ),
      "f",
    );
  },
);

Deno.test("a listing keeps the active master it is already mapped to", () => {
  const other = master(
    "other",
    "Core Health",
    "general-health",
    "2025-01-01T00:00:00Z",
  );
  assertEquals(pickMaster(listing, [other, kept], ["other"]), "other");
  // A mapping to a master that is no longer active is ignored.
  assertEquals(pickMaster(listing, [kept], ["gone"]), "kept");
});

Deno.test(
  "same-word matches stay inside the category; nothing else means create",
  () => {
    const near = master(
      "near",
      "The Core Health 45 Blood Test",
      "general-health",
      "2026-02-01T00:00:00Z",
    );
    const wrongCategory = master(
      "wrong",
      "Core Health 45 Test",
      "thyroid",
      "2025-01-01T00:00:00Z",
    );
    assertEquals(pickMaster(listing, [...crowd, wrongCategory, near]), "near");
    assertEquals(pickMaster(listing, [...crowd, wrongCategory]), null);
    assertEquals(
      pickMaster({ test_name: "|", canonical_category: "x" }, crowd),
      null,
    );
  },
);

Deno.test("curly and straight apostrophes are the same name", () => {
  const m = master(
    "w",
    "Women\u2019s Health Check",
    "womens-health",
    "2025-01-01T00:00:00Z",
  );
  assertEquals(
    pickMaster(
      {
        test_name: "Women's Health Check",
        canonical_category: "general-health",
      },
      [m],
    ),
    "w",
  );
});

// ---- The run of 16/12/2026 03:31 UTC, with the real listings ----

interface Listing extends ListingRef {
  test_name: string;
  canonical_category: string;
  biomarker_count: number | null;
}
const sbt = (
  id: string,
  slug: string,
  test_name: string,
  n: number,
  cat = "sports-performance",
): Listing => ({
  id,
  provider_id: "sports-blood-tests",
  provider_test_id: `sports-blood-tests-${slug}`,
  test_name,
  canonical_category: cat,
  biomarker_count: n,
});
const SPORTS: Listing[] = [
  sbt(
    "f-cf",
    "blood-test-for-female-crossfit-athletes",
    "Blood Test for Female CrossFitters",
    19,
  ),
  sbt(
    "f-run",
    "blood-test-for-female-runners",
    "Blood Test for Female Runners",
    19,
  ),
  sbt(
    "f-cyc",
    "blood-test-for-female-cyclists",
    "Blood Test for Female Cyclists",
    19,
  ),
  sbt(
    "f-tri",
    "blood-test-for-female-triathletes",
    "Blood Test for Female Triathletes",
    19,
  ),
  sbt(
    "f-wl",
    "blood-test-female-weightlifters",
    "Blood Test for Female Weightlifters",
    16,
  ),
  sbt(
    "m-wl",
    "blood-test-for-male-weightlifters",
    "Blood Test for Male Weightlifters",
    17,
  ),
  sbt(
    "m-run",
    "blood-test-for-male-runners",
    "Blood Test for Male Runners",
    18,
  ),
  sbt(
    "m-cf",
    "blood-test-for-male-crossfitters",
    "Blood Test for Male CrossFitters",
    18,
  ),
  sbt(
    "m-tri",
    "blood-test-for-male-triathletes",
    "Blood Test for Male Triathletes",
    18,
  ),
  sbt(
    "m-cyc",
    "blood-test-for-male-cyclists",
    "Blood Test for Male Cyclists",
    18,
  ),
];
const HEART: Listing[] = [
  {
    id: "mc-chol",
    provider_id: "medichecks",
    provider_test_id: "cholesterol-blood-test",
    test_name: "Cholesterol Blood Test",
    canonical_category: "heart",
    biomarker_count: 6,
  },
  {
    id: "cl-hdl",
    provider_id: "clinilabs",
    provider_test_id: "clinilabs-hdl-cholesterol",
    test_name: "HDL Cholesterol Blood Test",
    canonical_category: "heart",
    biomarker_count: 1,
  },
  {
    id: "mc-risk",
    provider_id: "medichecks",
    provider_test_id: "heart-disease-risk-check-blood-test",
    test_name: "Heart Disease Risk Blood Test",
    canonical_category: "heart",
    biomarker_count: 7,
  },
  {
    id: "mc-adv",
    provider_id: "medichecks",
    provider_test_id: "heart-disease-risk-check-plus-blood-test",
    test_name: "Advanced Heart Disease Risk Blood Test",
    canonical_category: "heart",
    biomarker_count: 11,
  },
];

/** The job's loop: pick or create a master, then upsert on (provider, master). */
function promote(
  listings: Listing[],
  masters: MasterRow[] = [],
  mappings: MappingRef[] = [],
) {
  let n = 0;
  for (const row of listings) {
    let id = pickMaster(
      row,
      masters,
      mappedMasterIds(row, mappings),
      takenMasterIds(row, mappings, listings),
    );
    if (!id) {
      id = `new-${++n}`;
      masters.push({
        id,
        test_name: row.test_name,
        category: row.canonical_category,
        created_at: `2026-12-16T03:31:${String(n).padStart(2, "0")}Z`,
        biomarker_count: row.biomarker_count,
      });
    }
    const held = mappings.find(
      (m) => m.provider_id === row.provider_id && m.test_master_id === id,
    );
    if (held)
      Object.assign(held, {
        provider_test_uuid: row.id,
        provider_test_id: row.provider_test_id,
      });
    else
      mappings.push({
        provider_id: row.provider_id,
        test_master_id: id,
        provider_test_uuid: row.id,
        provider_test_id: row.provider_test_id,
      });
  }
  return { masters, mappings, created: n };
}
const nameOfListing = (all: Listing[], uuid: string | null) =>
  all.find((l) => l.id === uuid)?.test_name;

Deno.test(
  "16 Dec: every sports master is named from the listing it maps to",
  () => {
    const { masters, mappings, created } = promote(SPORTS);
    assertEquals(created, 10); // five female, five male, none merged
    assertEquals(mappings.length, 10);
    for (const m of mappings) {
      const masterName = masters.find(
        (x) => x.id === m.test_master_id,
      )?.test_name;
      assertEquals(masterName, nameOfListing(SPORTS, m.provider_test_uuid));
    }
    // The male listing is not on the female master, and the female one kept its own.
    const female = masters.find(
      (x) => x.test_name === "Blood Test for Female CrossFitters",
    )!;
    assertEquals(
      mappings
        .filter((m) => m.test_master_id === female.id)
        .map((m) => m.provider_test_id),
      ["sports-blood-tests-blood-test-for-female-crossfit-athletes"],
    );
    // A second run changes nothing.
    assertEquals(promote(SPORTS, masters, mappings).created, 0);
    assertEquals(mappings.length, 10);
  },
);

Deno.test(
  "16 Dec: HDL cholesterol is not the cholesterol panel, Advanced is not the base test",
  () => {
    const { masters, mappings, created } = promote(HEART);
    assertEquals(created, 4);
    const chol = masters.find((x) => x.test_name === "Cholesterol Blood Test")!;
    assertEquals(
      mappings
        .filter((m) => m.test_master_id === chol.id)
        .map((m) => m.provider_test_id),
      ["cholesterol-blood-test"],
    );
    assertEquals(
      pickMaster(
        {
          test_name: "Blood Test For Advanced Testosterone",
          canonical_category: "hormones",
        },
        [
          master(
            "trt",
            "Advanced TRT (Testosterone Replacement Therapy) Blood Test",
            "hormones",
            "2026-10-28T00:00:00Z",
          ),
          master(
            "t",
            "Testosterone Blood Test",
            "hormones",
            "2026-08-23T00:00:00Z",
          ),
        ],
      ),
      null,
    );
  },
);

Deno.test(
  "opposite gender words never match, even on an existing mapping",
  () => {
    for (const [a, b] of [
      ["Male Hormone Check", "Female Hormone Check"],
      ["Men's Health", "Women\u2019s Health"],
      ["Well Man", "Well Woman"],
      ["His Fertility Test", "Her Fertility Test"],
    ])
      assertEquals(oppositeGender(a, b), true, `${a} / ${b}`);
    assertEquals(
      oppositeGender("Female Hormones", "Female Hormone Check"),
      false,
    );
    assertEquals(
      oppositeGender("Thyroid Check", "Female Thyroid Check"),
      false,
    );
    assertEquals(oppositeGender("Hormone Check", "Thermal Mentor"), false); // whole words only
    // The wrong mapping the 16 Dec run left behind is not honoured.
    const female = master(
      "fem",
      "Blood Test for Female Runners",
      "sports-performance",
      "2026-12-16T03:31:25Z",
    );
    assertEquals(pickMaster(SPORTS[6], [female], ["fem"]), null);
  },
);

Deno.test(
  "a single-analyte test and a panel of the same name stay apart",
  () => {
    assertEquals(singleVersusPanel(1, 6), true);
    assertEquals(singleVersusPanel(6, 1), true);
    assertEquals(singleVersusPanel(1, 1), false);
    assertEquals(singleVersusPanel(6, 11), false);
    assertEquals(singleVersusPanel(1, null), false); // unknown is not evidence
    const panel = {
      ...master(
        "panel",
        "Cholesterol Blood Test",
        "heart",
        "2026-12-16T03:31:33Z",
      ),
      biomarker_count: 6,
    };
    // Exact same name, one analyte: still its own master.
    assertEquals(
      pickMaster(
        {
          test_name: "Cholesterol Blood Test",
          canonical_category: "heart",
          biomarker_count: 1,
        },
        [panel],
      ),
      null,
    );
    assertEquals(
      pickMaster(
        {
          test_name: "Cholesterol Blood Test",
          canonical_category: "heart",
          biomarker_count: 7,
        },
        [panel],
      ),
      "panel",
    );
  },
);

Deno.test(
  "a master another active listing of the provider holds is never overwritten",
  () => {
    const m = master(
      "m1",
      "Vitamin D Test",
      "vitamins",
      "2025-01-01T00:00:00Z",
    );
    const first: ListingRef = {
      id: "a",
      provider_id: "p",
      provider_test_id: "vit-d",
    };
    const second: ListingRef = {
      id: "b",
      provider_id: "p",
      provider_test_id: "vit-d-clinic",
    };
    const mappings: MappingRef[] = [
      {
        provider_id: "p",
        test_master_id: "m1",
        provider_test_uuid: "a",
        provider_test_id: "vit-d",
      },
    ];
    const row = { test_name: "Vitamin D Test", canonical_category: "vitamins" };
    assertEquals(takenMasterIds(second, mappings, [first, second]), ["m1"]);
    assertEquals(
      pickMaster(
        row,
        [m],
        mappedMasterIds(second, mappings),
        takenMasterIds(second, mappings, [first, second]),
      ),
      null,
    );
    // The holder itself, another provider, and a holder that was delisted are free to use it.
    assertEquals(
      pickMaster(
        row,
        [m],
        mappedMasterIds(first, mappings),
        takenMasterIds(first, mappings, [first, second]),
      ),
      "m1",
    );
    assertEquals(
      takenMasterIds({ ...second, provider_id: "q" }, mappings, [
        first,
        second,
      ]),
      [],
    );
    assertEquals(takenMasterIds(second, mappings, [second]), []);
    // A legacy mapping with no uuid is owned through its provider_test_id.
    const legacy: MappingRef[] = [
      {
        provider_id: "p",
        test_master_id: "m1",
        provider_test_uuid: null,
        provider_test_id: "vit-d",
      },
    ];
    assertEquals(takenMasterIds(second, legacy, [first, second]), ["m1"]);
    assertEquals(mappedMasterIds(first, legacy), ["m1"]);
  },
);

Deno.test(
  "word keys ignore order and filler, keep every distinguishing word",
  () => {
    assertEquals(
      wordKey("Testosterone and Cortisol Blood Test"),
      wordKey("Cortisol & Testosterone Test"),
    );
    assertEquals(
      wordKey("HDL Cholesterol Blood Test") ===
        wordKey("Cholesterol Blood Test"),
      false,
    );
    assertEquals(
      wordKey("Cholesterol Profile") === wordKey("Cholesterol Test"),
      false,
    );
    assertEquals(
      wordKey("Core Health 45") === wordKey("Core Health 70"),
      false,
    );
  },
);
