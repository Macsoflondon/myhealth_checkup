import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeProviderId } from "@/constants/providers";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

/**
 * What a provider's page says about its range and where a sample is given.
 * Every figure is counted from the provider's listed tests
 * (unified_provider_tests), so it cannot contradict the tests shown below it.
 */
export interface ProviderListingFacts {
  /** Listed tests that can be bought on their own. */
  tests: number;
  /** Listed add-ons, bought with another test. */
  addOns: number;
  /** Of `tests`, how many the provider sells with each way to give a sample. */
  homeKit: number;
  clinicVisit: number;
  nurseVisit: number;
}

/** The figures, and every listed test by name for a visitor with no script. */
export interface ProviderListing extends ProviderListingFacts {
  names: { id: string; name: string }[];
}

export interface ProviderListingRow {
  is_addon?: boolean | null;
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  /** jsonb list of "home_kit", "clinic_visit" and "home_visit", or null. */
  location_options?: unknown;
}

const offersNurseVisit = (row: ProviderListingRow): boolean =>
  Array.isArray(row.location_options) &&
  row.location_options.includes("home_visit");

/** Counts only what a row states. A flag that is empty counts for nothing. */
export function summariseProviderListing(
  rows: readonly ProviderListingRow[],
): ProviderListingFacts {
  const tests = rows.filter((row) => row.is_addon !== true);
  return {
    tests: tests.length,
    addOns: rows.length - tests.length,
    homeKit: tests.filter((row) => row.home_kit_available === true).length,
    clinicVisit: tests.filter((row) => row.clinic_visit_available === true)
      .length,
    nurseVisit: tests.filter(offersNurseVisit).length,
  };
}

export function fetchProviderListingFacts(
  providerId: string,
): Promise<ProviderListing> {
  const id = normalizeProviderId(providerId);
  return publicCatalogueRead(`provider-listing:${id}`, async () => {
    const { data, error } = await supabase
      .from("unified_provider_tests")
      .select(
        "id, test_name, is_addon, home_kit_available, clinic_visit_available, location_options",
      )
      .eq("provider_id", id)
      .order("test_name");
    if (error) throw error;
    return {
      ...summariseProviderListing(data ?? []),
      names: (data ?? []).flatMap((row) =>
        row.id && row.test_name ? [{ id: row.id, name: row.test_name }] : [],
      ),
    };
  });
}

/** Shared by the provider route's loader and the page. */
export const providerListingFactsQuery = (providerId: string) =>
  queryOptions({
    queryKey: [
      "provider-listing-facts",
      normalizeProviderId(providerId),
    ] as const,
    queryFn: () => fetchProviderListingFacts(providerId),
    staleTime: 10 * 60 * 1000,
  });

/**
 * The lines the page prints, in plain words. Empty when the provider lists no
 * test: the page then shows no facts at all.
 */
export function providerListingLines(
  facts: ProviderListingFacts | null | undefined,
): { range: string; collection: string[] } | null {
  if (!facts || facts.tests + facts.addOns === 0) return null;
  const count = (n: number, one: string, many: string) =>
    `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
  const range =
    facts.addOns > 0
      ? `${count(facts.tests, "test", "tests")} and ${count(facts.addOns, "add-on", "add-ons")}`
      : count(facts.tests, "test", "tests");
  const of = (n: number) =>
    `${n.toLocaleString("en-GB")} of ${count(facts.tests, "test", "tests")}`;
  return {
    range,
    collection: [
      ...(facts.homeKit > 0 ? [`Home kit: ${of(facts.homeKit)}`] : []),
      ...(facts.clinicVisit > 0
        ? [`Clinic visit: ${of(facts.clinicVisit)}`]
        : []),
      ...(facts.nurseVisit > 0
        ? [`Nurse visit at home: ${of(facts.nurseVisit)}`]
        : []),
    ],
  };
}
