import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HELD_LABELS } from "@/api/supabase/person-data.api";

/**
 * Every table that holds something naming a person (an email address, a
 * network address, a browser's name, an account or session id, a name, a
 * telephone number) is reached by an erasure request, or is named here with
 * the reason it is not. Crux Control, Complaints, "Erase a person's data"
 * runs the erasure: private.person_data() in *_admin_erase_person.sql.
 *
 * When this fails for a new table, pick one:
 *   - add a line to the list in private.person_data() (a new migration), a
 *     check to scripts/sql-tests/erase-person.test.sql and words to
 *     HELD_LABELS;
 *   - give its account column a foreign key to auth.users with "on delete
 *     cascade" and name it in LEAVES_WITH_ACCOUNT;
 *   - name it in KEPT with the reason.
 */
const NAMES_A_PERSON =
  /(^|_)(email|ip|ip_address|ip_hash|user_agent|browser|user_id|session_id|session_hash|anonymous_id|phone|phone_number|mobile|telephone|first_name|last_name|full_name|surname|contact_name|date_of_birth|dob|postcode|postal_code|address_line\d|client_key|visitor_id|device_id|member_id|customer_id|account_id|health_profile_id)($|_)/;
/** A column called "name" says a person in these tables. */
const NAME_COLUMN = new Set(["consumer_complaints"]);

/** The account column cascades from auth.users (checked on live 01/01/2027). */
const LEAVES_WITH_ACCOUNT = [
  "biomarker_readings",
  "clinical_biomarker_history",
  "clinical_consent_records",
  "clinical_fhir_bundles",
  "clinical_gp_notifications",
  "clinical_patient_uploads",
  "data_access_requests",
  "favorites",
  "health_insights",
  "health_profiles",
  "health_queries",
  "mfa_backup_codes",
  "notification_history",
  "price_alert_preferences",
  "saved_comparisons",
  "saved_providers",
  "test_results",
  "uploaded_test_results",
  "user_consents",
  "user_health_data",
  "user_health_scores",
  "user_preferences",
  "user_profiles",
  "user_roles",
];

/** Leaves with health_profiles, which leaves with the account (live, 01/01/2027). */
const LEAVES_WITH_RECORD = [
  "diagnostic_reports",
  "observations",
  "source_documents",
];

/** Not reached by an erasure request, and why. */
const KEPT: Record<string, string> = {
  admin_activity_log:
    "What administrators did. 400 days. The actor is set to null with the account.",
  admin_recovery_tokens:
    "Administrators only. Leaves with the account, and after 400 days.",
  affiliate_click_rate_limits: "A keyed code that names nobody. 3 hours.",
  api_rate_limits: "Keyed codes that name nobody. 2 days at most.",
  audit_logs:
    "400 days. The erasure clears the copies of the person's rows it holds. The actor is set to null with the account.",
  clinical_review_comments:
    "The clinician who wrote it. The comment leaves with the person's record.",
  csp_reports: "A keyed code of the network. 30 days.",
  protected_call_log: "A keyed code of the network. 90 days.",
  result_release_events:
    "Who released a result. Leaves with the person's record.",
  role_audit_log:
    "Who was given which role. An id that leads nowhere once the account is gone. 365 days.",
  scrape_operations:
    "The administrator who started it. Set to null with the account.",
  security_alert_recipients:
    "Where our alerts go. Removed under Alert routing, and the search says when an address is on it.",
  web_vitals: "A code for one page load that nothing else holds. 90 days.",
};

/** Table name to column names, from the generated types. */
function tables(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const lines = readFileSync(
    "src/integrations/supabase/types.ts",
    "utf8",
  ).split("\n");
  let schema = "";
  let section = "";
  let table = "";
  let inRow = false;
  for (const line of lines) {
    const indent = line.length - line.trimStart().length;
    const word = line.trim();
    const key = word.split(":")[0]!.split("?")[0]!;
    if (indent === 2 && word.endsWith("{")) schema = key;
    else if (indent === 4 && word.endsWith("{")) section = key;
    else if (schema !== "public" || section !== "Tables") continue;
    else if (indent === 6 && word.endsWith("{")) {
      table = key;
      found.set(table, []);
    } else if (indent === 8) inRow = word === "Row: {";
    else if (indent === 10 && inRow) found.get(table)!.push(key);
  }
  return found;
}

/** The tables in the list of private.person_data(), from its newest definition. */
function erased(): string[] {
  const dir = "supabase/migrations";
  const newest = readdirSync(dir)
    .sort()
    .map((file) => readFileSync(`${dir}/${file}`, "utf8"))
    .filter((sql) => /function private\.person_data\(/.test(sql))
    .filter((sql) => sql.includes("as t (store, email_column"))
    .at(-1)!;
  const list = newest.slice(
    newest.indexOf("-- table, email column"),
    newest.indexOf("as t (store, email_column"),
  );
  return [...list.matchAll(/^ *\('([a-z_]+)',/gm)].map((m) => m[1]!);
}

/** A yearly part of a table is the table: ai_operation_logs_2027. */
const whole = (table: string): string => table.replace(/_20\d\d$/, "");

const namesAPerson = (table: string, columns: string[]): boolean =>
  columns.some(
    (column) =>
      NAMES_A_PERSON.test(column) ||
      (column === "name" && NAME_COLUMN.has(table)),
  );

/** The tables that hold something naming a person and that nothing covers. */
const uncovered = (all: Map<string, string[]>, covered: Set<string>) =>
  [...all]
    .filter(([table, columns]) => namesAPerson(table, columns))
    .map(([table]) => whole(table))
    .filter((table) => !covered.has(table));

describe("an erasure request reaches every table that names a person", () => {
  const all = tables();
  const covered = new Set([
    ...erased(),
    ...LEAVES_WITH_ACCOUNT,
    ...LEAVES_WITH_RECORD,
    ...Object.keys(KEPT),
  ]);

  it("reads the tables and the list", () => {
    expect(all.size).toBeGreaterThan(80);
    expect(all.get("newsletter_subscribers")).toContain("consent_ip");
    expect(erased()).toContain("funnel_events");
    expect(erased().length).toBeGreaterThanOrEqual(15);
  });

  it("every table with such a column is erased, leaves with the account, or has a reason", () => {
    expect(uncovered(all, covered)).toEqual([]);
  });

  it("a new table with such a column fails", () => {
    for (const column of [
      "email",
      "consent_ip",
      "recipient_email",
      "user_id",
      "mobile",
      "surname",
      "date_of_birth",
      "home_postcode",
      "visitor_id",
      "health_profile_id",
    ])
      expect(
        uncovered(new Map([["waiting_list", ["id", column]]]), covered),
      ).toEqual(["waiting_list"]);
    expect(
      uncovered(new Map([["prices", ["id", "description", "zip"]]]), covered),
    ).toEqual([]);
  });

  it("names no table twice and none that is gone", () => {
    const named = [
      ...erased(),
      ...LEAVES_WITH_ACCOUNT,
      ...LEAVES_WITH_RECORD,
      ...Object.keys(KEPT),
    ];
    expect(named.filter((t, i) => named.indexOf(t) !== i)).toEqual([]);
    expect(named.filter((t) => !all.has(t))).toEqual([]);
  });

  it("the panel has words for every table the erasure counts", () => {
    expect(Object.keys(HELD_LABELS).sort()).toEqual(
      [...erased(), "audit_logs", "sign_in_log"].sort(),
    );
  });

  it("each erased table has its own check in the scenarios", () => {
    const suite = readFileSync(
      "scripts/sql-tests/erase-person.test.sql",
      "utf8",
    );
    expect(
      erased().filter((table) => !suite.includes(`('public.${table}', `)),
    ).toEqual([]);
  });
});
