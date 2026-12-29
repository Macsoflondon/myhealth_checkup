import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  BiomarkerNames,
  compareBiomarkerLists,
  type HubRow,
  loadBiomarkerNames,
} from "./biomarker-names.ts";

const row = (
  id: string,
  name: string,
  extra: Partial<HubRow> = {},
): HubRow => ({
  id,
  name,
  abbreviation: null,
  synonyms: null,
  status: "active",
  canonical_id: null,
  ...extra,
});

export const HUB: HubRow[] = [
  row("psa", "PSA", { synonyms: ["Total PSA", "Prostate-Specific Antigen"] }),
  row("fpsa", "Free PSA"),
  row("psar", "Free PSA / Total PSA Ratio", {
    synonyms: ["Ratio of free to total PSA"],
  }),
  row("tt", "Total Testosterone", { synonyms: ["Testosterone"] }),
  row("ft", "Free Testosterone"),
  row("tsh", "Thyroid-Stimulating Hormone", { abbreviation: "TSH" }),
  row("ft4", "Free T4"),
  row("hdl", "HDL Cholesterol", { synonyms: ["HDL"] }),
  row("crp", "High-Sensitivity CRP (hs-CRP)", { synonyms: ["hs-CRP"] }),
  row("lh", "Luteinising Hormone", { abbreviation: "LH" }),
  row("old", "Luteinizing Hormone", {
    status: "duplicate",
    canonical_id: "lh",
  }),
  row("lost", "Orphan", { status: "duplicate" }),
  row("zn", "Zinc", { abbreviation: "ZN" }),
];

Deno.test(
  "a label resolves through its name, synonym, abbreviation or brackets, as in the database",
  () => {
    const names = new BiomarkerNames(HUB);
    assertEquals(names.resolve("  Testosterone "), "tt");
    assertEquals(names.resolve("total testosterone"), "tt");
    assertEquals(names.resolve("TSH"), "tsh");
    assertEquals(names.resolve("TSH (thyroid-stimulating hormone)"), "tsh");
    assertEquals(names.resolve("Free T4 (free thyroxine)"), "ft4");
    // A merged entry stands for the one it was merged into.
    assertEquals(names.resolve("Luteinizing Hormone (LH)"), "lh");
    // A duplicate with nowhere to go, a general word and an unknown label.
    assertEquals(names.resolve("Orphan"), null);
    assertEquals(names.resolve("ratio"), null);
    assertEquals(names.resolve("Kryptonite"), null);
    assertEquals(names.resolve(""), null);
  },
);

Deno.test(
  "a short abbreviation in brackets needs the words before it to agree",
  () => {
    const names = new BiomarkerNames(HUB);
    assertEquals(names.resolve("Zinc, serum (ZN)"), "zn");
    assertEquals(names.resolve("Something else (ZN)"), null);
  },
);

Deno.test("lists are compared by marker, not by wording or order", () => {
  const names = new BiomarkerNames(HUB);
  assertEquals(
    compareBiomarkerLists(
      ["Testosterone", "HDL", "Luteinizing Hormone"],
      ["LH", "HDL cholesterol", "Total testosterone"],
      names,
    ),
    { same: true, onlyStored: [], onlyProvider: [] },
  );
  assertEquals(
    compareBiomarkerLists(
      ["Total PSA", "Free PSA", "Ratio of free to total PSA"],
      ["Prostate-specific antigen (PSA)"],
      names,
    ),
    {
      same: false,
      onlyStored: ["Free PSA", "Ratio of free to total PSA"],
      onlyProvider: [],
    },
  );
  // Unknown labels compare on their plain words, British or American.
  assertEquals(
    compareBiomarkerLists(["Haem-X (level 2)"], ["hem x level 2"], names).same,
    true,
  );
  assertEquals(
    compareBiomarkerLists(["Marker A"], ["Marker B"], names).same,
    false,
  );
  // An allergen's laboratory code is not part of its name. B-12 is a name.
  assertEquals(
    compareBiomarkerLists(["Potato"], ["F-35 Potato"], names).same,
    true,
  );
  assertEquals(
    compareBiomarkerLists(["Potato"], ["B-12 Potato"], names).same,
    false,
  );
  const allergens = new BiomarkerNames([row("cat", "E-01 Cat epithelium")]);
  assertEquals(allergens.key("Cat epithelium"), "cat");
});

Deno.test(
  "the library is read in pages, and a failed read gives null rather than false differences",
  async () => {
    const many = Array.from({ length: 1200 }, (_, i) =>
      row(String(i).padStart(4, "0"), `Marker ${i}`),
    );
    const asked: number[] = [];
    const db = (fail: boolean) => ({
      from: () => ({
        select: () => ({
          order: () => ({
            range: (from: number, to: number) => {
              asked.push(from);
              return Promise.resolve(
                fail && from > 0
                  ? { data: null, error: { message: "timeout" } }
                  : { data: many.slice(from, to + 1), error: null },
              );
            },
          }),
        }),
      }),
    });
    const names = await loadBiomarkerNames(db(false));
    assertEquals([names?.size, asked], [1200, [0, 1000]]);
    assertEquals(await loadBiomarkerNames(db(true)), null);
  },
);
