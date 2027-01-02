// Emails people whose watched test came down in price. Run by pg_cron four
// times a day. The rules are in alerts.ts.
//
// No page can save an alert while member sign-in is withdrawn, so today it
// reads one table, finds nothing and says so. When alerts exist, each price
// drop is emailed once: the alert is marked before the email goes, and the
// mark is taken back when the email did not go.
import {
  createClient,
  type SupabaseClient,
} from "npm:@supabase/supabase-js@2.51.0";
import { isActiveAccount } from "../_shared/account-status.ts";
import { allRows } from "../_shared/all-rows.ts";
import {
  BRAND_SENDER_NAME,
  sendEmail,
  SUPPORT_ADDRESS,
} from "../_shared/email.ts";
import {
  safeErrorMessage,
  withInvocationLog,
} from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import {
  alertEmail,
  dueDrop,
  type ListedTest,
  type PriceAlert,
  type PriceChange,
  type PriceDrop,
} from "./alerts.ts";

const FUNCTION = "price-alert-checker";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ids named in one request. */
const IDS_AT_ONCE = 100;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function readForTests<T>(
  ids: readonly string[],
  read: (ids: string[]) => Promise<T[]>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += IDS_AT_ONCE)
    rows.push(...(await read(ids.slice(i, i + IDS_AT_ONCE))));
  return rows;
}

/** Marks the alert, if no other run has. False when one has. */
async function mark(
  db: SupabaseClient,
  id: string,
  from: string | null,
  to: string | null,
): Promise<boolean> {
  const update = db
    .from("price_alert_preferences")
    .update({ last_alerted_at: to })
    .eq("id", id);
  const { data, error } = await (
    from === null
      ? update.is("last_alerted_at", null)
      : update.eq("last_alerted_at", from)
  ).select("id");
  if (error) throw new Error("an alert could not be marked");
  return (data ?? []).length > 0;
}

/** Whether the email went. Throws when the alert could not be marked. */
async function tell(
  db: SupabaseClient,
  apiKey: string,
  alert: PriceAlert,
  test: ListedTest,
  drop: PriceDrop,
): Promise<"sent" | "not_sent" | "skipped"> {
  if (!(await isActiveAccount(db, alert.user_id))) return "skipped";
  const { data, error } = await db.auth.admin.getUserById(alert.user_id);
  if (error) return "not_sent";
  const address = data.user?.email;
  if (!address) return "skipped";
  if (!(await mark(db, alert.id, alert.last_alerted_at, drop.upTo)))
    return "skipped";
  const result = await sendEmail(
    {
      to: [address],
      ...alertEmail(test, drop),
      replyTo: SUPPORT_ADDRESS,
    },
    { apiKey, from: SUPPORT_ADDRESS, fromName: BRAND_SENDER_NAME },
  );
  if (result.outcome === "sent") return "sent";
  console.error(`[${FUNCTION}] email ${result.outcome}: ${result.error}`);
  await mark(db, alert.id, drop.upTo, alert.last_alerted_at);
  return "not_sent";
}

Deno.serve(
  withInvocationLog(FUNCTION, async (req) => {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (
      !(await isServiceRoleCaller(
        req.headers.get("Authorization") ?? "",
        serviceKey,
        authAdminProbe(url),
      ))
    )
      return json({ error: "Unauthorized" }, 401);

    try {
      const db = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const alerts = await allRows<PriceAlert>((from, to) =>
        db
          .from("price_alert_preferences")
          .select(
            "id, user_id, test_id, threshold_percentage, last_alerted_at, created_at",
          )
          .eq("enabled", true)
          .order("id")
          .range(from, to),
      );
      if (alerts.length === 0)
        return json({
          success: true,
          message: "No one has a price alert, so there was nothing to check.",
          alerts: 0,
          sent: 0,
        });

      const ids = [
        ...new Set(alerts.map(({ test_id }) => test_id.toLowerCase())),
      ].filter((id) => UUID.test(id));
      const oldest = alerts
        .map((alert) => alert.last_alerted_at ?? alert.created_at)
        .reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b));
      const changes = await readForTests(ids, (some) =>
        allRows<PriceChange>((from, to) =>
          db
            .from("provider_price_changes")
            .select("id, provider_test_id, old_price, new_price, changed_at")
            .in("provider_test_id", some)
            .gte("changed_at", oldest)
            .order("changed_at")
            .order("id")
            .range(from, to),
        ),
      );
      const changed = [...new Set(changes.map((c) => c.provider_test_id))];
      const listed = new Map(
        (
          await readForTests(changed, (some) =>
            allRows<ListedTest>((from, to) =>
              db
                .from("unified_provider_tests")
                .select(
                  "id, test_name, provider_id, provider_name, price, in_stock",
                )
                .in("id", some)
                .order("id")
                .range(from, to),
            ),
          )
        ).map((test) => [test.id, test]),
      );

      const due = alerts.flatMap((alert) => {
        const id = alert.test_id.toLowerCase();
        const test = listed.get(id);
        const drop = dueDrop(
          alert,
          changes.filter((change) => change.provider_test_id === id),
          test,
        );
        return drop && test ? [{ alert, test, drop }] : [];
      });
      const apiKey = Deno.env.get("RESEND_API_KEY");
      if (due.length > 0 && !apiKey)
        return json(
          {
            error: `RESEND_API_KEY is not set, so price alerts due to ${due.length} could not be sent.`,
          },
          503,
        );

      let sent = 0;
      let notSent = 0;
      for (const { alert, test, drop } of due) {
        try {
          const outcome = await tell(db, apiKey ?? "", alert, test, drop);
          if (outcome === "sent") sent++;
          if (outcome === "not_sent") notSent++;
        } catch (error) {
          notSent++;
          console.error(`[${FUNCTION}]`, safeErrorMessage(error));
        }
      }
      const counts = { alerts: alerts.length, due: due.length, sent };
      return notSent > 0
        ? json(
            {
              ...counts,
              error: `${notSent} price alert${notSent === 1 ? "" : "s"} could not be sent.`,
            },
            502,
          )
        : json({ ...counts, success: true });
    } catch (error) {
      console.error(`[${FUNCTION}]`, safeErrorMessage(error));
      return json(
        { error: "The price alerts could not be read, so none was checked." },
        500,
      );
    }
  }),
);
