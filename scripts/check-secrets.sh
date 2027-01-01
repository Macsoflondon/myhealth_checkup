#!/usr/bin/env bash
# Cyber Essentials: scan committed source for accidentally-leaked secrets.
# Exits non-zero on any hit so CI can fail the build.
#
# It reads dot files and dot folders too (.env files, .github, .lovable):
# those are where a key is most likely to land. It uses ripgrep when it is
# installed and plain grep when it is not, and says which. It never reports
# OK without having read the files.
#
# A hit is named by file and line, never printed: GitHub shows the log of a
# public repository to everyone, also after the line itself is taken out.
set -euo pipefail

ROOT="${1:-.}"
PATTERNS=(
  # Supabase / generic JWT (3 base64 segments, ≥80 chars total)
  'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'
  # Supabase secret keys (this project's service key format)
  'sb_secret_[A-Za-z0-9_-]{20,}'
  # AI service keys: Anthropic, OpenAI project keys, then any other sk- key
  'sk-ant-[A-Za-z0-9_-]{20,}'
  'sk-proj-[A-Za-z0-9_-]{20,}'
  'sk-[A-Za-z0-9]{32,}'
  # Stripe live keys
  'sk_live_[0-9a-zA-Z]{24,}'
  'rk_live_[0-9a-zA-Z]{24,}'
  # AWS access keys
  'AKIA[0-9A-Z]{16}'
  # Google API keys
  'AIza[0-9A-Za-z_-]{35}'
  # Slack tokens
  'xox[baprs]-[0-9A-Za-z-]{10,}'
  # Resend, Firecrawl and Apify keys
  '(^|[^A-Za-z0-9_])re_[A-Za-z0-9]{8}_[A-Za-z0-9]{20,}'
  '(^|[^A-Za-z0-9_-])fc-[a-f0-9]{32}'
  'apify_api_[A-Za-z0-9]{30,}'
  # GitHub tokens
  'gh[pousr]_[A-Za-z0-9]{36,}'
  'github_pat_[A-Za-z0-9_]{40,}'
  # A private key block (a Google service account key is one): the header
  # on a line of its own, or followed by key material on the same line.
  '-----BEGIN [A-Z ]*PRIVATE KEY-----[[:space:]]*$'
  '-----BEGIN [A-Z ]*PRIVATE KEY-----(\\n|[[:space:]])*[A-Za-z0-9+/]{40,}'
)

# Paths to skip: dependencies, build output, lock files, the generated
# supabase types file (it holds an example placeholder), and this script.
SKIP_DIRS=(node_modules dist .next .git .output .wrangler .tanstack)
SKIP_FILES=(
  bun.lockb
  bun.lock
  package-lock.json
  src/integrations/supabase/types.ts
  docs/CYBER_ESSENTIALS.md
  scripts/check-secrets.sh
)

# Known-safe publishable values to ignore (anon JWTs are PUBLIC by design).
# Read from .env so we don't hardcode the value here.
ANON_KEY=""
if [ -f "$ROOT/.env" ]; then
  ANON_KEY="$(grep -E '^VITE_SUPABASE_PUBLISHABLE_KEY=' "$ROOT/.env" | head -n1 | sed -E 's/^[^=]+=//; s/^"//; s/"$//' || true)"
fi
# A secret key under that name is no publishable key. The three strings are
# "service_role" in base64, at each of its three offsets in a legacy key.
case "$ANON_KEY" in
  sb_secret_* | *c2VydmljZV9yb2xl* | *NlcnZpY2Vfcm9sZ* | *zZXJ2aWNlX3JvbG*) ANON_KEY="" ;;
esac

# file:line of each match, without the matched text.
places() { printf '%s\n' "$1" | sed -E 's/^([^:]*:[0-9]+):.*$/\1/'; }

search() {
  # Prints every line of a file under ROOT that matches the pattern.
  # Exit status 1 means no match; anything above 1 is a real failure.
  if command -v rg >/dev/null 2>&1; then
    local args=(-n --no-heading --color=never --hidden)
    local d f
    for d in "${SKIP_DIRS[@]}"; do args+=("--glob=!$d"); done
    # "**/" so a skipped path matches whatever folder the scan starts in.
    for f in "${SKIP_FILES[@]}"; do args+=("--glob=!**/$f"); done
    rg "${args[@]}" -e "$1" "$ROOT"
  else
    local args=(-rnIE)
    local d f out status
    for d in "${SKIP_DIRS[@]}"; do args+=("--exclude-dir=$d"); done
    out="$(grep "${args[@]}" -e "$1" "$ROOT")" && status=0 || status=$?
    [ "$status" -gt 1 ] && return "$status"
    # Skipped files are dropped by their path, so another file of the same
    # name is still read.
    for f in "${SKIP_FILES[@]}"; do
      out="$(printf '%s\n' "$out" | grep -v -F -e "/$f:" || true)"
    done
    [ -n "$out" ] || return 1
    printf '%s\n' "$out"
  fi
}

if command -v rg >/dev/null 2>&1; then
  TOOL="ripgrep"
else
  TOOL="grep (ripgrep is not installed)"
fi

HITS=0
for p in "${PATTERNS[@]}"; do
  set +e
  MATCHES="$(search "$p" 2>&1)"
  STATUS=$?
  set -e
  if [ "$STATUS" -gt 1 ]; then
    places "$MATCHES"
    echo "FAIL: the scan could not run (pattern: $p). Nothing is known about this source."
    exit 2
  fi
  if [ -n "$ANON_KEY" ]; then
    # Only the key itself is taken out: the same line can hold another one.
    MATCHES="$(printf '%s\n' "${MATCHES//"$ANON_KEY"/}" | grep -E -e "$p" || true)"
  fi
  if [ -n "$MATCHES" ]; then
    places "$MATCHES"
    HITS=$((HITS + 1))
  fi
done

if [ "$HITS" -gt 0 ]; then
  echo "FAIL: $HITS secret pattern(s) matched in source. Rotate immediately and remove from git history."
  exit 1
fi
echo "OK: no secret patterns matched (${#PATTERNS[@]} patterns, dot files included, scanned with $TOOL)."
