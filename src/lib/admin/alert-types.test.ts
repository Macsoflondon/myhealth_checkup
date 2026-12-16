import { describe, expect, it } from "vitest";
import { ROUTED_ALERT_TYPES } from "../../../supabase/functions/security-alert-notify/alerts";
import {
  ALERT_TYPE_OPTIONS,
  DEFAULT_ALERT_TYPES,
  isSentAlertType,
  retiredAlertTypes,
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

  it("gives a new recipient all six", () => {
    expect(DEFAULT_ALERT_TYPES).toHaveLength(6);
    expect(DEFAULT_ALERT_TYPES.every(isSentAlertType)).toBe(true);
  });

  it("marks stored types that are no longer offered, and keeps them", () => {
    const stored = ["critical", "system_down", "high", "all", "critical", "test_alert"];
    expect(retiredAlertTypes(stored)).toEqual(["critical", "high", "all", "test_alert"]);
    expect(retiredAlertTypes(["system_down", "soc_incident_opened"])).toEqual([]);
    expect(retiredAlertTypes(null)).toEqual([]);
  });
});
