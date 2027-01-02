/**
 * The record's own entry for a key that comes from an address or a row. A
 * plain `record[key]` also finds what every object inherits: "constructor"
 * in an address once counted as a category, a panel and a provider.
 */
export const ownEntry = <T>(
  record: Readonly<Record<string, T>>,
  key: string,
): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined);
