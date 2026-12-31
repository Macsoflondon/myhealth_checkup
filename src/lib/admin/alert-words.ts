import { providerName } from "@/lib/os/format";

/**
 * Plain words for what a scraper alert stores. A type nobody gave words to
 * shows its stored name with spaces.
 */
const TYPES: Record<string, string> = {
  below_floor: "Fewer tests than expected",
  broken_url: "Test page not found",
  denied_call_burst: "Many refused calls",
  no_data: "No test listed",
  scrape_failed: "Price sync failed",
  sudden_drop: "Sharp fall in tests",
};

export const alertWords = (type: string): string =>
  Object.hasOwn(TYPES, type) ? TYPES[type]! : type.replace(/[_-]+/g, " ");

/** The alerts that count a provider's listed tests. */
const COUNTS_TESTS = new Set(["below_floor", "no_data", "sudden_drop"]);
export const countsTests = (type: string): boolean => COUNTS_TESTS.has(type);

/**
 * Who an alert is about. Its provider column also holds "user:<id>" and
 * "network:<reference>" for a run of refused calls.
 */
export function alertSubject(id: string): string {
  const [kind, reference] = id.split(/:(.*)/s);
  if (kind === "user" && reference) return `Account ${reference.slice(0, 8)}`;
  if (kind === "network" && reference) return `Network ${reference}`;
  return providerName(id);
}
