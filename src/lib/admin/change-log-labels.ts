import type { AdminRun } from "../../../supabase/functions/_shared/admin-runs";

/**
 * Work an admin starts by hand. The function that does the work writes the
 * row (_shared/admin-activity.ts), and the database writes a price sync's.
 */
export const RUN_LABELS = {
  leaked_password_tested: "Leaked password test run",
  link_check_started: "Link check started",
  popular_tests_refreshed: "Most popular labels refreshed",
  price_sync_requested: "Price sync asked for by hand",
  recovery_token_sent: "Recovery token emailed",
  sitemap_sent: "Sitemap sent to Google",
  test_counts_checked: "Test counts checked",
} as const satisfies Record<AdminRun | "price_sync_requested", string>;

/**
 * Plain words for what the change log stores. A migration or a function that
 * writes a new action or resource type to admin_activity_log adds its words
 * here: src/lib/ci/__tests__/change-log-labels.test.ts reads every place that
 * writes one and fails when a name has none.
 */
export const ACTION_LABELS: Record<string, string> = {
  ...RUN_LABELS,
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
  person_data_erased: "A person's data erased",
  person_data_looked_up: "A person's data looked up",
  promotion_run: "Tests linked again",
  // Written by admin_set_provider_score_hidden(), which comes with the review
  // listings change the owner has yet to apply
  // (docs/access-rules-review-2027-01-02-review-listings.sql).
  review_score_removed: "Review score removed",
  review_score_restored: "Review score put back",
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
  admin_account: "Admin account",
  affiliate_conversions: "Affiliate conversions",
  audit_logs: "Audit trail",
  category_rule: "Category rule",
  clinical_safety: "Clinical safety",
  consumer_complaints: "Complaints",
  cron_job: "Scheduled job",
  edge_function: "Server function",
  encryption_keys: "Encryption key",
  mcp_tool: "AI assistant tool",
  os_plugin: "Plugin",
  personal_data: "Personal data",
  price_sync: "Price sync",
  provider_rating: "Review score",
  provider_test: "Test category",
  provider_test_mapping: "Test links",
  provider_tests: "Provider test",
  scraper_alerts: "Alert",
  search_engines: "Search engines",
  security_alert_recipients: "Alert recipient",
  soc_incident: "Security incident",
  soc_incidents: "Security incidents",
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

/** The text as a database pattern that matches it and nothing else. */
const literal = (text: string): string =>
  text.replace(/[\\^$.|?*+()[\]{}-]/g, "\\$&");

/**
 * What a search for an action asks the database, as a pattern that ignores
 * capitals. It finds a row by its stored name and by the words this page shows
 * for it, among them "AI assistant read: ..." which has no list of names.
 */
export function actionPattern(text: string): string {
  const needle = text.trim().toLowerCase();
  const found = [
    literal(needle),
    ...Object.entries(ACTION_LABELS)
      .filter(([, label]) => label.toLowerCase().includes(needle))
      .map(([name]) => `^${literal(name)}$`),
  ];
  const read = mcpLabel(MCP).toLowerCase();
  if (read.includes(needle)) found.push(`^${literal(MCP)}(?!denied$)`);
  // The tool's own words, with or without the start of the label before them.
  const tool = needle.startsWith(read) ? needle.slice(read.length) : needle;
  if (tool && /\s/.test(tool))
    found.push(
      `^${literal(MCP)}.*${tool.split(/\s+/).map(literal).join("[_-]")}`,
    );
  return `(${found.join("|")})`;
}
