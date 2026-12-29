// What the security scan reports, from the facts public.security_scan_facts()
// returns. Pure, no Deno or network imports.

export interface Finding {
  /** Stable identifier, used to compare runs. */
  key: string;
  level: "error" | "warn";
  category: string;
  title: string;
  detail: string;
}

/** Holds the kit pictures shown on the site, so it is public on purpose. */
const PUBLIC_ON_PURPOSE = new Set(["provider-test-images"]);

const names = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every((name) => typeof name === "string")
    ? value
    : null;

/** The findings in a fixed order, or null when the facts are incomplete. */
export function findingsFrom(facts: unknown): Finding[] | null {
  if (facts === null || typeof facts !== "object") return null;
  const fact = facts as Record<string, unknown>;
  const open = names(fact["tables_without_rls"]);
  const silent = names(fact["tables_without_policies"]);
  const loose = names(fact["definer_functions_without_path"]);
  const buckets = names(fact["public_buckets"]);
  if (!open || !silent || !loose || !buckets) return null;
  return [
    ...open.map((table): Finding => ({
      key: `rls_disabled:public.${table}`,
      level: "error",
      category: "RLS",
      title: `RLS disabled on public.${table}`,
      detail:
        "Row-level security is off, so every visitor or signed-in user with a grant can read or change all rows.",
    })),
    ...buckets
      .filter((bucket) => !PUBLIC_ON_PURPOSE.has(bucket))
      .map((bucket): Finding => ({
        key: `bucket_public:${bucket}`,
        level: "error",
        category: "Storage",
        title: `Storage bucket "${bucket}" is public`,
        detail: "Anyone with a link can download its files without signing in.",
      })),
    ...silent.map((table): Finding => ({
      key: `rls_no_policy:public.${table}`,
      level: "warn",
      category: "RLS",
      title: `Table public.${table} has RLS enabled but no policies`,
      detail:
        "RLS denies all access by default — confirm this is intentional or add policies.",
    })),
    ...loose.map((name): Finding => ({
      key: `definer_search_path:${name}`,
      level: "warn",
      category: "Functions",
      title: `Function ${name} runs with its owner's rights and no fixed search_path`,
      detail:
        "Set search_path on it, so a caller cannot redirect what it runs.",
    })),
  ].sort((a, b) => a.key.localeCompare(b.key));
}
