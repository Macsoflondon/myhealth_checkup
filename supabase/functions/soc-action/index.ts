// SOC reversible admin actions.
// Admin-only. A closing action records the rows it changed in its event, and
// its Undo reopens exactly those rows. Every action is safe to re-run.

import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const BodySchema = z.object({
  incident_id: z.string().uuid(),
  action: z.enum([
    "acknowledge_scraper_alerts_for_entity",
    "resolve_operational_alerts_for_entity",
    "reverse_acknowledge_scraper_alerts_for_entity",
    "reverse_resolve_operational_alerts_for_entity",
  ]),
});

function jsonResp(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "soc-action",
      async (req) => {
        if (req.method !== "POST")
          return jsonResp({ error: "method not allowed" }, 405);

        const url = Deno.env.get("SUPABASE_URL");
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
        if (!url || !serviceKey || !anonKey)
          return jsonResp({ error: "server not configured" }, 500);

        const authHeader = req.headers.get("Authorization");
        if (!authHeader) return jsonResp({ error: "not authenticated" }, 401);

        // Admin check via caller token
        const callerClient = createClient(url, anonKey, {
          global: { headers: { Authorization: authHeader } },
          auth: { persistSession: false },
        });
        const { data: userData, error: userErr } =
          await callerClient.auth.getUser();
        if (userErr || !userData.user)
          return jsonResp({ error: "not authenticated" }, 401);
        // Two-step sign-in, the admin role and an account that is not suspended.
        const refusal = await verifyAdminCaller(authHeader);
        if (refusal) return jsonResp({ error: refusal.error }, refusal.status);

        // A body that is not JSON used to throw here and answer 500.
        let sent: unknown;
        try {
          sent = await req.json();
        } catch {
          return jsonResp(
            { error: "The request body is not valid JSON." },
            400,
          );
        }
        const parsed = BodySchema.safeParse(sent);
        if (!parsed.success)
          return jsonResp({ error: parsed.error.flatten().fieldErrors }, 400);
        const { incident_id, action } = parsed.data;

        const service = createClient(url, serviceKey, {
          auth: { persistSession: false },
        });
        const { data: incident } = await service
          .from("soc_incidents")
          .select("id, source, entity")
          .eq("id", incident_id)
          .maybeSingle();
        if (!incident) return jsonResp({ error: "incident not found" }, 404);

        let affected = 0;
        const detail: Record<string, unknown> = {
          action,
          entity: incident.entity,
        };

        /**
         * The rows the newest run of a closing action on this incident changed.
         * A run that found nothing left to close is passed over: it must not
         * hide the run before it, whose rows are the ones to reopen.
         * Undo reopens those and no others: it used to reopen every alert ever
         * closed for the same provider and type, however and whenever it was
         * closed. Null when that run recorded no rows (before 30/12/2026).
         */
        const lastClosed = async (
          forward: string,
        ): Promise<string[] | null> => {
          const { data, error } = await service
            .from("soc_incident_events")
            .select("detail")
            .eq("incident_id", incident_id)
            .eq("detail->>action", forward)
            .order("created_at", { ascending: false })
            .limit(50);
          if (error) throw new Error(error.message);
          const runs = (data ?? []).map((event) => {
            const ids = (event.detail as { ids?: unknown } | null)?.ids;
            return Array.isArray(ids) &&
              ids.every((id) => typeof id === "string")
              ? (ids as string[])
              : null;
          });
          const last = runs.find((ids) => ids === null || ids.length > 0);
          return last === undefined ? (runs[0] ?? null) : last;
        };
        const NOT_RECORDED =
          "The alerts this incident closed were not recorded, so Undo cannot tell them from alerts closed at other times. Reopen the ones you need one at a time.";
        /** Updates the given rows in groups, so the request stays short. */
        const reopen = async (
          table: "scraper_alerts" | "operational_alerts",
          change: Record<string, boolean | null>,
          closedColumn: string,
          ids: string[],
        ): Promise<string[]> => {
          const done: string[] = [];
          for (let at = 0; at < ids.length; at += 100) {
            const { data, error } = await service
              .from(table)
              .update(change)
              .in("id", ids.slice(at, at + 100))
              .eq(closedColumn, true)
              .select("id");
            if (error) throw new Error(error.message);
            done.push(...(data ?? []).map((row) => String(row.id)));
          }
          return done;
        };

        try {
          switch (action) {
            case "acknowledge_scraper_alerts_for_entity": {
              if (incident.source !== "scraper-alert")
                return jsonResp(
                  { error: "action requires scraper-alert source" },
                  400,
                );
              // The entity is "<provider>:<type>". A provider can hold colons of
              // its own ("ip:2001:db8::1" for a burst of refused calls), so the
              // type is what follows the last one.
              const entity = incident.entity ?? "";
              const cut = entity.lastIndexOf(":");
              const providerId = cut > 0 ? entity.slice(0, cut) : "";
              const alertType = cut > 0 ? entity.slice(cut + 1) : "";
              if (!providerId || !alertType)
                return jsonResp({ error: "cannot parse entity" }, 400);
              const { data, error } = await service
                .from("scraper_alerts")
                .update({
                  acknowledged: true,
                  acknowledged_by: userData.user.id,
                  acknowledged_at: new Date().toISOString(),
                })
                .eq("provider_id", providerId)
                .eq("alert_type", alertType)
                .eq("acknowledged", false)
                .select("id");
              if (error) throw new Error(error.message);
              detail.ids = (data ?? []).map((row) => String(row.id));
              affected = data?.length ?? 0;
              break;
            }
            case "reverse_acknowledge_scraper_alerts_for_entity": {
              if (incident.source !== "scraper-alert")
                return jsonResp(
                  { error: "action requires scraper-alert source" },
                  400,
                );
              const ids = await lastClosed(
                "acknowledge_scraper_alerts_for_entity",
              );
              if (!ids) return jsonResp({ error: NOT_RECORDED }, 409);
              detail.ids = await reopen(
                "scraper_alerts",
                {
                  acknowledged: false,
                  acknowledged_by: null,
                  acknowledged_at: null,
                },
                "acknowledged",
                ids,
              );
              affected = (detail.ids as string[]).length;
              break;
            }
            case "resolve_operational_alerts_for_entity": {
              if (incident.source !== "operational-alert")
                return jsonResp(
                  { error: "action requires operational-alert source" },
                  400,
                );
              // "<source>:<type>:<name>". The name is the rest, colons and all,
              // and "?" stands for a type or name the alert does not have.
              const [src = "", entType = "?", ...rest] = (
                incident.entity ?? ""
              ).split(":");
              const entName = rest.length > 0 ? rest.join(":") : "?";
              let rows = service
                .from("operational_alerts")
                .update({
                  is_resolved: true,
                  resolved_by: userData.user.id,
                  resolved_at: new Date().toISOString(),
                })
                .eq("source", src)
                .eq("is_resolved", false);
              rows =
                entType === "?"
                  ? rows.is("entity_type", null)
                  : rows.eq("entity_type", entType);
              rows =
                entName === "?"
                  ? rows.is("entity_name", null)
                  : rows.eq("entity_name", entName);
              const { data, error } = await rows.select("id");
              if (error) throw new Error(error.message);
              detail.ids = (data ?? []).map((row) => String(row.id));
              affected = data?.length ?? 0;
              break;
            }
            case "reverse_resolve_operational_alerts_for_entity": {
              if (incident.source !== "operational-alert")
                return jsonResp(
                  { error: "action requires operational-alert source" },
                  400,
                );
              const ids = await lastClosed(
                "resolve_operational_alerts_for_entity",
              );
              if (!ids) return jsonResp({ error: NOT_RECORDED }, 409);
              detail.ids = await reopen(
                "operational_alerts",
                { is_resolved: false, resolved_by: null, resolved_at: null },
                "is_resolved",
                ids,
              );
              affected = (detail.ids as string[]).length;
              break;
            }
          }
        } catch (error) {
          console.error("soc-action:", error);
          return jsonResp(
            {
              error:
                "The alerts could not be read or changed. Refresh the list, then try again.",
            },
            500,
          );
        }

        detail.affected = affected;
        const { error: eventError } = await service
          .from("soc_incident_events")
          .insert({
            incident_id,
            actor_id: userData.user.id,
            event_type: "note",
            detail: { note: `Action executed: ${action}`, ...detail },
          });
        // Undo reads that event. Without it the change stands and cannot be
        // undone from here, so the admin has to know.
        if (eventError) {
          console.error("soc-action: the event was not stored");
          return jsonResp(
            {
              error: `The action changed ${affected} ${affected === 1 ? "alert" : "alerts"}, but the incident's history did not keep it. Undo will not find them.`,
            },
            500,
          );
        }

        return jsonResp({ ok: true, action, affected });
      },
      "admins",
    ),
  ),
);
