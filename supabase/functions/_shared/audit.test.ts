// What the refused call log is given: a keyed hash in place of an address,
// and one refused call an hour for each network and function.
import { assertEquals, assertMatch } from "jsr:@std/assert@1.0.19";
import { logProtectedCall, logRefusedCall } from "./audit.ts";
import { ipRateKey } from "./rate-limit.ts";

const KEY = "test-only-key";
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", KEY);

function database(limiter: "working" | "down" = "working") {
  const rows: Array<Record<string, unknown>> = [];
  const counts = new Map<string, number>();
  const client = {
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        rows.push(row);
        return Promise.resolve({ error: null });
      },
    }),
    rpc: (_name: string, args: Record<string, unknown>) => {
      if (limiter === "down")
        return Promise.resolve({ data: null, error: { message: "down" } });
      const key = `${args["p_endpoint"]}|${args["p_client_key"]}|${args["p_window_seconds"]}`;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return Promise.resolve({
        data: count <= Number(args["p_limit"]),
        error: null,
      });
    },
  };
  return { rows, counts, client };
}

const from = (address?: string) =>
  new Request("https://functions.test/x", {
    headers: {
      "user-agent": "Mozilla/5.0",
      ...(address ? { "cf-connecting-ip": address } : {}),
    },
  });

Deno.test(
  "a row names the network by its keyed hash, never by its address",
  async () => {
    const { rows, client } = database();
    for (const address of ["203.0.113.9", "2001:db8:1:2::9", undefined])
      await logProtectedCall({
        functionName: "f",
        status: "allowed",
        req: from(address),
        client,
      });
    assertMatch(String(rows[0]?.["ip_address"]), /^[0-9a-f]{64}$/);
    // The value the rate limiter counts under, so the two can be compared.
    assertEquals(
      rows[0]?.["ip_address"],
      await ipRateKey(from("203.0.113.9").headers, KEY),
    );
    // One home connection is one network.
    assertEquals(
      rows[1]?.["ip_address"],
      await ipRateKey(from("2001:db8:1:2:ffff::1").headers, KEY),
    );
    assertEquals(rows[2]?.["ip_address"], null);
    assertEquals(/203\.0\.113|2001:db8/.test(JSON.stringify(rows)), false);
    // Nor the browser's name.
    assertEquals(JSON.stringify(rows).includes("Mozilla"), false);
  },
);

Deno.test("a call logged without its request names no network", async () => {
  const { rows, client } = database();
  await logProtectedCall({ functionName: "f", status: "allowed", client });
  assertEquals(
    [rows[0]?.["ip_address"], "user_agent" in (rows[0] ?? {})],
    [null, false],
  );
});

Deno.test(
  "a refused call is logged once an hour for each network and function",
  async () => {
    const { rows, counts, client } = database();
    const refuse = (functionName: string, address: string) =>
      logRefusedCall({ functionName, req: from(address), client });
    for (let n = 0; n < 50; n++) await refuse("a", "203.0.113.9");
    assertEquals(rows.length, 1);
    assertEquals(rows[0]?.["status"], "denied");
    await refuse("a", "203.0.113.10");
    await refuse("b", "203.0.113.9");
    assertEquals(rows.length, 3);
    assertEquals(
      [...counts.keys()].every((key) => key.endsWith("|3600")),
      true,
    );
    assertEquals([...counts.keys()].join().includes("203.0.113"), false);
  },
);

Deno.test("a counter that cannot be read still leaves the row", async () => {
  const { rows, client } = database("down");
  await logRefusedCall({ functionName: "a", req: from("203.0.113.9"), client });
  assertEquals(rows.length, 1);
});

Deno.test("a row the database refuses is said in the log", async () => {
  const said: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void said.push(args.join(" "));
  try {
    await logProtectedCall({
      functionName: "f",
      status: "denied",
      client: {
        from: () => ({
          insert: () =>
            Promise.resolve({ error: { message: "row holds a@example.test" } }),
        }),
      },
    });
  } finally {
    console.error = original;
  }
  assertEquals(said, ["f: the call was not recorded"]);
});
