#!/usr/bin/env bash
# The checks GitHub runs, in one place. The workflows call this script, so what
# you run before a push is what GitHub runs after it.
#   npm run checks                    every check
#   npm run checks -- types unit      the ones you name
#   npm run checks -- --list          their names
# A check that cannot run here (no deno, no database server) counts as failed:
# nothing is known about what it guards.
#
# Left to GitHub: the browser tests (tests/e2e/README.md) and the two checks
# that need a secret (the live migrations and types, the security scan).
set -euo pipefail
cd "$(dirname "$0")/.."

need() { command -v "$1" >/dev/null 2>&1 || { echo "NOT RUN: $1 is not installed. $2"; exit 1; }; }

check_secrets() { bash scripts/check-secrets.sh; }
check_grants() { node scripts/check-rls-grants.mjs; }
check_migrations() { node scripts/check-migration-parity.mjs; }
check_types() { npx tsc --noEmit -p tsconfig.json; }

# Formatting is left out on purpose: Lovable commits straight to main without
# running Prettier, and layout is not a defect. Every other rule must pass.
# `npm run lint` still reports formatting.
check_lint() { npx eslint . --rule 'prettier/prettier:off' --quiet; }

# categoryMapping.test.ts reads the live catalogue: it is the check `categories`.
check_unit() { npx vitest run --exclude "src/components/admin/__tests__/categoryMapping.test.ts"; }

# `deno test` checks only what a test imports, so an entry point with no test
# could hold type errors for months: 42 were found on 30/12/2026. Left out: mcp.
# Lovable's plugin bundles it from src/lib/mcp with the types removed, and the
# check `types` reads that source. Its first line says AUTO-GENERATED.
check_functions-types() {
  need deno "See https://docs.deno.com/runtime/getting_started/installation/."
  cd supabase/functions
  local entry_points
  entry_points=$(grep -L '^// AUTO-GENERATED' */index.ts || true)
  test -n "${entry_points}"
  # shellcheck disable=SC2086
  deno check --no-lock --allow-import ${entry_points}
}
# Tests that call the deployed functions are ignored here: they run only with
# MHC_LIVE_FUNCTION_TESTS=1 (supabase/functions/_shared/testing/live-test.ts).
check_functions() {
  need deno "See https://docs.deno.com/runtime/getting_started/installation/."
  cd supabase/functions
  deno test --no-lock --allow-env --allow-net --allow-read --allow-sys --allow-import .
}

# Every suite in the folder, so a new one needs no line here. Each builds and
# drops its own throwaway database on the server that PGHOST, PGPORT and PGUSER
# name, so two runs at once need two servers. preview-replay starts a server of
# its own: it is the check `database`.
check_sql() {
  need psql "Install the PostgreSQL client."
  psql -d postgres -qAtXc "select 1" >/dev/null \
    || { echo "NOT RUN: no PostgreSQL server answers. Start a throwaway one and set PGHOST, PGPORT and PGUSER."; exit 1; }
  local script suite out failed="" ran=0 why
  out="$(mktemp)"
  for script in scripts/sql-tests/run-*.sh; do
    suite="$(basename "${script}" .sh)"
    suite="${suite#run-}"
    if [ "${suite}" = "preview-replay" ]; then continue; fi
    ran=$((ran + 1))
    why=""
    echo "::group::${suite}"
    # A suite must say that it reached its end, and nothing it prints may be a
    # failure: a test file that stops half way ends with 0 all the same.
    if ! bash "${script}" 2>&1 | tee "${out}"; then why="failed"
    elif grep -qE '(^|[^[:alnum:]_])(FAIL|ERROR|FATAL):' "${out}"; then why="printed a failure and ended with 0"
    elif ! tail -n 1 "${out}" | grep -qE 'ALL PASSED$'; then why="did not reach its end"
    fi
    echo "::endgroup::"
    if [ -n "${why}" ]; then
      echo "::error::The ${suite} suite ${why}."
      failed="${failed} ${suite}"
    fi
  done
  rm -f "${out}"
  if [ -n "${failed}" ]; then echo "Failed:${failed}"; exit 1; fi
  test "${ran}" -gt 0
  echo "${ran} suites passed."
}
check_database() { bash scripts/sql-tests/run-preview-replay.sh; }

# The pages come from the server, so there is no index.html to look for. A
# sitemap.xml among the static files would hide the live one. The build writes
# src/routeTree.gen.ts and the assistant tools bundle from their sources, and
# Supabase deploys the committed bundle: one the build changes is out of date.
check_build() {
  local before
  before="$(git diff | git hash-object --stdin)"
  npm run build
  test -f .output/server/index.mjs
  test -f .output/public/robots.txt
  test -n "$(ls .output/public/assets/*.js)"
  test ! -e .output/public/sitemap.xml
  if [ "$(git diff | git hash-object --stdin)" != "${before}" ]; then
    git diff --stat
    echo "FAIL: the build changed a committed file. Commit what it wrote."
    exit 1
  fi
}

check_packages() {
  need bun "See https://bun.sh."
  bun audit --audit-level=high
}

# The checks below read the live catalogue with the public key, which every
# page of the site carries and .env holds.
public_key() {
  local name value
  for name in VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY; do
    value="$(grep -E "^${name}=" .env | head -n1 | sed -E 's/^[^=]+=//; s/^"//; s/"$//' || true)"
    if [ -z "${value}" ]; then echo "::error::${name} is not in .env, so nothing can be checked."; exit 1; fi
    export "${name}=${value}"
  done
}
# The site builds /sitemap.xml from the live catalogue on request. This is the
# same list, read now.
check_sitemap() {
  public_key
  npx tsx scripts/generate-sitemap.ts
  node scripts/validate-sitemap.mjs
}
check_addresses() {
  check_sitemap
  node scripts/audit-nav-slugs.mjs
}
check_structured-data() { public_key; npx tsx scripts/validate-structured-data.mjs; }
check_taxonomy() {
  public_key
  SUPABASE_URL="${VITE_SUPABASE_URL}" SUPABASE_ANON_KEY="${VITE_SUPABASE_PUBLISHABLE_KEY}" \
    node scripts/audit-provider-taxonomy.mjs
}
check_categories() {
  public_key
  npx vitest run src/components/admin/__tests__/categoryMapping.test.ts --reporter=verbose
}

# The quick ones first.
ALL=(secrets grants migrations types lint unit functions-types functions sql database
  build packages sitemap addresses structured-data taxonomy categories)

if [ "${1:-}" = "--run" ]; then "check_$2"; exit 0; fi
if [ "${1:-}" = "--list" ]; then printf '%s\n' "${ALL[@]}"; exit 0; fi
NAMES=("$@")
if [ "$#" -eq 0 ]; then NAMES=("${ALL[@]}"); fi
for name in "${NAMES[@]}"; do
  if [[ " ${ALL[*]} " != *" ${name} "* ]]; then
    echo "There is no check \"${name}\". There are: ${ALL[*]}"
    exit 2
  fi
done
# Each runs in a shell of its own: bash forgets `set -e` inside an `if`.
failed=()
for name in "${NAMES[@]}"; do
  if [ "${#NAMES[@]}" -gt 1 ]; then echo "== ${name}"; fi
  bash scripts/checks.sh --run "${name}" || failed+=("${name}")
done
if [ "${#failed[@]}" -gt 0 ]; then
  echo "FAILED: ${failed[*]}"
  exit 1
fi
echo "PASSED: ${NAMES[*]}"
