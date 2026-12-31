import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LOLA_PANEL_BIOMARKERS,
  LOLA_VARIANT_SNAPSHOT,
  lolaPriceModel,
  lolaSampleType,
  lolaCollectionFields,
  buildLolaCatalogueSql,
  isLolaTestProduct,
  lolaTurnaround,
} from "../../../supabase/functions/_shared/scrape/lola-catalogue";
import { collectionRoutes } from "@/lib/collection-routes";
import { displayBiomarkerCount } from "@/lib/resolve-test-fields";
import { getAllProviders } from "@/constants/providers";

const EXPECTED_COUNTS: Record<string, number> = {
  "Vital Check 56": 55,
  "Female Hormones Clarity 31": 31,
  "Female Active Boost 39": 39,
  "Male Hormones Clarity 14": 14,
  "Core Health 45": 45,
  Urinalysis: 18,
};

describe("Lola panel biomarker lists", () => {
  it.each(Object.entries(EXPECTED_COUNTS))(
    "%s lists %i markers with no duplicates",
    (name, count) => {
      const list = LOLA_PANEL_BIOMARKERS[name];
      expect(list).toHaveLength(count);
      expect(new Set(list).size).toBe(list.length);
    },
  );

  it.each(Object.entries(LOLA_PANEL_BIOMARKERS))(
    "%s displayed count equals its list length, whatever number is stored",
    (_name, list) => {
      expect(
        displayBiomarkerCount({ biomarker_count: 999, biomarkers_list: list }),
      ).toBe(list.length);
    },
  );

  it("male hormones panel includes TSH", () => {
    expect(LOLA_PANEL_BIOMARKERS["Male Hormones Clarity 14"]).toContain(
      "Thyroid-Stimulating Hormone",
    );
  });
});

describe("Lola turnaround", () => {
  it.each([
    ["Albumin", "2 working days"],
    ["Core Health 45", "2 working days"],
    ["Peak Insights 70", "2-3 working days"],
    ["Urinalysis", "24-48 hours"],
    ["TruAge Test", "3-4 weeks"],
    ["TruHealth Test", "3-4 weeks"],
    ["TruAge + TruHealth Test", "3-4 weeks"],
    ["GutID CMA - Complete Microbiome Assessment", "3-4 weeks"],
    ["GutID CGI - Core Gut Insights", "3-4 weeks"],
  ])("%s → %s", (name, expected) => {
    expect(lolaTurnaround(name)).toBe(expected);
  });

  it("never returns an empty turnaround", () => {
    for (const name of [
      "",
      "Anything new",
      ...Object.keys(LOLA_PANEL_BIOMARKERS),
    ]) {
      expect(lolaTurnaround(name).trim()).not.toBe("");
    }
  });

  it("types no result time for a provider as a whole", () => {
    // The profile page used to print one typed sentence per provider. Each
    // test row carries its own result time, and that is what the site shows.
    // The typed table itself went on 31/12/2026: what is left says who a
    // provider is and nothing else.
    expect(existsSync("src/data/compare/detailedProviders.ts")).toBe(false);
    for (const provider of getAllProviders())
      expect(provider, provider.id).not.toHaveProperty("turnaroundTime");
  });
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

describe("Lola accreditation wording", () => {
  it("no file under src calls Lola's labs NHS-accredited", () => {
    const offenders = walk("src")
      .filter((f) => /\.(ts|tsx|json)$/.test(f))
      .filter((f) => !f.endsWith("lola-catalogue.test.ts"))
      .filter((f) => {
        const text = readFileSync(f, "utf8");
        return /lola/i.test(text) && /NHS-accredited/i.test(text);
      });
    expect(offenders).toEqual([]);
  });

  it("no file under src types an accreditation for Lola", () => {
    // This test used to require the typed sentence "UKAS-accredited
    // laboratories (ISO 15189)". Lola names no laboratory, so the record
    // holds that as a claim and the site shows nothing. Whatever the record
    // shows later, it is the record that shows it.
    const offenders = walk("src")
      .filter((f) => /\.(ts|tsx|json)$/.test(f))
      .filter((f) => !/\.test\.tsx?$/.test(f))
      .filter((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .some(
            (line) =>
              /lola/i.test(line) &&
              /UKAS|ISO[ -]?15189|accredited|CQC/i.test(line),
          ),
      );
    expect(offenders).toEqual([]);
  });
});

describe("Lola price model", () => {
  const models = Object.entries(LOLA_VARIANT_SNAPSHOT).map(
    ([handle, entry]) => ({
      handle,
      ...entry,
      model: lolaPriceModel(entry.variants)!,
    }),
  );

  it.each([
    ["Peak Insights 70", 200],
    ["Vital Check 56", 155],
    ["Core Health 45", 125],
    ["Female Hormones Clarity 31", 120],
    ["Female Active Boost 39", 145],
    ["Male Active Boost 36", 140],
  ])("%s shows the kit price £%i", (name, kit) => {
    const m = models.find((x) => x.testName === name)!.model;
    expect(m.price).toBe(kit);
    expect(m.base_price).toBe(kit);
  });

  it.each(models.map((x) => [x.testName, x] as const))(
    "%s: price is the lowest variant and kit + fee equals each route total",
    (_name, { handle, variants, model }) => {
      const prices = variants.map((v) => Number(v.price));
      expect(model.price).toBe(Math.min(...prices));
      const clinic = variants.find((v) => /clinic/i.test(v.title));
      const home = variants.find((v) => /home visit/i.test(v.title));
      if (clinic)
        expect(model.price + model.clinic_phlebotomy_cost).toBe(
          Number(clinic.price),
        );
      if (home)
        expect(model.price + model.home_phlebotomy_cost).toBe(
          Number(home.price),
        );
      expect(model.clinic_phlebotomy_cost).toBeGreaterThan(0);
      const total = (route: string) =>
        collectionRoutes(
          { ...model, provider_id: handle, sample_type: "venous" },
          [
            {
              provider_id: handle,
              route: "home_kit",
              fee_type: "none",
              fee_amount: null,
            },
          ],
        ).find((offer) => offer.route === route)?.total;
      expect(total("clinic")).toBe(clinic ? Number(clinic.price) : undefined);
      expect(total("home_visit")).toBe(home ? Number(home.price) : undefined);
      expect(total("home_kit")).toBe(
        model.home_kit_available ? model.price : undefined,
      );
    },
  );

  it("derives fees from the variants, not a fixed number", () => {
    const m = lolaPriceModel([
      { title: "Fingerprick", price: "50.00" },
      { title: "Book a venous draw at a clinic", price: "72.50" },
      { title: "Phlebotomist for a Home Visit", price: "90.00" },
    ])!;
    expect(m).toMatchObject({
      price: 50,
      clinic_phlebotomy_cost: 22.5,
      home_phlebotomy_cost: 40,
      home_kit_available: true,
      clinic_visit_available: true,
      home_phlebotomy_option: true,
    });
    // The database works the total out.
    expect(m).not.toHaveProperty("total_expected_cost");
  });

  it("single-variant products keep their price with no fees and carry no flags", () => {
    const m = lolaPriceModel([{ title: "Default Title", price: "39.00" }])!;
    expect(m).toEqual({
      price: 39,
      base_price: 39,
      clinic_phlebotomy_cost: 0,
      home_phlebotomy_cost: 0,
    });
    expect("clinic_visit_available" in m).toBe(false);
    expect("home_kit_available" in m).toBe(false);
    expect("home_phlebotomy_option" in m).toBe(false);
    expect(lolaSampleType(m)).toBeNull();
  });

  it("a posted kit keeps home_kit_available after the scraper merge", () => {
    const m = lolaPriceModel([{ title: "Default Title", price: "299.00" }]);
    const fields = lolaCollectionFields("TruAge Test", "truage-test", m);
    expect(fields.home_kit_available).toBe(true);
    expect(fields.clinic_visit_available).toBe(false);
    expect(fields.sample_type).toBe("Finger-prick");
  });

  it("a single biomarker keeps clinic_visit_available after the scraper merge", () => {
    const m = lolaPriceModel([{ title: "Default Title", price: "29.00" }]);
    const fields = lolaCollectionFields("Albumin", "albumin", m);
    expect(fields.clinic_visit_available).toBe(true);
    expect(fields.home_kit_available).toBe(false);
    expect(fields.sample_type).toBe("Venous");
    expect(fields.home_phlebotomy_option).toBeUndefined();
  });

  it("multi-variant flags override the name-based defaults", () => {
    const m = lolaPriceModel([
      { title: "Fingerprick", price: "125.00" },
      { title: "Book a venous draw at a clinic", price: "160.00" },
      { title: "Phlebotomist for a Home Visit", price: "160.00" },
    ]);
    expect(
      lolaCollectionFields("Core Health 45", "core-health-45", m),
    ).toMatchObject({
      clinic_visit_available: true,
      home_kit_available: true,
      home_phlebotomy_option: true,
      sample_type: "Finger-prick or venous",
    });
  });

  it("migration step 4 base statement touches no flag columns", () => {
    const base = buildLolaCatalogueSql()
      .split("\n")
      .find((l) => l.includes("set base_price = price"))!;
    expect(base).not.toMatch(
      /clinic_visit_available|home_kit_available|home_phlebotomy_option/,
    );
  });
});

describe("Lola product types", () => {
  it.each(["add-on", "Health Check", "biological-age", " Health Check "])(
    "%s is a test",
    (t) => expect(isLolaTestProduct(t)).toBe(true),
  );
  // Product types in Lola's feed on 14/10/2026 that are not tests.
  it.each([
    "Weight loss",
    "Erectile dysfunction",
    "Hair loss",
    "Premature ejaculation",
    "giftcard",
    "",
    null,
    undefined,
  ])("%s is not a test", (t) => expect(isLolaTestProduct(t)).toBe(false));
});
