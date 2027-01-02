import { strict as assert } from "node:assert";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

interface Site {
  /** Plugins with stored results. */
  stored?: string[];
  settings?: { plugin_id: string; enabled: boolean; config: object }[];
  /** What os_begin_plugin_sync answers. */
  claim?: (plugin: string) => object;
  /** The public site's answer. */
  page?: () => Promise<Response>;
  settingsDown?: boolean;
  accountStatus?: string;
  roleDenied?: boolean;
  /** The bearer to send, in place of the usual one for the caller. */
  bearer?: string;
}

const jwt = (claims: object, signature: string) =>
  ["{}", JSON.stringify(claims), signature]
    .map((part, i) => (i < 2 ? btoa(part) : part))
    .join(".");
/** The same project's service key in its other form, and a forgery. */
const OTHER_KEY = jwt({ role: "service_role" }, "genuine");
const FORGED = jwt({ role: "service_role" }, "forged");

async function sync(caller: "cron" | "admin", site: Site = {}) {
  const seen = {
    order: [] as string[],
    inserted: [] as Record<string, unknown>[],
    closed: [] as Record<string, unknown>[],
  };
  const env: Record<string, string> = {
    SUPABASE_URL: "https://database.test",
    SUPABASE_ANON_KEY: "anon-key-for-tests",
    SUPABASE_SERVICE_ROLE_KEY: "service-key-for-tests",
  };
  const cleared = ["GOOGLE_SERVICE_ACCOUNT_JSON", "LOVABLE_API_KEY"];
  const names = [...Object.keys(env), ...cleared];
  const before = names.map((name) => [name, Deno.env.get(name)] as const);
  for (const name of names) Deno.env.delete(name);
  for (const [name, value] of Object.entries(env)) Deno.env.set(name, value);
  const original = { fetch: globalThis.fetch, error: console.error };
  console.error = () => {};
  globalThis.fetch = (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input));
    const method = init?.method ?? request?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const reply = (value: unknown, status = 200) =>
      Promise.resolve(Response.json(value, { status }));
    if (url.hostname !== "database.test") {
      seen.order.push(`fetch ${url.hostname}`);
      return site.page?.() ?? Promise.resolve(new Response("<html></html>"));
    }
    const table = url.pathname.split("/").pop();
    if (table === "user") return reply({ id: "admin-1", aud: "authenticated" });
    if (table === "has_role") return reply(site.roleDenied !== true);
    if (table === "user_profiles")
      return reply([{ account_status: site.accountStatus ?? "active" }]);
    // The Auth admin API accepts any genuine service key of the project.
    if (url.pathname === "/auth/v1/admin/users")
      return reply({}, body === null && site.bearer === OTHER_KEY ? 200 : 401);
    if (table === "os_get_plugin_secrets") return reply({});
    if (table === "os_plugin_settings")
      return site.settingsDown
        ? reply({ message: "relation secret_table is broken" }, 500)
        : reply(site.settings ?? []);
    if (table === "os_begin_plugin_sync") {
      seen.order.push(`claim ${body.p_plugin}`);
      return reply([
        site.claim?.(body.p_plugin) ?? {
          log_id: 7,
          refused: null,
          wait_seconds: 0,
        },
      ]);
    }
    if (table === "os_plugin_snapshots" && method === "GET") {
      const asked = url.searchParams.get("plugin_id") ?? "";
      return reply(
        (site.stored ?? [])
          .filter((id) => asked.includes(id))
          .map((id) => ({ plugin_id: id, dataset: "daily", payload: {} })),
      );
    }
    if (table === "os_plugin_sync_log" && method === "POST")
      seen.inserted.push(body);
    if (table === "os_plugin_sync_log" && method === "PATCH") {
      seen.order.push("close");
      seen.closed.push({ ...body, id: url.searchParams.get("id") });
    }
    return Promise.resolve(new Response(null, { status: 201 }));
  };
  try {
    const response = await handler(
      new Request("https://functions.test/os-plugins", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${site.bearer ?? (caller === "cron" ? "service-key-for-tests" : "admin-token")}`,
        },
        body: JSON.stringify({ action: "sync" }),
      }),
    );
    const answer = await response.json();
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { status: response.status, answer, ...seen };
  } finally {
    globalThis.fetch = original.fetch;
    console.error = original.error;
    for (const [name, value] of before)
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
  }
}

const resultOf = (answer: { results: { plugin_id: string }[] }, id: string) =>
  answer.results.find((r) => r.plugin_id === id) as
    { status: string; message: string } | undefined;

Deno.test("a sync claims its log row before it asks anyone", async () => {
  const { status, answer, order, closed } = await sync("cron");
  assert.equal(status, 200);
  assert.equal(resultOf(answer, "site_status")?.status, "ok");
  assert.equal(order[0], "claim site_status");
  assert.equal(order.at(-1), "close");
  assert.deepEqual(
    [closed.length, closed[0]!.status, closed[0]!.id],
    [1, "ok", "eq.7"],
  );
});

Deno.test("a second sync of the same plugin does not run", async () => {
  const running = await sync("admin", {
    claim: () => ({ log_id: null, refused: "running", wait_seconds: 90 }),
  });
  assert.equal(running.status, 200);
  assert.equal(
    resultOf(running.answer, "site_status")?.message,
    "A sync of this plugin is already running.",
  );
  assert.deepEqual(running.order, ["claim site_status"]);
  const soon = await sync("admin", {
    claim: () => ({ log_id: null, refused: "too_soon", wait_seconds: 42 }),
  });
  assert.match(
    resultOf(soon.answer, "site_status")!.message,
    /less than a minute ago. Try again in 42 s/,
  );
});

Deno.test("a plugin nobody has connected is left out, quietly", async () => {
  const { status, inserted, answer } = await sync("cron");
  assert.equal(status, 200);
  assert.equal(inserted.length, 0);
  assert.equal(resultOf(answer, "ga4")?.status, "skipped");
});

Deno.test(
  "a plugin that lost its credential fails the hourly job",
  async () => {
    const { status, answer, inserted } = await sync("cron", {
      stored: ["search_console"],
    });
    assert.equal(status, 502);
    assert.match(
      answer.error,
      /^The hourly sync is not complete\. Google Search Console: This plugin worked before/,
    );
    assert.deepEqual(
      inserted.map((row) => [row.plugin_id, row.trigger, row.status]),
      [["search_console", "cron", "skipped"]],
    );
    // The site check beside it still ran.
    assert.equal(resultOf(answer, "site_status")?.status, "ok");
    // An admin's own sync shows it in the list and logs nothing.
    const manual = await sync("admin", { stored: ["search_console"] });
    assert.deepEqual([manual.status, manual.inserted.length], [200, 0]);
  },
);

Deno.test("turning a plugin off is a choice, not a failure", async () => {
  const { status, inserted } = await sync("cron", {
    stored: ["search_console"],
    settings: [{ plugin_id: "search_console", enabled: false, config: {} }],
  });
  assert.deepEqual([status, inserted.length], [200, 0]);
});

Deno.test("a site that is down is a result: the job did its work", async () => {
  const { status, answer, closed } = await sync("cron", {
    page: () => Promise.resolve(new Response("", { status: 503 })),
  });
  assert.equal(status, 200);
  assert.equal(resultOf(answer, "site_status")?.status, "error");
  assert.equal(closed[0]!.status, "error");
});

Deno.test("a plugin that cannot run fails the hourly job", async () => {
  const { status, answer, closed } = await sync("cron", {
    settings: [
      {
        plugin_id: "site_status",
        enabled: true,
        config: { urls: ["not an address"] },
      },
    ],
  });
  assert.equal(status, 502);
  assert.match(answer.error, /Site status: "not an address"/);
  assert.equal(closed[0]!.status, "error");
  assert.equal((await sync("cron", { settingsDown: true })).status, 502);
});

Deno.test(
  "either form of the service key passes, a forged one does not",
  async () => {
    const other = await sync("cron", { bearer: OTHER_KEY });
    assert.equal(other.status, 200);
    assert.equal(resultOf(other.answer, "site_status")?.status, "ok");
    const forged = await sync("cron", { bearer: FORGED, roleDenied: true });
    assert.equal(forged.status, 403);
    assert.deepEqual(forged.order, []);
  },
);

Deno.test("a suspended admin is refused", async () => {
  const { status, order } = await sync("admin", {
    accountStatus: "suspended",
  });
  assert.deepEqual([status, order.length], [403, 0]);
});

Deno.test("a fault is answered in our words, not the runtime's", async () => {
  const store = await sync("cron", { settingsDown: true });
  assert.deepEqual(
    [store.status, store.answer.error],
    [502, "Could not read the plugin settings."],
  );
  const page = await sync("admin", {
    page: () => Promise.reject(new TypeError("internal detail at file.ts:12")),
  });
  assert.match(
    String(resultOf(page.answer, "site_status")?.message),
    /Could not reach .*: network error/,
  );
  assert.equal(JSON.stringify(page.answer).includes("internal detail"), false);
});
