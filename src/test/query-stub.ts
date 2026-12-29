export type StubCall = [method: string, args: unknown[]];

/**
 * Stands in for supabase.from(). Every filter is recorded, and the query
 * answers with what `answer` returns for its table.
 */
export function queryStub(
  answer: (table: string, calls: StubCall[]) => unknown,
) {
  const queries: { table: string; calls: StubCall[] }[] = [];
  const from = (table: string): unknown => {
    const calls: StubCall[] = [];
    queries.push({ table, calls });
    const builder: unknown = new Proxy(
      {},
      {
        get: (_, method) =>
          method === "then"
            ? (resolve: (value: unknown) => void, reject: () => void) =>
                Promise.resolve(answer(table, calls)).then(resolve, reject)
            : (...args: unknown[]) => {
                calls.push([String(method), args]);
                return builder;
              },
      },
    );
    return builder;
  };
  const callsOn = (table: string): StubCall[] =>
    queries.filter((query) => query.table === table).flatMap((q) => q.calls);
  return { from, queries, callsOn };
}
