import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROUTED_ALERT_TYPES } from "../../../supabase/functions/security-alert-notify/alerts";
import {
  ALERT_TYPE_OPTIONS,
  DEFAULT_ALERT_TYPES,
  isSentAlertType,
  alertTypeLabel,
  retiredAlertTypes,
  unroutedAlertTypes,
} from "./alert-types";

describe("alert routing types", () => {
  it("offers exactly the types the email sender routes", () => {
    expect(ALERT_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      ...ROUTED_ALERT_TYPES,
    ]);
    expect(ALERT_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      "cron_failure",
      "rls_failure",
      "backup_restore_failure",
      "system_down",
      "system_recovered",
      "soc_incident_opened",
    ]);
  });

  it("matches the list the database health check uses", () => {
    const sql = readFileSync(
      "supabase/migrations/20261229150000_alert_deliveries.sql",
      "utf8",
    );
    const body =
      /function private\.routed_alert_types\(\)[\s\S]*?array\[([\s\S]*?)\]/.exec(
        sql,
      )?.[1];
    expect([...(body ?? "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(
      [...ROUTED_ALERT_TYPES],
    );
  });

  it("names every type that no enabled recipient receives", () => {
    // The state of 28/12/2026: one recipient, two of six types.
    expect(
      unroutedAlertTypes([
        { enabled: true, alert_types: ["system_down", "system_recovered"] },
        { enabled: false, alert_types: [...DEFAULT_ALERT_TYPES] },
      ]),
    ).toEqual([
      "cron_failure",
      "rls_failure",
      "backup_restore_failure",
      "soc_incident_opened",
    ]);
    expect(
      unroutedAlertTypes([{ enabled: true, alert_types: null }]),
    ).toHaveLength(6);
    expect(unroutedAlertTypes([])).toHaveLength(6);
    expect(
      unroutedAlertTypes([
        { enabled: true, alert_types: [...DEFAULT_ALERT_TYPES] },
      ]),
    ).toEqual([]);
  });

  it("labels sent types and leaves unknown ones as stored", () => {
    expect(alertTypeLabel("cron_failure")).toBe("Scheduled job failed");
    expect(alertTypeLabel("test_alert")).toBe("Test alert");
    // admin-recovery records each token email beside the alerts.
    expect(alertTypeLabel("admin_recovery")).toBe("Admin recovery token");
    expect(alertTypeLabel("something_old")).toBe("something_old");
  });

  it("gives a new recipient all six", () => {
    expect(DEFAULT_ALERT_TYPES).toHaveLength(6);
    expect(DEFAULT_ALERT_TYPES.every(isSentAlertType)).toBe(true);
  });

  it("marks stored types that are no longer offered, and keeps them", () => {
    const stored = [
      "critical",
      "system_down",
      "high",
      "all",
      "critical",
      "test_alert",
    ];
    expect(retiredAlertTypes(stored)).toEqual([
      "critical",
      "high",
      "all",
      "test_alert",
    ]);
    expect(retiredAlertTypes(["system_down", "soc_incident_opened"])).toEqual(
      [],
    );
    expect(retiredAlertTypes(null)).toEqual([]);
  });
});
