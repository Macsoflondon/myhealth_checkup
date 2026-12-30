import type { SupabaseClient } from "@supabase/supabase-js";
import { edgeInvoke } from "@/lib/edgeInvoke";
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";

// Category pages, rules and confirmed decisions (migrations *_category_pages_and_confirmed_tests
// and *_category_rules_applied). The database decides; this only reads and asks.

// category_pages is not in the generated types until the migration is applied.
const db = supabase as unknown as SupabaseClient;

export interface CategoryPage {
  /** Value stored in provider_tests.canonical_category. */
  slug: string;
  /** Text shown on cards. */
  label: string;
  /** Public address that lists the tests. */
  page_path: string;
}

export interface CategoryReviewTest {
  id: string;
  provider_id: string;
  test_name: string;
  url: string | null;
  /** The provider's own section or product type, when its sync gives one. */
  source_section: string | null;
  created_at: string;
  /** The page the test is on now. */
  current: string | null;
  /** The page the rules give. */
  proposed: string | null;
  /** confirmed: an admin or the 29/12/2026 review. rule: its section's rule. none: nobody yet. */
  decided_by: "confirmed" | "rule" | "none";
  reason: string;
}

export interface CategoryReview {
  /** Listed tests read. */
  checked: number;
  /** Listed tests that are not on a confirmed page. */
  open: number;
  /** Tests that match this request; at most 200 are returned. */
  matching: number;
  pages: CategoryPage[];
  tests: CategoryReviewTest[];
  /** Provider sections nobody wrote a rule for, over every open test. */
  sections_without_rule: SectionWithoutRule[];
}

export interface SectionWithoutRule {
  provider_id: string;
  source_section: string;
  tests: number;
  example: string;
}

export interface CategoryChange {
  id: string;
  from: string | null;
  to: string;
}

export interface CategoryConfirmResult {
  confirmed: number;
  refused: number;
  results: {
    id: string;
    test_name: string | null;
    to: string;
    ok: boolean;
    problem: string | null;
  }[];
}

export interface CategoryRule {
  provider_id: string;
  source_section: string;
  canonical_category: string;
  needs_review: boolean;
}

/** Listed tests that need a look, or with a search any listed test. Changes nothing. */
export async function fetchCategoryReview(
  search?: string,
): Promise<CategoryReview> {
  const review = await edgeInvoke<CategoryReview>("normalize-test-categories", {
    action: "preview",
    search: search?.trim() || null,
    // The version of the function before 29/12/2026 rewrote every test unless
    // this was set. It keeps a preview a preview while a release goes out.
    dryRun: true,
  });
  if (
    !Array.isArray(review?.tests) ||
    !Array.isArray(review?.pages) ||
    !Array.isArray(review?.sections_without_rule)
  )
    throw new Error(
      "The category check is still being updated. Try again in a few minutes.",
    );
  return review;
}

/** Confirms the page of the ticked tests, and only those. */
export function confirmTestCategories(
  changes: CategoryChange[],
): Promise<CategoryConfirmResult> {
  return edgeInvoke<CategoryConfirmResult>("normalize-test-categories", {
    action: "apply",
    confirm: true,
    changes,
  });
}

export async function fetchCategoryRules(): Promise<CategoryRule[]> {
  const { data, error } = await db
    .from("provider_section_category_map")
    .select("provider_id, source_section, canonical_category, needs_review")
    .order("provider_id")
    .order("source_section");
  if (error) throw toReadError(error);
  return (data ?? []) as CategoryRule[];
}

/** Saves one section rule. The tests it governs move in the same step. */
export function saveCategoryRule(
  rule: Pick<
    CategoryRule,
    "provider_id" | "source_section" | "canonical_category"
  >,
): Promise<{ tests_moved: number }> {
  return edgeInvoke<{ tests_moved: number }>("resolve-section-mapping", rule);
}
