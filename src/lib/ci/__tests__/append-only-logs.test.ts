import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPEND_ONLY_SINCE,
  appendOnlyViolations,
} from "../../../../scripts/lib/append-only-logs.mjs";

/**
 * The change log and the function log are append-only for a signed-in session
 * since migration 20270102174304. scripts/check-rls-grants.mjs refuses a later
 * migration that undoes that. The database side is tested in
 * scripts/sql-tests/run-security-records.sh.
 */
// A made-up file later than any real one, whatever version the real one has.
const LATER = "20991231000000_example.sql";
const found = (sql: string, file = LATER) => appendOnlyViolations(file, sql);

describe("the append-only rule for the change log and the function log", () => {
  it("refuses a grant that lets a session edit or delete a log", () => {
    expect(
      found(
        "grant update, delete on public.admin_activity_log to authenticated;",
      ),
    ).toEqual([
      `${LATER}: grants update, delete on admin_activity_log to a signed-in session`,
    ]);
    expect(
      found("GRANT ALL ON TABLE public.edge_function_logs TO anon;"),
    ).toHaveLength(1);
    expect(
      found("grant truncate on admin_activity_log to public;"),
    ).toHaveLength(1);
  });

  it("refuses a session writing the function log at all", () => {
    expect(
      found("grant insert on public.edge_function_logs to authenticated;"),
    ).toHaveLength(1);
    expect(
      found("grant insert on public.admin_activity_log to authenticated;"),
    ).toEqual([]);
  });

  it("refuses a grant on every table, which covers the logs", () => {
    expect(
      found("grant all on all tables in schema public to authenticated;"),
    ).toHaveLength(2);
    expect(
      found("grant select on all tables in schema public to authenticated;"),
    ).toEqual([]);
  });

  it("reads a statement inside a DO block", () => {
    expect(
      found(
        "do $$ begin\n  if true then grant delete on public.admin_activity_log to authenticated; end if;\nend $$;",
      ),
    ).toHaveLength(1);
  });

  it("refuses a policy that covers editing or deleting", () => {
    expect(
      found(
        'create policy "x" on public.admin_activity_log for all to authenticated using (true);',
      ),
    ).toHaveLength(1);
    expect(
      found(
        "create policy x on public.admin_activity_log to authenticated using (true);",
      ),
    ).toHaveLength(1);
    expect(
      found(
        "create policy x on public.edge_function_logs for insert to authenticated with check (true);",
      ),
    ).toHaveLength(1);
    expect(
      found(
        "create policy x on public.admin_activity_log for delete to authenticated using (true);",
      ),
    ).toHaveLength(1);
  });

  it.each([
    'create policy "x" on "public"."admin_activity_log" for delete to authenticated using (true);',
    'create policy "Admins on duty" on public.admin_activity_log for delete to authenticated using (true);',
    "alter table public.admin_activity_log disable row level security;",
    "do $$ begin execute 'grant delete on public.admin_activity_log to authenticated'; end $$;",
    "select '--'; grant delete on public.edge_function_logs to authenticated;",
  ])("is not deceived by %j", (sql) => expect(found(sql)).toHaveLength(1));

  it("allows what the logs need", () => {
    expect(
      found(
        [
          "grant select on public.edge_function_logs to authenticated;",
          "grant all on public.admin_activity_log to service_role;",
          "revoke update, delete on public.admin_activity_log from authenticated;",
          "create policy x on public.admin_activity_log for insert to authenticated with check (true);",
          "create policy x on public.edge_function_logs for select to authenticated using (true);",
          "create policy x on public.edge_function_logs as restrictive for delete to authenticated using (false);",
          "-- grant delete on public.admin_activity_log to authenticated;",
          "grant update on public.other_table to authenticated;",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("leaves the migrations up to the append-only one alone", () => {
    expect(
      found(
        "grant all on public.admin_activity_log to authenticated;",
        `${APPEND_ONLY_SINCE}_security_logs_append_only.sql`,
      ),
    ).toEqual([]);
  });

  it("holds for every migration in the repository", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const files = readdirSync(dir).filter((file) => file.endsWith(".sql"));
    expect(files.some((file) => file.startsWith(APPEND_ONLY_SINCE))).toBe(true);
    expect(
      files.flatMap((file) =>
        appendOnlyViolations(file, readFileSync(join(dir, file), "utf8")),
      ),
    ).toEqual([]);
  });
});
