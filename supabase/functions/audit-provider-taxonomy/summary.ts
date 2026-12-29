export interface ListedTest {
  id: string;
  provider_id: string;
  test_name: string;
  canonical_category: string | null;
}

/** Above this share on general health, a provider's sections are not being placed. */
export const GENERAL_THRESHOLD = 0.6;

export interface ProviderSummary {
  provider: string;
  active: number;
  orphan: number;
  onlyGeneral: number;
  specific: number;
}

export function summariseCategories(tests: readonly ListedTest[]) {
  const byProvider = new Map<string, ProviderSummary>();
  const orphans: Omit<ListedTest, "canonical_category">[] = [];
  for (const { canonical_category, ...test } of tests) {
    const row = byProvider.get(test.provider_id) ?? {
      provider: test.provider_id,
      active: 0,
      orphan: 0,
      onlyGeneral: 0,
      specific: 0,
    };
    row.active++;
    if (!canonical_category) {
      row.orphan++;
      orphans.push(test);
    } else if (canonical_category === "general-health") row.onlyGeneral++;
    else row.specific++;
    byProvider.set(test.provider_id, row);
  }
  const providers = [...byProvider.values()].sort((a, b) =>
    a.provider.localeCompare(b.provider),
  );
  const issues = providers.flatMap((p) => [
    ...(p.orphan > 0
      ? [
          `${p.provider}: ${p.orphan} of ${p.active} listed tests have no category.`,
        ]
      : []),
    ...(p.onlyGeneral / p.active > GENERAL_THRESHOLD
      ? [
          `${p.provider}: ${p.onlyGeneral} of ${p.active} listed tests are on general health.`,
        ]
      : []),
  ]);
  return {
    status: issues.length === 0 ? "ok" : "issues",
    totals: {
      providers: providers.length,
      activeTests: tests.length,
      orphans: orphans.length,
      issues: issues.length,
    },
    issues,
    providers,
    orphans: orphans.slice(0, 50),
  };
}
