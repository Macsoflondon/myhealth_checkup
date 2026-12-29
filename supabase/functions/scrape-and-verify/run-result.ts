// What a link check run found, and how honest its status is. Pure rules, no
// Deno or network imports.

export interface ProviderResult {
  /** Every link of this provider, checked or not. */
  total: number;
  ok: number;
  broken: number;
  /** The provider kept asking us to slow down. */
  rateLimited: number;
  /** No definite answer: server errors, bot blocks, timeouts. */
  inconclusive: number;
  /** The time ran out first. */
  notReached: number;
  method: "http" | "shopify_catalogue" | "mixed";
  /** Why its broken links were not marked, when they were not. */
  note?: string;
}

export type RunStatus = "completed" | "partial" | "failed";

const NAMES: Record<string, string> = {
  medichecks: "Medichecks",
  randox: "Randox Health",
  "goodbody-clinic": "Goodbody Clinic",
  "lola-health": "Lola Health",
  "london-medical-laboratory": "London Medical Laboratory",
  "london-health-company": "London Health Company",
  clinilabs: "Clinilabs",
  "medical-diagnosis": "Medical Diagnosis",
  "sports-blood-tests": "EDGE",
};
const nameOf = (providerId: string): string => NAMES[providerId] ?? providerId;

export const emptyResult = (total: number): ProviderResult => ({
  total,
  ok: 0,
  broken: 0,
  rateLimited: 0,
  inconclusive: 0,
  notReached: total,
  method: "http",
});

/**
 * Most of a provider's links failing together says more about its site, or how
 * it treats us, than about each product. On 11/12/2026 a store that had moved
 * turned 104 links "broken" in one run, which takes away their booking buttons.
 */
export function tooManyBroken(broken: number, checked: number): boolean {
  return broken >= 5 && broken * 2 > checked;
}

/** One slow page is normal. A tenth of a provider's links, at least three, is not. */
function notChecked(result: ProviderResult): number {
  const unknown = result.rateLimited + result.inconclusive + result.notReached;
  return unknown === result.total ||
    (unknown >= 3 && unknown * 10 > result.total)
    ? unknown
    : 0;
}

/** What went wrong, in plain sentences, or null. Each provider is named. */
export function runProblem(
  summary: Record<string, ProviderResult>,
  errors: readonly string[],
): string | null {
  const sentences = Object.entries(summary)
    .filter(([, result]) => result.total > 0 && notChecked(result) > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([providerId, result]) => {
      const unknown = notChecked(result);
      const links =
        unknown === result.total
          ? `None of the ${result.total} links to ${nameOf(providerId)} could be checked`
          : `${unknown} of ${result.total} links to ${nameOf(providerId)} could not be checked`;
      const reason = result.note
        ? `: ${result.note}`
        : result.rateLimited * 2 > unknown
          ? ": the site asked us to slow down"
          : result.notReached * 2 > unknown
            ? ": the time ran out"
            : "";
      return `${links}${reason}.`;
    });
  const all = [...new Set([...sentences, ...errors])];
  return all.length > 0 ? all.join(" ").slice(0, 900) : null;
}

export interface RunDetails {
  status: RunStatus;
  problem: string | null;
  total: number;
  checked: number;
  ok: number;
  broken: number;
  inconclusive: number;
  rate_limited: number;
  not_reached: number;
}

/**
 * completed: every provider was checked. partial: a provider was not, or a
 * result could not be saved. failed: the run stopped, or checked nothing.
 */
export function runDetails(
  summary: Record<string, ProviderResult>,
  errors: readonly string[],
  stopped: boolean,
): RunDetails {
  const sum = (key: Exclude<keyof ProviderResult, "method" | "note">): number =>
    Object.values(summary).reduce((all, result) => all + result[key], 0);
  const total = sum("total");
  const answered = sum("ok") + sum("broken");
  const problem =
    runProblem(summary, errors) ??
    (total === 0 ? "No listed test with a link was found." : null);
  return {
    status:
      stopped || answered === 0 ? "failed" : problem ? "partial" : "completed",
    problem,
    total,
    checked: total - sum("notReached"),
    ok: sum("ok"),
    broken: sum("broken"),
    inconclusive: sum("inconclusive"),
    rate_limited: sum("rateLimited"),
    not_reached: sum("notReached"),
  };
}
