// The whole way back in, against a fake project that keeps its state: a token
// is asked for, read out of the email, used once, and useless afterwards.
import { assertEquals, assertMatch } from "jsr:@std/assert@1.0.19";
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
const DEVICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PASSWORD = "a-new-password-long";

type Row = Record<string, unknown>;

/** True when the row passes every filter of a REST request. */
const passes = (row: Row, params: URLSearchParams): boolean =>
  [...params].every(([column, filter]) => {
    if (column === "select") return true;
    const [operator, ...rest] = filter.split(".");
    const value = rest.join(".");
    if (operator === "eq") return String(row[column]) === value;
    if (operator === "neq") return String(row[column]) !== value;
    if (operator === "is") return row[column] === null;
    if (operator === "lt")
      return Date.parse(String(row[column])) < Date.parse(value);
    if (operator === "gt")
      return Date.parse(String(row[column])) > Date.parse(value);
    throw new Error(`filter not known here: ${column}=${filter}`);
  });

Deno.test(
  "admin-recovery: an emailed token lets a locked-out admin in once, and never again",
  async () => {
    const tokens: Row[] = [];
    const mails: Row[] = [];
    const passwords: unknown[] = [];
    let devices = [DEVICE];

    await withFakeSupabase(
      {},
      async () => {
        const fake = globalThis.fetch;
        globalThis.fetch = async (input, init) => {
          const url = new URL(
            input instanceof Request ? input.url : String(input),
          );
          const method = init?.method ?? "GET";
          const sent = init?.body
            ? (JSON.parse(String(init.body)) as Row)
            : null;
          if (url.hostname === "api.resend.com") {
            mails.push(sent!);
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
            const found = tokens.filter((row) => passes(row, url.searchParams));
            if (method === "PATCH")
              for (const row of found) Object.assign(row, sent);
            return Response.json(found);
          }
          if (
            method === "PUT" &&
            url.pathname.endsWith(`/admin/users/${LOCKED_OUT.id}`)
          )
            passwords.push(sent?.["password"]);
          return await fake(input, init);
        };
        const ask = async (body: Row, signedIn = false) => {
          const response = await handler(
            new Request("https://test.local/admin-recovery", {
              method: "POST",
              headers: signedIn
                ? { Authorization: `Bearer ${userToken("aal2")}` }
                : {},
              body: JSON.stringify(body),
            }),
          );
          return {
            status: response.status,
            body: (await response.json()) as Row,
          };
        };
        const redeem = (token: string) =>
          ask({
            action: "redeem",
            email: LOCKED_OUT.email,
            token,
            newPassword: PASSWORD,
          });
        const emailed = () =>
          /Token: ([0-9a-f]{64})/.exec(String(mails.at(-1)?.["text"]))?.[1] ??
          "";
        try {
          const issue = async () => {
            // A token's end says which came first: never two in one millisecond.
            const before = Date.now();
            while (Date.now() === before)
              await new Promise((next) => setTimeout(next, 1));
            return ask({ action: "issue", email: LOCKED_OUT.email }, true);
          };
          assertEquals((await issue()).status, 200);
          const first = emailed();
          assertMatch(first, /^[0-9a-f]{64}$/);
          // Asked for again: only the newest token works.
          assertEquals((await issue()).status, 200);
          const newest = emailed();
          assertEquals((await redeem(first)).status, 401);
          assertEquals([passwords, devices], [[], [DEVICE]]);
          // A database reader finds no token to use: only its hash is kept.
          assertEquals(JSON.stringify(tokens).includes(newest), false);
          assertEquals(
            (await redeem(String(tokens[1]?.["token_hash"]))).status,
            401,
          );

          const back = await redeem(newest);
          assertEquals([back.status, back.body["success"]], [200, true]);
          assertEquals([passwords, devices], [[PASSWORD], []]);
          // Used once.
          assertEquals((await redeem(newest)).status, 401);
          assertEquals(passwords.length, 1);
        } finally {
          globalThis.fetch = fake;
        }
      },
      { RESEND_API_KEY: "key-for-tests" },
      (url, method) => {
        if (url.pathname.endsWith("/admin/users"))
          return Response.json({ users: [LOCKED_OUT] });
        if (url.pathname.endsWith("/rpc/rate_limit_hit"))
          return Response.json(true);
        if (url.pathname.endsWith(`/${LOCKED_OUT.id}/factors`))
          return Response.json(devices.map((id) => ({ id })));
        const device = /\/factors\/([^/]+)$/.exec(url.pathname)?.[1];
        if (device && method === "DELETE") {
          devices = devices.filter((id) => id !== device);
          return Response.json({ id: device });
        }
        return null;
      },
    );
  },
);
