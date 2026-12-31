#!/usr/bin/env bash
# Quarterly Supabase backup restore test.
# See docs/BACKUP_RESTORE_TEST_RUNBOOK.md
#
# Usage:
#   SOURCE_DB_URL=... bash scripts/backup-restore-test.sh capture
#   SOURCE_DB_URL=... RESTORE_DB_URL=... BACKUP_FILE=... bash scripts/backup-restore-test.sh run
#
# A failed run emails the alert recipients only when ALERT_SERVICE_KEY holds the
# service role key: security-alert-notify answers 401 to anyone else.
# EVIDENCE_ROOT changes where the evidence goes (default: evidence/backups).
# Tested by scripts/sql-tests/run-backup-restore.sh.

set -euo pipefail

CMD="${1:-help}"
QUARTER="$(date -u +'%Y-Q%q' 2>/dev/null || python3 -c 'import datetime as d;n=d.datetime.now(d.timezone.utc);print(f"{n.year}-Q{((n.month-1)//3)+1}")')"
EVIDENCE_DIR="${EVIDENCE_ROOT:-evidence/backups}/${QUARTER}"
mkdir -p "${EVIDENCE_DIR}"

CANARY_TABLES=(
  user_profiles
  user_roles
  orders
  test_results
  audit_logs
  csp_reports
  provider_tests
  biomarkers_library
)

CRITICAL_FUNCTIONS=(
  has_role
  is_current_user_admin
  apply_audit_retention
  cleanup_old_rate_limits
  handle_new_user_profile
)

capture_counts() {
  local url="$1" out="$2"
  echo "{" > "$out"
  local first=1
  for t in "${CANARY_TABLES[@]}"; do
    local c
    c=$(psql "$url" -At -c "SELECT count(*) FROM public.${t};" 2>/dev/null || echo "ERR")
    [ $first -eq 1 ] && first=0 || echo "," >> "$out"
    printf '  "%s": "%s"' "$t" "$c" >> "$out"
  done
  echo "" >> "$out"
  echo "}" >> "$out"
}

# The canary tables whose rows could not be counted, comma separated.
uncounted() {
  python3 -c 'import json,sys;print(",".join(k for k,v in json.load(open(sys.argv[1])).items() if not str(v).isdigit()))' "$1"
}

case "$CMD" in
  capture)
    : "${SOURCE_DB_URL:?set SOURCE_DB_URL}"
    echo "→ Capturing source row counts..."
    capture_counts "$SOURCE_DB_URL" "${EVIDENCE_DIR}/source-counts.json"
    echo "✓ Written ${EVIDENCE_DIR}/source-counts.json"
    cat "${EVIDENCE_DIR}/source-counts.json"
    UNREAD=$(uncounted "${EVIDENCE_DIR}/source-counts.json")
    if [ -n "$UNREAD" ]; then
      echo "✗ These tables could not be counted in the source: ${UNREAD}" >&2
      exit 1
    fi
    ;;

  run)
    : "${RESTORE_DB_URL:?set RESTORE_DB_URL}"
    : "${BACKUP_FILE:?set BACKUP_FILE path to .dump or .sql.gz}"
    [ -f "$BACKUP_FILE" ] || { echo "Backup file not found: $BACKUP_FILE"; exit 1; }
    [ -f "${EVIDENCE_DIR}/source-counts.json" ] || { echo "Run 'capture' first."; exit 1; }

    LOG="${EVIDENCE_DIR}/restore.log"
    REPORT="${EVIDENCE_DIR}/restore-test-${QUARTER}.json"
    START=$(date -u +%s)

    # Whether the restore ran to its end. psql goes on after an error and answers 0.
    # pg_restore goes on too and answers 1, after a line that counts the errors it
    # passed over: often a policy or a grant for a role the new project lacks.
    # Without that line it stopped early.
    RESTORE_STATUS=0
    echo "→ Restoring $BACKUP_FILE into disposable project..."
    if [[ "$BACKUP_FILE" == *.gz ]]; then
      gunzip -c "$BACKUP_FILE" | psql "$RESTORE_DB_URL" -v ON_ERROR_STOP=0 > "$LOG" 2>&1 || RESTORE_STATUS=$?
      BACKUP_TABLES=$(gunzip -c "$BACKUP_FILE" 2>/dev/null | sed -nE 's/^CREATE (UNLOGGED )?TABLE public\."?([^" (]+)"? .*/\2/p' || true)
    else
      pg_restore --no-owner --no-privileges --clean --if-exists \
        -d "$RESTORE_DB_URL" "$BACKUP_FILE" > "$LOG" 2>&1 || RESTORE_STATUS=$?
      BACKUP_TABLES=$(pg_restore -l "$BACKUP_FILE" 2>/dev/null | sed -nE 's/^[0-9]+; [0-9]+ [0-9]+ TABLE public ([^ ]+) .*/\1/p' || true)
      if [ "$RESTORE_STATUS" -eq 1 ] && grep -q 'errors ignored on restore' "$LOG"; then RESTORE_STATUS=0; fi
    fi
    RESTORE_END=$(date -u +%s)

    echo "→ Capturing restored row counts..."
    capture_counts "$RESTORE_DB_URL" "${EVIDENCE_DIR}/restored-counts.json"

    echo "→ Verifying per-table RLS posture (full evidence dump)..."
    RLS_CSV="${EVIDENCE_DIR}/rls-per-table.csv"
    psql "$RESTORE_DB_URL" -c "\COPY (
      SELECT
        t.schemaname,
        t.tablename,
        t.rowsecurity                                            AS rls_enabled,
        COALESCE(p.policy_count, 0)                              AS policy_count,
        COALESCE(p.policy_names, '{}')                           AS policy_names,
        has_table_privilege('anon',          format('%I.%I', t.schemaname, t.tablename), 'SELECT') AS anon_select,
        has_table_privilege('anon',          format('%I.%I', t.schemaname, t.tablename), 'INSERT') AS anon_insert,
        has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'SELECT') AS auth_select,
        has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'INSERT') AS auth_insert,
        has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'UPDATE') AS auth_update,
        has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'DELETE') AS auth_delete,
        CASE
          WHEN t.rowsecurity = false                            THEN 'FAIL: RLS disabled'
          WHEN COALESCE(p.policy_count,0) = 0                    THEN 'PASS: RLS on with no policies (deny-all)'
          ELSE 'PASS'
        END AS verdict
      FROM pg_tables t
      LEFT JOIN (
        SELECT schemaname, tablename,
               count(*) AS policy_count,
               array_agg(policyname) AS policy_names
        FROM pg_policies
        GROUP BY schemaname, tablename
      ) p ON p.schemaname = t.schemaname AND p.tablename = t.tablename
      WHERE t.schemaname = 'public'
      ORDER BY t.tablename
    ) TO STDOUT WITH CSV HEADER" > "$RLS_CSV"

    RLS_OFF=$(awk -F, 'NR>1 && $3=="f"{c++} END{print c+0}' "$RLS_CSV")
    RLS_NO_POLICY=$(awk -F, 'NR>1 && $3=="t" && $4==0{c++} END{print c+0}' "$RLS_CSV")
    RLS_FAIL_TABLES=$(awk -F, 'NR>1 && $NF ~ /^"?FAIL/{print $2}' "$RLS_CSV" | tr -d '"' | paste -sd, -)
    # Row security on with no policy shuts everyone out but the service role.
    # Production has tables built that way on purpose, so they are listed for
    # the reader and do not fail the test.
    RLS_DENY_ALL_TABLES=$(awk -F, 'NR>1 && $3=="t" && $4==0{print $2}' "$RLS_CSV" | paste -sd, -)
    TOTAL_TABLES=$(($(wc -l < "$RLS_CSV") - 1))

    echo "   ${TOTAL_TABLES} tables checked | ${RLS_OFF} without RLS | ${RLS_NO_POLICY} RLS-on-no-policy"
    [ -n "$RLS_FAIL_TABLES" ] && echo "   FAIL tables: $RLS_FAIL_TABLES"
    [ -n "$RLS_DENY_ALL_TABLES" ] && echo "   Closed to everyone (for information): $RLS_DENY_ALL_TABLES"

    echo "→ Verifying critical functions..."
    MISSING_FNS=()
    for fn in "${CRITICAL_FUNCTIONS[@]}"; do
      exists=$(psql "$RESTORE_DB_URL" -At -c \
        "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='${fn}';")
      [ "$exists" -gt 0 ] || MISSING_FNS+=("$fn")
    done

    echo "→ Looking for tables and rows the restore lost..."
    RESTORED_TABLES=$(psql "$RESTORE_DB_URL" -At -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public';")
    LOST_TABLES=$(comm -23 <(echo "$BACKUP_TABLES" | sed '/^$/d' | sort -u) <(echo "$RESTORED_TABLES" | sort -u) | paste -sd, -)
    [ -n "$LOST_TABLES" ] && echo "   Tables in the backup that were not restored: $LOST_TABLES"
    # Log lines that mean data was lost. "could not" alone also starts harmless errors.
    LOSS_LINES=$(grep -cE 'FATAL|PANIC|could not open file|could not read|No space left on device|COPY failed for table|^CONTEXT: +COPY ' "$LOG" || true)
    [ "$RESTORE_STATUS" -eq 0 ] || echo "   The restore stopped before its end (status ${RESTORE_STATUS})."
    [ "$LOSS_LINES" -eq 0 ] || echo "   ${LOSS_LINES} log lines say data was lost. Read ${LOG}."

    echo "→ Computing drift..."
    UNCOUNTED=$(printf '%s,%s' "$(uncounted "${EVIDENCE_DIR}/source-counts.json")" "$(uncounted "${EVIDENCE_DIR}/restored-counts.json")" | tr ',' '\n' | sort -u | sed '/^$/d' | paste -sd, -)
    [ -n "$UNCOUNTED" ] && echo "   Tables that could not be counted: $UNCOUNTED"
    DRIFT=$(python3 - "$EVIDENCE_DIR" <<'PY'
import json, sys, os
d = sys.argv[1]
src = json.load(open(f"{d}/source-counts.json"))
res = json.load(open(f"{d}/restored-counts.json"))
out = {}
for k, v in src.items():
    try:
        sv = int(v); rv = int(res.get(k, -1))
        diff = abs(sv - rv)
        pct = (diff / sv * 100) if sv else 0
        out[k] = {"source": sv, "restored": rv, "drift_pct": round(pct, 4)}
    except Exception:
        out[k] = {"source": v, "restored": res.get(k), "drift_pct": None}
print(json.dumps(out))
PY
)

    END=$(date -u +%s)
    RTO_MIN=$(( (END - START) / 60 ))
    RESTORE_MIN=$(( (RESTORE_END - START) / 60 ))

    PASS=true
    [ "$RLS_OFF" -eq 0 ]        || PASS=false
    [ "$TOTAL_TABLES" -gt 0 ]   || PASS=false
    [ -z "$UNCOUNTED" ]         || PASS=false
    [ ${#MISSING_FNS[@]} -eq 0 ]|| PASS=false
    [ "$RESTORE_STATUS" -eq 0 ] || PASS=false
    [ -z "$LOST_TABLES" ]       || PASS=false
    [ "$LOSS_LINES" -eq 0 ]     || PASS=false
    echo "$DRIFT" | python3 -c "import json,sys; d=json.loads(sys.stdin.read()); sys.exit(0 if all((v['drift_pct'] or 0) <= 0.5 for v in d.values() if v['drift_pct'] is not None) else 1)" || PASS=false

    cat > "$REPORT" <<EOF
{
  "quarter": "${QUARTER}",
  "executed_at_utc": "$(date -u +%FT%TZ)",
  "backup_file": "$(basename "$BACKUP_FILE")",
  "restore_minutes": ${RESTORE_MIN},
  "total_minutes": ${RTO_MIN},
  "rls": {
    "tables_total": ${TOTAL_TABLES},
    "tables_without_rls": ${RLS_OFF},
    "tables_rls_on_no_policy": ${RLS_NO_POLICY},
    "failing_tables": "${RLS_FAIL_TABLES}",
    "deny_all_tables": "${RLS_DENY_ALL_TABLES}",
    "per_table_csv": "$(basename "$RLS_CSV")"
  },
  "missing_functions": $(printf '%s\n' "${MISSING_FNS[@]:-}" | python3 -c 'import sys,json;print(json.dumps([l for l in sys.stdin.read().split() if l]))'),
  "tables_not_counted": "${UNCOUNTED}",
  "restore_finished": $([ "$RESTORE_STATUS" -eq 0 ] && echo true || echo false),
  "tables_lost": "${LOST_TABLES}",
  "log_lines_of_lost_data": ${LOSS_LINES},
  "drift": ${DRIFT},
  "result": "$([ "$PASS" = true ] && echo PASS || echo FAIL)"
}
EOF

    # Fire email alert on any failure (RLS, missing functions, drift, restore log errors)
    if [ "$PASS" != true ]; then
      ALERT_URL="${ALERT_URL:-https://clvuioagsgfadynuvodj.supabase.co/functions/v1/security-alert-notify}"
      ALERT_TYPE='backup_restore_failure'
      [ "$RLS_OFF" -gt 0 ] && ALERT_TYPE='rls_failure'
      if [ -z "${ALERT_SERVICE_KEY:-}" ]; then
        echo "⚠ No email was sent: ALERT_SERVICE_KEY is not set. Tell the security lead yourself."
      else
      curl -fsS -X POST "$ALERT_URL" \
        -H "Content-Type: application/json" \
        -H @<(printf 'Authorization: Bearer %s' "$ALERT_SERVICE_KEY") \
        -d "$(python3 -c "
import json, sys
print(json.dumps({
  'alert_type': '$ALERT_TYPE',
  'subject':    '[MHC] Backup restore ${QUARTER}: FAIL',
  'job_name':   'backup-restore-test',
  'duration_ms': ${RTO_MIN}*60000,
  'error_message': 'RLS off: ${RLS_OFF}, missing fns: ${#MISSING_FNS[@]}, fail tables: ${RLS_FAIL_TABLES}, not counted: ${UNCOUNTED}, lost: ${LOST_TABLES}, restore status: ${RESTORE_STATUS}, lost data lines: ${LOSS_LINES}',
  'evidence_path': '${EVIDENCE_DIR}',
  'details': json.loads(open('${REPORT}').read()),
})) ")" > /dev/null || echo "⚠ The alert email was refused. Tell the security lead yourself."
      fi
    fi

    echo
    echo "════════════════════════════════════════"
    echo "  Restore test ${QUARTER}: $([ "$PASS" = true ] && echo ✅ PASS || echo ❌ FAIL)"
    echo "  Report:   ${REPORT}"
    echo "  Log:      ${LOG}"
    echo "  RTO:      ${RTO_MIN} min (target < 60)"
    echo "════════════════════════════════════════"
    [ "$PASS" = true ] || exit 2
    ;;

  *)
    sed -n '1,14p' "$0"
    ;;
esac
