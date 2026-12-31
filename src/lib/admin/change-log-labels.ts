/**
 * Plain words for what the change log stores. A migration or a function that
 * writes a new action or resource type to admin_activity_log adds its words
 * here: src/lib/ci/__tests__/change-log-labels.test.ts reads every place that
 * writes one and fails when a name has none.
 */
export const ACTION_LABELS: Record<string, string> = {
  alert_acknowledged: "Alert acknowledged",
  alert_recipient_delete: "Alert recipient removed",
  alert_recipient_insert: "Alert recipient added",
  alert_recipient_test: "Test alert sent",
  alert_recipient_update: "Alert recipient changed",
  alert_reopened: "Alert reopened",
  audit_console_export: "Audit trail downloaded",
  biomarker_list_applied: "Biomarker list replaced",
  category_rule_saved: "Category rule saved",
  complaint_erased: "Complaint erased",
  complaints_viewed: "Complaints opened",
  conversions_added: "Conversions imported",
  conversions_deleted: "Conversions deleted",
  conversions_updated: "Conversions changed",
  emergency_freeze: "Price syncs frozen",
  emergency_unfreeze: "Price syncs released",
  indexnow_submitted: "Addresses sent to IndexNow",
  "mcp.denied": "AI assistant refused",
  os_plugin_secret_removed: "Plugin credential removed",
  os_plugin_secret_set: "Plugin credential saved",
  os_plugin_settings_saved: "Plugin settings saved",
  os_plugin_turned_off: "Plugin turned off",
  os_plugin_turned_on: "Plugin turned on",
  promotion_run: "Tests linked again",
  test_category_confirmed: "Test category confirmed",
  test_master_changed: "Test moved to another master test",
  // Written by hand before 31/12/2026. Nothing writes these now.
  catalogue_repair_20261216: "Catalogue repaired on 16/12/2026",
  encryption_key_rotated: "Encryption key changed",
  pause_cron_job: "Scheduled job paused",
  pre_promote_snapshot_20261216: "Copy kept before the repair of 16/12/2026",
  resume_cron_job: "Scheduled job started again",
  scraper_alerts_bulk_resolve: "Alerts closed together",
  soc_incidents_bulk_resolve: "Security incidents closed together",
  soc_incidents_resolved: "Security incidents closed",
};

export const RESOURCE_LABELS: Record<string, string> = {
  affiliate_conversions: "Affiliate conversions",
  audit_logs: "Audit trail",
  category_rule: "Category rule",
  clinical_safety: "Clinical safety",
  consumer_complaints: "Complaints",
  edge_function: "Server function",
  mcp_tool: "AI assistant tool",
  os_plugin: "Plugin",
  provider_test: "Test category",
  provider_tests: "Provider test",
  scraper_alerts: "Alert",
  search_engines: "Search engines",
  security_alert_recipients: "Alert recipient",
};

const MCP = "mcp.";
/** "mcp.get_platform_health" is the tool get_platform_health, used by an AI. */
const mcpLabel = (action: string): string =>
  `AI assistant read: ${action.slice(MCP.length).replace(/[_-]/g, " ")}`;

/** Null for a name nobody gave words to: the page then shows it as stored. */
export function actionLabel(action: string): string | null {
  if (Object.hasOwn(ACTION_LABELS, action)) return ACTION_LABELS[action]!;
  return action.startsWith(MCP) ? mcpLabel(action) : null;
}

export const resourceLabel = (type: string): string =>
  Object.hasOwn(RESOURCE_LABELS, type) ? RESOURCE_LABELS[type]! : type;

/**
 * The stored names a search for an action means: those whose words or whose
 * own name hold the text. Empty when it matches none that is known.
 */
export function actionsMatching(text: string): string[] {
  const needle = text.trim().toLowerCase();
  if (!needle) return [];
  return Object.entries(ACTION_LABELS)
    .filter(
      ([name, label]) =>
        name.includes(needle) || label.toLowerCase().includes(needle),
    )
    .map(([name]) => name);
}
