// A fake project for the functions a signed-in account calls that ask a Gemini
// model through the gateway. Records what is sent and never uses the network.

export const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";

export interface GatewayBody {
  model: string;
  max_tokens?: number;
  messages: { role: string; content: string }[];
  tools: { function: { name: string } }[];
}

export interface FakeAccountSite {
  signedIn?: boolean;
  /** The model's answer: the arguments of its tool call, or a whole Response. */
  gateway?: (body: GatewayBody) => unknown;
  /** Answers of the two limit functions. "down" makes the call fail. */
  minute?: boolean | "down";
  daily?: number | "down";
  /** Rows a table answers a read with. */
  tables?: Record<string, unknown[]>;
}

export interface AccountRecord {
  gateway: GatewayBody[];
  headers: Headers[];
  signals: (AbortSignal | null | undefined)[];
  limits: Record<string, unknown>[];
  /** The query of every read, by table. */
  reads: { table: string; query: URLSearchParams }[];
  /** Every write, as the table and the rows sent. */
  writes: { table: string; body: unknown }[];
  /** Rows of the call log, one for each call. Never the words of a request. */
  callLog: Record<string, unknown>[];
}

/** A chat completion that answers through the one tool it was offered. */
export const gatewayAnswer = (value: unknown, finish = "tool_calls") =>
  Response.json({
    choices: [
      {
        finish_reason: finish,
        message: {
          tool_calls: [
            { function: { name: "answer", arguments: JSON.stringify(value) } },
          ],
        },
      },
    ],
  });

export async function withFakeAccountSite(
  site: FakeAccountSite,
  run: (record: AccountRecord) => Promise<void>,
): Promise<void> {
  const record: AccountRecord = {
    gateway: [],
    headers: [],
    signals: [],
    limits: [],
    reads: [],
    writes: [],
    callLog: [],
  };
  const env: Record<string, string> = {
    SUPABASE_URL: "https://database.test",
    SUPABASE_ANON_KEY: "anon-key-for-tests",
    SUPABASE_SERVICE_ROLE_KEY: "service-key-for-tests",
    LOVABLE_API_KEY: "gateway-key-for-tests",
  };
  const previous = Object.keys(env).map(
    (name) => [name, Deno.env.get(name)] as const,
  );
  Object.entries(env).forEach(([name, value]) => Deno.env.set(name, value));
  const original = {
    fetch: globalThis.fetch,
    warn: console.warn,
    error: console.error,
  };
  console.warn = () => {};
  console.error = () => {};
  const limit = (answer: unknown) =>
    answer === "down"
      ? Response.json({ message: "down" }, { status: 500 })
      : Response.json(answer);
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    const table = url.pathname.split("/").pop() ?? "";
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.hostname === "ai.gateway.lovable.dev") {
      if (!site.gateway)
        throw new Error("a call to the model was not expected");
      record.gateway.push(body as GatewayBody);
      record.headers.push(new Headers(init?.headers));
      record.signals.push(init?.signal);
      const answer = await site.gateway(body as GatewayBody);
      return answer instanceof Response ? answer : gatewayAnswer(answer);
    }
    if (url.pathname.endsWith("/auth/v1/user"))
      return site.signedIn === false
        ? Response.json({ message: "bad token" }, { status: 401 })
        : Response.json({ id: ACCOUNT_ID, email: "member@example.test" });
    if (table === "rate_limit_hit" || table === "daily_limit_hit") {
      record.limits.push(body as Record<string, unknown>);
      return limit(
        table === "rate_limit_hit" ? (site.minute ?? true) : (site.daily ?? 1),
      );
    }
    if (method === "GET") {
      record.reads.push({ table, query: url.searchParams });
      return Response.json(site.tables?.[table] ?? []);
    }
    if (table === "edge_function_logs")
      record.callLog.push(body as Record<string, unknown>);
    else record.writes.push({ table, body });
    return new Response(null, { status: 201 });
  };
  try {
    await run(record);
  } finally {
    globalThis.fetch = original.fetch;
    console.warn = original.warn;
    console.error = original.error;
    previous.forEach(([name, value]) =>
      value === undefined ? Deno.env.delete(name) : Deno.env.set(name, value),
    );
  }
}

export const accountPost = (name: string, body: unknown) =>
  new Request(`https://functions.test/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer member-token",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
