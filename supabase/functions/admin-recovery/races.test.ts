// Requests that overlap: two tokens asked for at once, a token replaced while
// it is being used, and two uses of one token. Runs the deployed handler
// against a fake project that keeps its state and holds a request at the step
// a test names, so the order never depends on the clock.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const LOCKED_OUT = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "locked-out@example.test",
};
const GOOD = "a-new-password-long";
const WEAK = "refused-password";

type Row = Record<string, unknown>;
type Reply = { status: number; body: Row };

/** True when the row passes every filter of a REST request. */
const passes = (row: Row, params: URLSearchParams): boolean =>
  [...params].every(([column, filter]) => {
    if (column === "select") return true;
    const at = filter.indexOf(".");
    const operator = filter.slice(0, at);
    const value = filter.slice(at + 1);
    const held = row[column];
    if (operator === "eq") return held !== null && String(held) === value;
    if (operator === "neq") return held !== null && String(held) !== value;
    if (operator === "is") return held === null;
    if (operator === "lt")
      return held !== null && Date.parse(String(held)) < Date.parse(value);
    if (operator === "gt")
      return held !== null && Date.parse(String(held)) > Date.parse(value);
    throw new Error(`filter not known here: ${column}=${filter}`);
  });

interface Project {
  issue: () => Promise<Reply>;
  redeem: (token: string, password: string) => Promise<Reply>;
  /** Tokens in the order they were asked for, read out of the emails. */
  emailed: string[];
  passwords: string[];
  /** Ends the time of every token, as waiting would. */
  runOut: () => void;
  /**
   * The next request to reach this step waits there. `reached` settles when it
   * does, `release` lets it go on.
   */
  hold: (step: "email" | "accounts" | "claim" | "password") => {
    reached: Promise<void>;
    release: () => void;
  };
}

async function project(run: (p: Project) => Promise<void>) {
  const tokens: Row[] = [];
  const emailed: string[] = [];
  const passwords: string[] = [];
  const held: { step: string; arrive: () => void; go: Promise<void> }[] = [];
  const stop = async (step: string) => {
    const at = held.findIndex((entry) => entry.step === step);
    if (at < 0) return;
    const [entry] = held.splice(at, 1);
    entry!.arrive();
    await entry!.go;
  };
  await withFakeSupabase(
    {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        const method = init?.method ?? "GET";
        const sent = init?.body ? (JSON.parse(String(init.body)) as Row) : null;
        if (url.hostname === "api.resend.com") {
          emailed.push(
            /Token: ([0-9a-f]{64})/.exec(String(sent?.["text"]))?.[1] ?? "",
          );
          await stop("email");
          return Response.json({ id: "mail" });
        }
        if (url.pathname.endsWith("/admin_recovery_tokens")) {
          if (method === "POST") {
            tokens.push({
              id: `row-${tokens.length}`,
              used_at: null,
              ...sent,
            });
            return new Response(null, { status: 201 });
          }
          // A request that read the token and is about to spend it.
          if (
            method === "PATCH" &&
            url.searchParams.has("id") &&
            sent?.["used_at"]
          )
            await stop("claim");
          const found = tokens.filter((row) => passes(row, url.searchParams));
          if (method === "PATCH")
            for (const row of found) Object.assign(row, sent);
          // One object asked for and none found: the service answers 406.
          const single = new Headers(init?.headers)
            .get("accept")
            ?.includes("pgrst.object");
          if (single)
            return found.length === 1
              ? Response.json({ ...found[0] })
              : Response.json(
                  {
                    code: "PGRST116",
                    details: `The result contains ${found.length} rows`,
                    message: "not one object",
                  },
                  { status: 406 },
                );
          return Response.json(found.map((row) => ({ ...row })));
        }
        // A redeem that found its token good and now checks the two accounts.
        if (url.pathname.endsWith("/user_roles")) await stop("accounts");
        if (
          method === "PUT" &&
          url.pathname.endsWith(`/admin/users/${LOCKED_OUT.id}`)
        ) {
          await stop("password");
          if (sent?.["password"] === WEAK)
            return Response.json(
              { code: 422, error_code: "weak_password", msg: "too weak" },
              { status: 422 },
            );
          passwords.push(String(sent?.["password"]));
          return Response.json({ id: LOCKED_OUT.id });
        }
        return await fake(input, init);
      };
      const ask = async (body: Row, signedIn: boolean): Promise<Reply> => {
        const response = await handler(
          new Request("https://test.local/admin-recovery", {
            method: "POST",
            headers: signedIn
              ? { Authorization: `Bearer ${userToken("aal2")}` }
              : {},
            body: JSON.stringify(body),
          }),
        );
        return { status: response.status, body: await response.json() };
      };
      try {
        await run({
          emailed,
          passwords,
          runOut: () => {
            for (const row of tokens)
              row["expires_at"] = new Date(Date.now() - 1).toISOString();
          },
          issue: async () => {
            // A token's end says which came first: never two in one millisecond.
            const before = Date.now();
            while (Date.now() === before)
              await new Promise((next) => setTimeout(next, 1));
            return ask({ action: "issue", email: LOCKED_OUT.email }, true);
          },
          redeem: (token, newPassword) =>
            ask(
              { action: "redeem", email: LOCKED_OUT.email, token, newPassword },
              false,
            ),
          hold: (step) => {
            const arrived = Promise.withResolvers<void>();
            const go = Promise.withResolvers<void>();
            held.push({ step, arrive: arrived.resolve, go: go.promise });
            return { reached: arrived.promise, release: go.resolve };
          },
        });
      } finally {
        globalThis.fetch = fake;
      }
    },
    { RESEND_API_KEY: "key-for-tests" },
    (url) => {
      if (url.pathname.endsWith("/admin/users"))
        return Response.json({ users: [LOCKED_OUT] });
      if (url.pathname.endsWith("/rpc/rate_limit_hit"))
        return Response.json(true);
      if (url.pathname.endsWith("/factors")) return Response.json([]);
      return null;
    },
  );
}

Deno.test(
  "admin-recovery: two tokens asked for at once leave the newest one working, whichever email goes first",
  async () => {
    for (const firstLeavesFirst of [true, false])
      await project(async ({ issue, redeem, emailed, hold }) => {
        const one = hold("email");
        const first = issue();
        await one.reached;
        const two = hold("email");
        const second = issue();
        await two.reached;
        const [a, b] = firstLeavesFirst
          ? [
              { gate: one, answer: first },
              { gate: two, answer: second },
            ]
          : [
              { gate: two, answer: second },
              { gate: one, answer: first },
            ];
        a.gate.release();
        assertEquals((await a.answer).status, 200);
        b.gate.release();
        assertEquals((await b.answer).status, 200);
        assertEquals((await redeem(emailed[0]!, GOOD)).status, 401);
        assertEquals((await redeem(emailed[1]!, GOOD)).status, 200);
      });
  },
);

Deno.test(
  "admin-recovery: a token replaced while its password is being refused is not given back",
  async () => {
    await project(async ({ issue, redeem, emailed, passwords, hold }) => {
      await issue();
      const change = hold("password");
      const attempt = redeem(emailed[0]!, WEAK);
      await change.reached;
      assertEquals((await issue()).status, 200);
      change.release();
      const refused = await attempt;
      assertEquals(refused.status, 400);
      assertStringIncludes(
        String(refused.body["error"]),
        "Ask for a new recovery token and try again.",
      );
      // Only the newest token works.
      assertEquals((await redeem(emailed[0]!, GOOD)).status, 401);
      assertEquals(passwords, []);
      assertEquals((await redeem(emailed[1]!, GOOD)).status, 200);
    });
  },
);

Deno.test(
  "admin-recovery: a token that runs out while its password is being refused is not given back",
  async () => {
    await project(async ({ issue, redeem, emailed, hold, runOut }) => {
      await issue();
      const change = hold("password");
      const attempt = redeem(emailed[0]!, WEAK);
      await change.reached;
      runOut();
      change.release();
      assertStringIncludes(
        String((await attempt).body["error"]),
        "Ask for a new recovery token and try again.",
      );
    });
  },
);

Deno.test(
  "admin-recovery: a token replaced, or run out, between its check and its use changes nothing",
  async () => {
    for (const [ended, step] of [
      ["replaced", "accounts"],
      ["replaced", "claim"],
      ["ran out", "accounts"],
    ] as const)
      await project(
        async ({ issue, redeem, emailed, passwords, hold, runOut }) => {
          await issue();
          const gate = hold(step);
          const attempt = redeem(emailed[0]!, GOOD);
          await gate.reached;
          if (ended === "replaced") assertEquals((await issue()).status, 200);
          else runOut();
          gate.release();
          assertEquals((await attempt).status, 401, `${ended} at ${step}`);
          assertEquals(passwords, [], `${ended} at ${step}`);
          if (ended === "replaced")
            assertEquals((await redeem(emailed[1]!, GOOD)).status, 200);
        },
      );
  },
);

Deno.test(
  "admin-recovery: of three tokens asked for at once the newest works, whatever order the emails leave in",
  async () => {
    for (const order of [
      [0, 1, 2],
      [2, 1, 0],
      [1, 2, 0],
    ])
      await project(async ({ issue, redeem, emailed, hold }) => {
        const asked: { release: () => void; answer: Promise<Reply> }[] = [];
        for (let n = 0; n < 3; n++) {
          const gate = hold("email");
          const answer = issue();
          await gate.reached;
          asked.push({ release: gate.release, answer });
        }
        for (const n of order) {
          asked[n]!.release();
          assertEquals((await asked[n]!.answer).status, 200);
        }
        assertEquals((await redeem(emailed[0]!, GOOD)).status, 401);
        assertEquals((await redeem(emailed[1]!, GOOD)).status, 401);
        assertEquals((await redeem(emailed[2]!, GOOD)).status, 200);
      });
  },
);

Deno.test(
  "admin-recovery: two uses of one token at once change the password once",
  async () => {
    await project(async ({ issue, redeem, emailed, passwords, hold }) => {
      await issue();
      const change = hold("password");
      const first = redeem(emailed[0]!, GOOD);
      await change.reached;
      const second = await redeem(emailed[0]!, "another-password-long");
      assertEquals(second.status, 401);
      change.release();
      assertEquals((await first).status, 200);
      assertEquals(passwords, [GOOD]);
    });
  },
);

Deno.test(
  "admin-recovery: two uses that both read the token as unused still change the password once",
  async () => {
    await project(async ({ issue, redeem, emailed, passwords, hold }) => {
      await issue();
      const one = hold("claim");
      const first = redeem(emailed[0]!, GOOD);
      await one.reached;
      const two = hold("claim");
      const second = redeem(emailed[0]!, "another-password-long");
      await two.reached;
      two.release();
      assertEquals((await second).status, 200);
      one.release();
      assertEquals((await first).status, 401);
      assertEquals(passwords, ["another-password-long"]);
    });
  },
);

Deno.test(
  "admin-recovery: a token given back works once more, for the next password",
  async () => {
    await project(async ({ issue, redeem, emailed, passwords }) => {
      await issue();
      for (const _again of [1, 2])
        assertStringIncludes(
          String((await redeem(emailed[0]!, WEAK)).body["error"]),
          "Your token still works until it expires",
        );
      assertEquals((await redeem(emailed[0]!, GOOD)).status, 200);
      assertEquals((await redeem(emailed[0]!, GOOD)).status, 401);
      assertEquals(passwords, [GOOD]);
    });
  },
);
