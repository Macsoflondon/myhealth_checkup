// A fake project for the public AI tools: catalogue, counters, logs and the
// AI gateway. Records what each handler sends and never uses the network.

export interface FakeSite {
  catalogue: Record<string, unknown>[];
  /** Answers a call to Claude. Unset means a call is not expected. */
  gateway?: (body: GatewayRequest) => Response | Promise<Response>;
  /** Rows already in ai_operation_logs, newest first. */
  recentLogs?: Record<string, unknown>[];
  minuteLimitReached?: boolean;
  dailyLimitReached?: boolean;
  paidCallsToday?: number;
  paidCallsUnreadable?: boolean;
  gatewayKey?: string | null;
  catalogueDown?: boolean;
}

export interface GatewayRequest {
  model: string;
  system: string;
  max_tokens: number;
  messages: { role: string; content: string }[];
  thinking?: { type: string };
}

export interface Recorded {
  gateway: GatewayRequest[];
  logs: Record<string, unknown>[];
  prompts: Record<string, unknown>[];
  /** The limits counted, by name, in order. */
  limits: string[];
  /** Rows of the call log, one for each call. */
  callLog: Record<string, unknown>[];
  /** Any other write, as "METHOD table". */
  otherWrites: string[];
}

/** A Messages API reply whose text is this JSON. */
export const claudeReply = (
  value: unknown,
  over: Record<string, unknown> = {},
) =>
  Response.json({
    model: "anthropic/claude-haiku-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(value) }],
    usage: { input_tokens: 1200, output_tokens: 180 },
    ...over,
  });

export const catalogueRow = (
  provider: string,
  name: string,
  cost: number,
  markers: string[],
  over: Record<string, unknown> = {},
) => ({
  id: `${provider}:${name}`,
  test_name: name,
  provider_id: provider,
  provider_name: `${provider} Ltd`,
  price: cost,
  total_expected_cost: cost,
  collection_fee_type: "fixed",
  collection_fee_amount: null,
  collection_fee_note: null,
  category_primary: "general-health",
  biomarker_count: markers.length,
  sample_type: "finger_prick",
  home_kit_available: true,
  clinic_visit_available: true,
  biomarkers_list: markers,
  is_addon: false,
  ...over,
});

export async function withFakeSite(
  site: FakeSite,
  run: (recorded: Recorded) => Promise<void>,
): Promise<void> {
  const recorded: Recorded = {
    gateway: [],
    logs: [],
    prompts: [],
    limits: [],
    callLog: [],
    otherWrites: [],
  };
  const env: Record<string, string | null> = {
    SUPABASE_URL: "https://database.test",
    SUPABASE_ANON_KEY: "anon-key-for-tests",
    SUPABASE_SERVICE_ROLE_KEY: "service-key-for-tests",
    // Set, so that a tool which sent a visitor's words by it would be seen.
    ANTHROPIC_API_KEY: "own-key-no-visitor-tool-may-use",
    LOVABLE_API_KEY:
      site.gatewayKey === undefined ? "gateway-key-for-tests" : site.gatewayKey,
  };
  const apply = (values: Record<string, string | null | undefined>) =>
    Object.entries(values).forEach(([name, value]) =>
      value == null ? Deno.env.delete(name) : Deno.env.set(name, value),
    );
  const previous = Object.fromEntries(
    Object.keys(env).map((name) => [name, Deno.env.get(name)]),
  );
  apply(env);
  const original = { fetch: globalThis.fetch, warn: console.warn };
  const { error } = console;
  console.warn = () => {};
  console.error = () => {};
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    const table = url.pathname.split("/").pop() ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.pathname.endsWith("/messages")) {
      if (url.hostname !== "ai.gateway.lovable.dev")
        throw new Error("a visitor's words left by another route");
      if (!site.gateway) throw new Error("a call to Claude was not expected");
      if (!init?.signal) throw new Error("a call to Claude has no time limit");
      recorded.gateway.push(body as GatewayRequest);
      return await site.gateway(body as GatewayRequest);
    }
    if (table === "unified_provider_tests") {
      if (site.catalogueDown) return new Response("down", { status: 500 });
      // Only the columns asked for, as the database answers.
      const asked = (url.searchParams.get("select") ?? "").split(",");
      return Response.json(
        site.catalogue.map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(([column]) => asked.includes(column)),
          ),
        ),
      );
    }
    if (table === "rate_limit_hit" || table === "daily_limit_hit")
      recorded.limits.push(String(body?.p_endpoint));
    if (table === "rate_limit_hit")
      return Response.json(!site.minuteLimitReached);
    if (table === "daily_limit_hit") {
      const { p_endpoint, p_limit } = body as {
        p_endpoint: string;
        p_limit: number;
      };
      if (!p_endpoint.includes("global"))
        return Response.json(site.dailyLimitReached ? 0 : 1);
      if (site.paidCallsUnreadable)
        return Response.json({ message: "down" }, { status: 500 });
      const used = site.paidCallsToday ?? 5;
      return Response.json(used >= p_limit ? 0 : used + 1);
    }
    if (table === "ai_operation_logs") {
      if (method === "GET") return Response.json(site.recentLogs ?? []);
      recorded.logs.push(body as Record<string, unknown>);
      return new Response(null, { status: 201 });
    }
    if (table === "ai_prompt_versions") {
      recorded.prompts.push(body as Record<string, unknown>);
      return new Response(null, { status: 201 });
    }
    if (table === "edge_function_logs") {
      recorded.callLog.push(body as Record<string, unknown>);
      return new Response(null, { status: 201 });
    }
    recorded.otherWrites.push(`${method} ${table}`);
    return Response.json([]);
  };
  try {
    await run(recorded);
    // Let the writes that follow a response finish on the fake.
    await new Promise((resolve) => setTimeout(resolve, 5));
  } finally {
    globalThis.fetch = original.fetch;
    console.warn = original.warn;
    console.error = error;
    apply(previous);
  }
}

export const post = (name: string, body: unknown, ip = "192.0.2.1") =>
  new Request(`https://functions.test/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer anon-key-for-tests",
      "cf-connecting-ip": ip,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
