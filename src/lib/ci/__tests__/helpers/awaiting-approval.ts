import { existsSync } from "node:fs";

/**
 * Database changes written for the owner's approval and not applied yet. Each
 * sits under docs/, outside supabase/migrations, and code already names what
 * it adds. The generated types hold none of it until the owner applies the
 * change, so the guards that read those types let these names through, and
 * only these.
 *
 * An entry lasts as long as its draft. Once the change is applied and the
 * types are generated again, awaiting-approval.test.ts fails until the entry
 * is gone, and with it the cast that stood in for the missing types.
 */
export interface Draft {
  file: string;
  /** Functions the draft creates. */
  functions: readonly string[];
  /** Columns the draft adds, as table.column. */
  columns: readonly string[];
  /** Files under src/ that cast the database client until the types hold the names. */
  casts: readonly string[];
}

export const AWAITING_APPROVAL: readonly Draft[] = [
  {
    // Review scores, written on 02/01/2027: a score is stored only with the
    // provider's listing on the review platform, and an admin can take one
    // provider's score off the site.
    file: "docs/access-rules-review-2027-01-02-review-listings.sql",
    functions: ["admin_provider_scores", "admin_set_provider_score_hidden"],
    columns: [
      "provider_ratings.listing_url",
      "provider_ratings.hidden_at",
      "provider_ratings.hidden_reason",
    ],
    casts: ["api/supabase/provider-scores.api.ts"],
  },
];

const waiting = AWAITING_APPROVAL.filter(({ file }) => existsSync(file));
export const awaitedFunctions: ReadonlySet<string> = new Set(
  waiting.flatMap(({ functions }) => functions),
);
export const awaitedColumns: ReadonlySet<string> = new Set(
  waiting.flatMap(({ columns }) => columns),
);
export const awaitedCasts: ReadonlySet<string> = new Set(
  waiting.flatMap(({ casts }) => casts),
);
