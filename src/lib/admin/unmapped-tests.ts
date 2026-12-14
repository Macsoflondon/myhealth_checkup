export interface ActiveTestKey {
  id: string;
  provider_id: string;
  test_name: string;
}

export interface MappingKey {
  provider_test_uuid: string | null;
  provider_id: string | null;
  provider_test_name: string | null;
}

export interface UnmappedTestCount {
  activeTests: number;
  unmapped: number;
}

const nameKey = (providerId: string, testName: string): string =>
  `${providerId}\u0000${testName}`;

/**
 * Active provider tests with no provider_test_mapping row. A mapping row
 * belongs to a test when it carries the test's id, or the same provider and
 * test name (older rows have no id).
 */
export function countUnmappedTests(
  tests: readonly ActiveTestKey[],
  mappings: readonly MappingKey[],
): UnmappedTestCount {
  const byId = new Set<string>();
  const byName = new Set<string>();
  for (const mapping of mappings) {
    if (mapping.provider_test_uuid) byId.add(mapping.provider_test_uuid);
    if (mapping.provider_id && mapping.provider_test_name)
      byName.add(nameKey(mapping.provider_id, mapping.provider_test_name));
  }
  const unmapped = tests.filter(
    (test) =>
      !byId.has(test.id) &&
      !byName.has(nameKey(test.provider_id, test.test_name)),
  ).length;
  return { activeTests: tests.length, unmapped };
}
