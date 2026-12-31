import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { sanitiseSearchTerm } from "@/lib/search-term";
import { supabase } from "@/integrations/supabase/client";
import { allRows } from "../../supabase/functions/_shared/all-rows";
import type { Database } from "@/integrations/supabase/types";

/**
 * Read-only access to the live biomarker library
 * (`public.biomarker_library_public`) and the provider-test → biomarker links
 * (`public.provider_test_biomarkers`). The database is the single source of
 * truth; the static files in src/components/biomarker-library are unused.
 */

type BiomarkerLibraryRow = Omit<
  Database["public"]["Views"]["biomarker_library_public"]["Row"],
  "related_articles" | "reviewed_by" | "updated_at"
>;

export interface LibraryEntry {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  abbreviation: string | null;
  description: string | null;
  whatItMeasures: string | null;
  whyItMatters: string | null;
  whatAffectsIt: string | null;
  whenToRetest: string | null;
  clinicalSignificance: string | null;
  unit: string | null;
  normalRangeMale: string | null;
  normalRangeFemale: string | null;
  referenceRanges: unknown;
  synonyms: string[];
  biomaterial: string | null;
  bodySystem: string | null;
  lastReviewedAt: string | null;
  testCount: number;
  providerCount: number;
}

const BIOMARKER_PAGE_SIZE = 48;

const LIBRARY_COLUMNS =
  "id, slug, biomarker_name, category, abbreviation, description, what_it_measures, why_it_matters, what_affects_it, when_to_retest, clinical_significance, unit_of_measurement, normal_range_male, normal_range_female, reference_ranges, synonyms, biomaterial, body_system, last_reviewed_at, test_count, provider_count";

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

function toLibraryEntry(row: BiomarkerLibraryRow): LibraryEntry | null {
  if (!row.id || !row.slug || !row.biomarker_name) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.biomarker_name,
    category: clean(row.category),
    abbreviation: clean(row.abbreviation),
    description: clean(row.description),
    whatItMeasures: clean(row.what_it_measures),
    whyItMatters: clean(row.why_it_matters),
    whatAffectsIt: clean(row.what_affects_it),
    whenToRetest: clean(row.when_to_retest),
    clinicalSignificance: clean(row.clinical_significance),
    unit: clean(row.unit_of_measurement),
    normalRangeMale: clean(row.normal_range_male),
    normalRangeFemale: clean(row.normal_range_female),
    referenceRanges: row.reference_ranges,
    synonyms: (row.synonyms ?? []).filter((s) => s.trim().length > 0),
    biomaterial: clean(row.biomaterial),
    bodySystem: clean(row.body_system),
    lastReviewedAt: row.last_reviewed_at,
    testCount: row.test_count ?? 0,
    providerCount: row.provider_count ?? 0,
  };
}

/**
 * PostgREST `or` filter for name, abbreviation (partial, case-insensitive)
 * and synonyms (array element match in the typed, lower and title case).
 */
export function buildSearchFilter(term: string): string | null {
  const safe = sanitiseSearchTerm(term);
  if (!safe) return null;
  const titled = safe.charAt(0).toUpperCase() + safe.slice(1).toLowerCase();
  const variants = Array.from(new Set([safe, safe.toLowerCase(), titled]));
  return [
    `biomarker_name.ilike.*${safe}*`,
    `abbreviation.ilike.*${safe}*`,
    ...variants.map((v) => `synonyms.cs.{"${v}"}`),
  ].join(",");
}

export interface LibraryPage {
  entries: LibraryEntry[];
  total: number;
  nextOffset: number | null;
}

/**
 * Categories holding allergen extracts and infection markers rather than
 * physiological biomarkers. They are listed after the biomarker library.
 */
const NON_BIOMARKER_CATEGORIES = [
  "Allergy & Immunology",
  "Infectious Disease",
] as const;
export type LibraryScope = "biomarkers" | "other";

const NON_BIOMARKER_FILTER = `(${NON_BIOMARKER_CATEGORIES.map((c) => `"${c}"`).join(",")})`;

async function fetchLibraryPage(params: {
  search: string;
  category: string;
  offset: number;
  scope?: LibraryScope;
}): Promise<LibraryPage> {
  let query = supabase
    .from("biomarker_library_public")
    .select(LIBRARY_COLUMNS, { count: "exact" })
    .order("category", { ascending: true, nullsFirst: false })
    .order("biomarker_name", { ascending: true })
    .range(params.offset, params.offset + BIOMARKER_PAGE_SIZE - 1);
  if (params.category) query = query.eq("category", params.category);
  else if (params.scope === "other")
    query = query.in("category", [...NON_BIOMARKER_CATEGORIES]);
  else if (params.scope === "biomarkers")
    query = query.or(
      `category.is.null,category.not.in.${NON_BIOMARKER_FILTER}`,
    );
  const filter = buildSearchFilter(params.search);
  if (filter) query = query.or(filter);
  const { data, error, count } = await query;
  if (error) throw error;
  const entries = (data ?? []).flatMap((row) => {
    const entry = toLibraryEntry(row);
    return entry ? [entry] : [];
  });
  const total = count ?? entries.length;
  const next = params.offset + BIOMARKER_PAGE_SIZE;
  return { entries, total, nextOffset: next < total ? next : null };
}

/** Every category, from every row: 25 over 1,583 biomarkers on 31/12/2026. */
export async function fetchLibraryCategories(): Promise<string[]> {
  const rows = await allRows<{ category: string | null }>((from, to) =>
    supabase
      .from("biomarker_library_public")
      .select("category")
      .not("category", "is", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
  const set = new Set<string>();
  rows.forEach((r) => {
    const c = clean(r.category);
    if (c) set.add(c);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

async function fetchLibraryEntryBySlug(
  slug: string,
): Promise<LibraryEntry | null> {
  const { data, error } = await supabase
    .from("biomarker_library_public")
    .select(LIBRARY_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data ? toLibraryEntry(data) : null;
}

export const libraryPagesQuery = (
  search: string,
  category: string,
  scope: LibraryScope = "biomarkers",
) =>
  infiniteQueryOptions({
    queryKey: ["biomarker-library", "pages", search, category, scope],
    queryFn: ({ pageParam }) =>
      fetchLibraryPage({ search, category, offset: pageParam, scope }),
    initialPageParam: 0,
    getNextPageParam: (last: LibraryPage) => last.nextOffset ?? undefined,
  });

export const libraryCategoriesQuery = () =>
  queryOptions({
    queryKey: ["biomarker-library", "categories"],
    queryFn: fetchLibraryCategories,
  });

export const libraryEntryQuery = (slug: string) =>
  queryOptions({
    queryKey: ["biomarker-library", "entry", slug],
    queryFn: () => fetchLibraryEntryBySlug(slug),
  });

export const biomarkerLibraryHref = (slug: string): string =>
  `/biomarker-database?biomarker=${encodeURIComponent(slug)}`;

// ---------- provider test chips ----------

export interface TestBiomarkerChip {
  label: string;
  entry: Pick<
    LibraryEntry,
    "slug" | "name" | "description" | "category"
  > | null;
}

async function fetchTestBiomarkerChips(
  providerTestId: string,
): Promise<TestBiomarkerChip[]> {
  const { data: links, error } = await supabase
    .from("provider_test_biomarkers")
    .select("raw_label, biomarker_id")
    .eq("provider_test_id", providerTestId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;
  const rows = links ?? [];
  const ids = Array.from(
    new Set(rows.flatMap((r) => (r.biomarker_id ? [r.biomarker_id] : []))),
  );
  const byId = new Map<string, TestBiomarkerChip["entry"]>();
  if (ids.length > 0) {
    const { data: lib, error: libError } = await supabase
      .from("biomarker_library_public")
      .select("id, slug, biomarker_name, description, category")
      .in("id", ids);
    if (libError) throw libError;
    (lib ?? []).forEach((r) => {
      if (!r.id || !r.slug || !r.biomarker_name) return;
      byId.set(r.id, {
        slug: r.slug,
        name: r.biomarker_name,
        description: clean(r.description),
        category: clean(r.category),
      });
    });
  }
  return rows.map((r) => ({
    label: r.raw_label,
    entry: r.biomarker_id ? (byId.get(r.biomarker_id) ?? null) : null,
  }));
}

export const testBiomarkerChipsQuery = (providerTestId: string) =>
  queryOptions({
    queryKey: ["provider-test-biomarkers", providerTestId],
    queryFn: () => fetchTestBiomarkerChips(providerTestId),
    enabled: providerTestId.length > 0,
  });

// ---------- providers offering a biomarker ----------

export interface BiomarkerProviderLink {
  providerId: string;
  testCount: number;
}

async function fetchBiomarkerProviders(
  biomarkerId: string,
): Promise<BiomarkerProviderLink[]> {
  const rows = await allRows<{
    provider_id: string | null;
    provider_test_id: string | null;
  }>((from, to) =>
    supabase
      .from("biomarker_provider_comparison")
      .select("provider_id, provider_test_id")
      .eq("biomarker_id", biomarkerId)
      .order("provider_test_id", { ascending: true })
      .range(from, to),
  );
  const byProvider = new Map<string, Set<string>>();
  rows.forEach((r) => {
    if (!r.provider_id || !r.provider_test_id) return;
    const set = byProvider.get(r.provider_id) ?? new Set<string>();
    set.add(r.provider_test_id);
    byProvider.set(r.provider_id, set);
  });
  return Array.from(byProvider.entries())
    .map(([providerId, tests]) => ({ providerId, testCount: tests.size }))
    .sort((a, b) => b.testCount - a.testCount);
}

export const biomarkerProvidersQuery = (biomarkerId: string) =>
  queryOptions({
    queryKey: ["biomarker-library", "providers", biomarkerId],
    queryFn: () => fetchBiomarkerProviders(biomarkerId),
    enabled: biomarkerId.length > 0,
  });

export const biomarkerProviderCompareHref = (
  biomarkerName: string,
  providerId: string,
): string =>
  `/compare?search=${encodeURIComponent(biomarkerName)}&provider=${encodeURIComponent(providerId)}`;
