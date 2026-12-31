// A small stand-in for the project's REST and storage endpoints, so a sync's
// whole entry point can run in a test: reads honour eq, neq, gte and in filters, writes
// change the rows and are recorded.

export type FakeRow = Record<string, unknown>;

export interface FakeWrite {
  table: string;
  method: "POST" | "PATCH";
  body: FakeRow;
  /** Rows a PATCH changed. */
  ids: unknown[];
}

export interface FakeDatabase {
  tables: Record<string, FakeRow[]>;
  writes: FakeWrite[];
  uploads: string[];
  /** Answers a request to the project, or null when it is for another host. */
  answer(request: Request): Promise<Response | null>;
}

const HOST = "https://database.test";
export const SYNC_SECRET = "test-sync-secret";

function matches(row: FakeRow, params: URLSearchParams): boolean {
  for (const [column, condition] of params) {
    if (["select", "order", "limit", "offset", "columns"].includes(column))
      continue;
    const [name = "", key] = column.split("->>");
    const held = row[name];
    const value = String(
      (key === undefined ? held : (held as FakeRow | undefined)?.[key]) ?? null,
    );
    const [operator, operand = ""] = [
      condition.slice(0, condition.indexOf(".")),
      condition.slice(condition.indexOf(".") + 1),
    ];
    if (operator === "eq" && value !== operand) return false;
    if (operator === "neq" && value === operand) return false;
    // Dates only, which sort as text.
    if (operator === "gte" && value < operand) return false;
    if (operator === "in") {
      const allowed = operand
        .replace(/^\(|\)$/g, "")
        .split(",")
        .map((item) => item.replace(/^"|"$/g, ""));
      if (!allowed.includes(value)) return false;
    }
  }
  return true;
}

export function fakeDatabase(
  tables: Record<string, FakeRow[]>,
  options: {
    /** Tables whose reads or writes answer 500. */
    failing?: string[];
    /** Called on insert: return false to act like the exclusion trigger. */
    accept?: (table: string, row: FakeRow) => boolean;
    /** Called on update: the database's error code for a change it refuses. */
    refuse?: (table: string, patch: FakeRow) => string | null;
    /** An admin has frozen the price syncs. */
    frozen?: boolean;
  } = {},
): FakeDatabase {
  let created = 0;
  const database: FakeDatabase = {
    tables,
    writes: [],
    uploads: [],
    async answer(request) {
      const url = new URL(request.url);
      if (url.origin !== HOST) return null;
      const path = url.pathname;
      if (path.endsWith("/rpc/mhc_sync_secret"))
        return Response.json(SYNC_SECRET);
      if (path.endsWith("/rpc/price_syncs_frozen"))
        return Response.json(options.frozen ?? false);
      if (path.includes("/rpc/")) return Response.json(null);
      if (path.includes("/storage/v1/object/")) {
        await request.arrayBuffer();
        database.uploads.push(path.split("/storage/v1/object/")[1] ?? "");
        return Response.json({ Key: path, Id: "file" });
      }
      const table = path.split("/").pop() ?? "";
      if (options.failing?.includes(table))
        return Response.json({ message: "refused" }, { status: 500 });
      const rows = (database.tables[table] ??= []);
      const single =
        request.headers.get("accept")?.includes("vnd.pgrst.object") ?? false;
      const give = (found: FakeRow[]) =>
        request.headers.get("prefer")?.includes("return=representation") ||
        request.method === "GET"
          ? single
            ? found[0]
              ? Response.json(found[0])
              : Response.json(
                  { code: "PGRST116", message: "0 rows", details: "0 rows" },
                  { status: 406 },
                )
            : Response.json(found)
          : new Response(null, { status: 201 });
      if (request.method === "GET")
        return give(
          rows
            .filter((row) => matches(row, url.searchParams))
            .slice(
              Number(url.searchParams.get("offset") ?? 0),
              Number(url.searchParams.get("offset") ?? 0) +
                Number(url.searchParams.get("limit") ?? 1000),
            ),
        );
      const parsed: unknown = await request.json();
      const bodies = (Array.isArray(parsed) ? parsed : [parsed]) as FakeRow[];
      if (request.method === "POST") {
        const added: FakeRow[] = [];
        for (const body of bodies) {
          // The call log is written after the answer: not a write of the work.
          // Its rows are in tables["edge_function_logs"].
          if (table !== "edge_function_logs")
            database.writes.push({ table, method: "POST", body, ids: [] });
          if (options.accept && !options.accept(table, body)) continue;
          // An upsert sets every column the request names, and to null where
          // this row does not state it, as the real endpoint does.
          const keys = url.searchParams.get("on_conflict")?.split(",");
          const held = keys
            ? rows.find((row) => keys.every((key) => row[key] === body[key]))
            : undefined;
          if (held) {
            const named = url.searchParams.get("columns")?.split(",");
            for (const column of named ?? Object.keys(body)) {
              const name = column.replace(/^"|"$/g, "");
              held[name] = body[name] ?? null;
            }
            added.push(held);
            continue;
          }
          created++;
          const row = {
            id: `00000000-0000-4000-8000-${String(created).padStart(12, "0")}`,
            ...body,
          };
          rows.push(row);
          added.push(row);
        }
        return give(added);
      }
      const [patch] = bodies;
      const code = options.refuse?.(table, patch ?? {});
      if (code)
        return Response.json({ code, message: "refused" }, { status: 409 });
      const changed = rows.filter((row) => matches(row, url.searchParams));
      for (const row of changed) Object.assign(row, patch);
      database.writes.push({
        table,
        method: "PATCH",
        body: patch ?? {},
        ids: changed.map((row) => row["id"]),
      });
      return give(changed);
    },
  };
  return database;
}

/**
 * Runs `run` with the project's environment set and every request answered by
 * the database or by `site`. A request `site` does not know answers 404.
 */
export async function withFakeNetwork<T>(
  database: FakeDatabase,
  site: (request: Request) => Response | Promise<Response> | null,
  run: () => Promise<T> | T,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const settings = {
    SUPABASE_URL: HOST,
    SUPABASE_SERVICE_ROLE_KEY: "test-only-key",
  };
  const before = Object.keys(settings).map(
    (name) => [name, Deno.env.get(name)] as const,
  );
  for (const [name, value] of Object.entries(settings))
    Deno.env.set(name, value);
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    return (
      (await database.answer(request)) ??
      (await site(request)) ??
      new Response("not found", { status: 404 })
    );
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of before)
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
  }
}

/** A request the sync functions accept. */
export const syncRequest = (query: string): Request =>
  new Request(`https://test.local/?${query}`, {
    headers: { "x-mhc-sync-secret": SYNC_SECRET },
  });
