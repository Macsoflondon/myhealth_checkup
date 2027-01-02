import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The database works out provider_tests.total_expected_cost (migration
 * 20270102174301) and replaces whatever a writer sends, so a price sync that
 * works the total out too is a second rule waiting to disagree. No live sync
 * file writes the column, apart from the ones named below.
 */
const FUNCTIONS = join(process.cwd(), "supabase/functions");
const FOLDERS = [
  "_shared/scrape",
  "promote-provider-tests",
  ...readdirSync(FUNCTIONS).filter((name) => name.startsWith("mhc-")),
];

/**
 * Files that still send a total. The database replaces it, so nothing stored
 * is wrong. Take a file off this list when it stops.
 */
const STILL_SEND = [
  // The history writer of the old price functions, which are kept switched off.
  "_shared/scrape/history.ts",
];

/** A value written into the column: a key of an object, or an assignment. */
const WRITES =
  /\btotal_expected_cost\s*:(?!\s*(?:number|string|unknown|null)\b)|\.total_expected_cost\s*=(?!=)|\["total_expected_cost"\]\s*=(?!=)/;

/** `{ price, total_expected_cost }`. In a select list the name is text. */
const writesShort = (source: string) =>
  /[{,]\s*total_expected_cost\s*[,}]/.test(
    source.replace(/"[^"\n]*"|`[^`]*`/g, '""'),
  );

const files = [
  // EDGE's sync writes through it.
  "_shared/provider-upsert.ts",
  ...FOLDERS.flatMap((folder) =>
    readdirSync(join(FUNCTIONS, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => join(folder, name)),
  ),
];
const writers = files.filter((file) => {
  // Comments mention the column too.
  const code = readFileSync(join(FUNCTIONS, file), "utf8").replace(
    /^\s*(?:\/\/|\*|\/\*).*$/gm,
    "",
  );
  return WRITES.test(code) || writesShort(code);
});

describe("the stored total belongs to the database", () => {
  it("reads the price syncs", () => {
    for (const file of [
      "_shared/scrape/listing-row.ts",
      "_shared/scrape/store-sync.ts",
      "_shared/scrape/store-products.ts",
      "mhc-page-scrape/index.ts",
      "mhc-randox-scrape/index.ts",
      "mhc-lml-scrape/index.ts",
      "_shared/scrape/lola-page-sync.ts",
      "_shared/scrape/lola-catalogue.ts",
      "mhc-shopify-sync/index.ts",
    ])
      expect(files).toContain(file);
  });

  it("no price sync writes total_expected_cost", () => {
    expect(writers.filter((file) => !STILL_SEND.includes(file))).toEqual([]);
  });

  it("the list of files that still send one holds no file that stopped", () => {
    expect(STILL_SEND.filter((file) => !writers.includes(file))).toEqual([]);
  });

  it("recognises a write and leaves a type alone", () => {
    expect(WRITES.test("total_expected_cost: price,")).toBe(true);
    expect(writesShort("{ price, total_expected_cost }")).toBe(true);
    expect(WRITES.test("upd.total_expected_cost = p.price + fee;")).toBe(true);
    expect(WRITES.test('patch["total_expected_cost"] = total;')).toBe(true);
    expect(WRITES.test("total_expected_cost?: number | string | null;")).toBe(
      false,
    );
    expect(WRITES.test("total_expected_cost: number;")).toBe(false);
    expect(WRITES.test('.select("total_expected_cost")')).toBe(false);
    expect(WRITES.test("if (row.total_expected_cost === total)")).toBe(false);
  });
});
