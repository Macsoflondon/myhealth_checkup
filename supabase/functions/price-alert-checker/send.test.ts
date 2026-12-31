// When an alert is due, and what happens to its email. Needs no network.
import { strict as assert } from "node:assert";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import {
  alertEmail,
  dueDrop,
  type ListedTest,
  type PriceAlert,
  type PriceChange,
} from "./alerts.ts";

const handler = await captureHandler(() => import("./index.ts"));

const T1 = "aaaaaaaa-1111-4111-8111-111111111111";
const alert: PriceAlert = {
  id: "alert",
  user_id: "22222222-2222-4222-8222-222222222222",
  test_id: T1,
  threshold_percentage: 10,
  last_alerted_at: null,
  created_at: "2026-12-01T09:00:00+00:00",
};
const change = (
  id: number,
  old_price: number,
  new_price: number,
  changed_at: string,
): PriceChange => ({
  id,
  provider_test_id: T1,
  old_price,
  new_price,
  changed_at,
});
const listed = (price: number | null): ListedTest => ({
  id: T1,
  test_name: "Iron & <Ferritin> | Check",
  provider_id: "medichecks",
  provider_name: "Medichecks",
  price,
});
const drop = change(1, 100, 80, "2026-12-10T06:02:11.570679+00:00");

Deno.test(
  "an alert is due when the price reaches the target, not before",
  () => {
    const due = (threshold: number, price: number) =>
      dueDrop(
        { ...alert, threshold_percentage: threshold },
        [change(1, 100, price, drop.changed_at)],
        listed(price),
      );
    assert.deepEqual(due(10, 90), { from: 100, to: 90, upTo: drop.changed_at });
    assert.deepEqual(due(10, 80)?.to, 80);
    assert.equal(due(10, 90.01), null);
    assert.equal(due(10, 110), null);
    // A placeholder, a missing price and a threshold of nothing are no offer.
    assert.equal(due(10, 0), null);
    assert.equal(due(0, 80), null);
    assert.equal(dueDrop(alert, [drop], listed(null)), null);
    assert.equal(dueDrop(alert, [drop], undefined), null);
    assert.equal(dueDrop(alert, [], listed(80)), null);
  },
);

Deno.test("a sold-out test is not due until it is back on sale", async () => {
  const stocked = (in_stock: boolean | null) =>
    dueDrop(alert, [drop], { ...listed(80), in_stock });
  assert.equal(stocked(false), null);
  assert.equal(stocked(true)?.to, 80);
  assert.equal(stocked(null)?.to, 80);
  // No email, and no mark that would hide the drop later.
  const run = await check({ inStock: false });
  assert.deepEqual(
    [run.status, run.body["due"], run.mails, run.marks],
    [200, 0, 0, []],
  );
  assert.match(run.columns, /\bin_stock\b/);
});

Deno.test("small drops add up, a price that went back up is no drop", () => {
  const steps = [
    change(1, 100, 94, "2026-12-10T06:00:00+00:00"),
    change(2, 94, 88, "2026-12-20T06:00:00+00:00"),
  ];
  assert.deepEqual(dueDrop(alert, steps, listed(88)), {
    from: 100,
    to: 88,
    upTo: steps[1].changed_at,
  });
  assert.equal(
    dueDrop(
      alert,
      [drop, change(2, 80, 100, steps[1].changed_at)],
      listed(100),
    ),
    null,
  );
});

Deno.test(
  "a change someone was told about, or from before the alert, never counts again",
  () => {
    const told = { ...alert, last_alerted_at: drop.changed_at };
    assert.equal(dueDrop(told, [drop], listed(80)), null);
    const early = { ...alert, created_at: "2026-12-11T00:00:00+00:00" };
    assert.equal(dueDrop(early, [drop], listed(80)), null);
    // A further drop is measured from the price they were told.
    const next = change(2, 80, 70, "2026-12-12T06:00:00+00:00");
    assert.deepEqual(dueDrop(told, [drop, next], listed(70)), {
      from: 80,
      to: 70,
      upTo: next.changed_at,
    });
  },
);

Deno.test(
  "the email states facts, links to the test and escapes its name",
  () => {
    const email = alertEmail(listed(80), {
      from: 100,
      to: 80.5,
      upTo: drop.changed_at,
    });
    assert.match(
      email.text,
      /Medichecks now lists .* at £80\.50\. It was £100\./,
    );
    assert.match(email.text, new RegExp(`/provider/medichecks/tests/${T1}`));
    assert.match(email.html, /&lt;Ferritin&gt;/);
    assert.equal(/!|%|great|save|—|🎉/i.test(email.text), false);
    assert.equal(
      /[\r\n]/.test(
        alertEmail(
          { ...listed(80), test_name: "a\r\nBcc: x" },
          {
            from: 2,
            to: 1,
            upTo: "",
          },
        ).subject,
      ),
      false,
    );
  },
);

async function check(
  options: {
    alerts?: PriceAlert[];
    resend?: () => Response;
    key?: string | null;
    markFails?: boolean;
    takenByAnotherRun?: boolean;
    status?: "active" | "suspended";
    readFails?: boolean;
    inStock?: boolean | null;
  } = {},
) {
  const marks: string[] = [];
  const reads: string[] = [];
  let mails = 0;
  let columns = "";
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    { status: options.status ?? "active" },
    async () => {
      const response = await handler(
        new Request("https://test.local/price-alert-checker", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    { RESEND_API_KEY: options.key === undefined ? "key" : options.key },
    (url, method) => {
      if (url.hostname === "api.resend.com") {
        mails++;
        return (options.resend ?? (() => Response.json({ id: "mail" })))();
      }
      const table = url.pathname.split("/").pop() ?? "";
      if (table === "price_alert_preferences") {
        if (method === "PATCH") {
          marks.push(url.searchParams.get("last_alerted_at") ?? "");
          if (options.markFails)
            return Response.json({ message: "down" }, { status: 500 });
          return Response.json(
            options.takenByAnotherRun ? [] : [{ id: "alert" }],
          );
        }
        reads.push(table);
        return options.readFails
          ? Response.json({ message: "secret detail" }, { status: 500 })
          : Response.json(options.alerts ?? [alert]);
      }
      if (table === "provider_price_changes") {
        reads.push(table);
        return Response.json([drop]);
      }
      if (table === "unified_provider_tests") {
        reads.push(table);
        columns = url.searchParams.get("select") ?? "";
        return Response.json([
          { ...listed(80), in_stock: options.inStock ?? null },
        ]);
      }
      if (url.pathname.includes("/auth/v1/admin/users/"))
        return Response.json({ id: "user", email: "member@example.test" });
      return null;
    },
  );
  return { ...result!, marks, mails, reads, columns };
}

Deno.test(
  "with no saved alert it reads one table and says there was nothing to check",
  async () => {
    const { status, body, reads, mails } = await check({
      alerts: [],
      key: null,
    });
    assert.equal(status, 200);
    assert.match(String(body["message"]), /nothing to check/);
    assert.deepEqual([reads, mails], [["price_alert_preferences"], 0]);
  },
);

Deno.test("a drop is marked first, then emailed once", async () => {
  const { status, body, marks, mails } = await check();
  assert.deepEqual([status, body["sent"], mails], [200, 1, 1]);
  assert.deepEqual(marks, ["is.null"]);
  const again = await check({
    alerts: [{ ...alert, last_alerted_at: drop.changed_at }],
  });
  assert.deepEqual([again.status, again.body["due"], again.mails], [200, 0, 0]);
});

Deno.test(
  "a refused email takes the mark back, and the run fails in one sentence",
  async () => {
    const { status, body, marks, mails } = await check({
      resend: () =>
        Response.json(
          { message: "You can only send to x@y.zz" },
          { status: 403 },
        ),
    });
    assert.equal(status, 502);
    assert.equal(body["error"], "1 price alert could not be sent.");
    assert.equal(mails, 1);
    assert.deepEqual(marks, ["is.null", `eq.${drop.changed_at}`]);
  },
);

Deno.test(
  "nothing is emailed when the alert cannot be marked, or another run has it, or the account is suspended",
  async () => {
    const unmarked = await check({ markFails: true });
    assert.deepEqual([unmarked.status, unmarked.mails], [502, 0]);
    const taken = await check({ takenByAnotherRun: true });
    assert.deepEqual([taken.status, taken.mails], [200, 0]);
    const suspended = await check({ status: "suspended" });
    assert.deepEqual(
      [suspended.status, suspended.mails, suspended.marks],
      [200, 0, []],
    );
  },
);

Deno.test(
  "no email key and a failed read are errors that hold no detail",
  async () => {
    const noKey = await check({ key: null });
    assert.deepEqual([noKey.status, noKey.marks], [503, []]);
    assert.match(String(noKey.body["error"]), /RESEND_API_KEY/);
    const down = await check({ readFails: true });
    assert.equal(down.status, 500);
    assert.equal(JSON.stringify(down.body).includes("secret"), false);
  },
);

Deno.test(
  "a caller without the service key is refused before any read",
  async () => {
    await withFakeSupabase({}, async (work) => {
      for (const authorization of ["", "Bearer wrong", "Bearer a.b.c"]) {
        const response = await handler(
          new Request("https://test.local/price-alert-checker", {
            method: "POST",
            headers: { Authorization: authorization },
          }),
        );
        assert.equal(response.status, 401);
        await response.text();
      }
      assert.deepEqual(work, []);
    });
  },
);
