import { expect, it } from "vitest";
import { holdsWords, searchFilters, wordStartPattern } from "@/lib/search-term";

/** What the database does with the first condition of a filter. */
const finds = (term: string, name: string, step = 0): boolean => {
  const [, kind, pattern] =
    /^test_name\.(imatch|ilike)\.([^,]*)/.exec(searchFilters(term)[step]!) ??
    [];
  return kind === "imatch"
    ? new RegExp(pattern!.replace("\\m", "(?<!\\w)"), "i").test(name)
    : name.toLowerCase().includes(pattern!.slice(1, -1).toLowerCase());
};

it.each([
  ["male hormone", "Female Hormone QuickDraw"],
  ["iron", "Environmental Allergy"],
  ["liver", "Next-day delivery"],
])("a search for %s does not find %s", (term, name) => {
  expect(finds(term, name)).toBe(false);
});

it.each([
  ["male hormone", "Male Hormone Blood Test"],
  ["Male Horm", "Male Hormone Blood Test"],
  ["iron", "Iron Profile"],
  ["Vitamin B12 (Total)", "Vitamin B12 (Total)"],
  [
    "Chol:HDL (Calculation using Cholesterol & HDL Chol)",
    "Chol:HDL (Calculation using Cholesterol & HDL Chol)",
  ],
  ["A+ [new]", "A+ [new] test"],
])("a search for %s finds %s", (term, name) => {
  expect(finds(term, name)).toBe(true);
});

it("looks inside a word when no word starts with the search", () => {
  expect(finds("globin", "Haemoglobin")).toBe(false);
  expect(finds("globin", "Haemoglobin", 1)).toBe(true);
});

it("sends no sign that a filter reads as its own", () => {
  expect(searchFilters('(",%_*\\')).toEqual([]);
  for (const filter of searchFilters('iron",price.gt.0)*%_\\'))
    expect(filter.replaceAll("\\", "")).not.toMatch(/[()"*]/);
});

it("lets no backslash of the visitor's into the pattern", () => {
  // The only backslashes are the code's own: the word start, once a column.
  const [starts, anywhere] = searchFilters("iron\\d\\");
  expect(starts!.split("\\")).toHaveLength(5);
  expect(starts).toContain("test_name.imatch.\\miron[^a-z0-9]+d,");
  expect(anywhere).not.toContain("\\");
});

it.each([
  ["anti tpo", "Anti-TPO Antibodies"],
  ["lipoprotein a", "Lipoprotein(a)"],
  ["vitamin b12 active", "Vitamin B12 (Active)"],
  ["omega-3", "Advanced Diet with Omega 3"],
  ["Basophils (%)", "Basophils %"],
  ["A+ [new]", "A+ [new]"],
])("the words %s are in %s, whatever signs part them", (words, text) => {
  expect(holdsWords(text, words)).toBe(true);
});

it("keeps a sign that says what is measured, and never matches everything", () => {
  expect(holdsWords("Basophils", "Basophils %")).toBe(false);
  expect(holdsWords("Cobalt", "ALT")).toBe(false);
  for (const nothing of ["", " () ", "-", "%"])
    expect(wordStartPattern(nothing)).toBe("");
});
