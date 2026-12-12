#!/usr/bin/env bash
# Tests for .github/scripts/release-preflight.sh: a store area whose secrets are not set yet skips on a
# push (warning, ready=false, exit 0) and fails on a manual run. Run: bash .github/scripts/tests/release-preflight.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../release-preflight.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
PASS=0 FAILN=0
expect() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"; else FAILN=$((FAILN+1)); echo "FAIL - $1"; echo "       want: $2"; echo "       got:  $3"; [ -n "${OUT:-}" ] && echo "$OUT" | sed 's/^/       | /'; fi; }
# run VAR=VALUE... -- ARGS... (a clean environment plus the given variables)
run() {
  local vars=()
  while [ $# -gt 0 ] && [ "$1" != -- ]; do vars+=("$1"); shift; done; shift
  : > "$WORK/out"; : > "$WORK/summary"
  OUT=$(env -i PATH="$PATH" GITHUB_OUTPUT="$WORK/out" GITHUB_STEP_SUMMARY="$WORK/summary" ${vars[@]+"${vars[@]}"} bash "$SCRIPT" "$@" 2>&1); CODE=$?
}

run EVENT=push A_KEY=x B_ID=y -- iOS secret:A_KEY var:B_ID
expect "everything set → ready, exit 0" "0 ready=true" "$CODE $(cat "$WORK/out")"

run EVENT=push A_KEY=x -- iOS secret:A_KEY var:B_ID secret:C_P12
expect "push, something missing → ready=false, exit 0 (the Release run stays green)" "0 ready=false" "$CODE $(cat "$WORK/out")"
expect "  ...with one warning that names what is missing and the setup doc" "1" \
  "$(grep -c '^::warning title=iOS release skipped::Not set up yet: Variable B_ID, Secret C_P12\. Do the one-time setup in docs/engineering/STORE-RELEASE-SETUP.md' <<<"$OUT")"
expect "  ...and no error" "0" "$(grep -c '::error' <<<"$OUT")"
expect "  ...and the job summary lists each missing name" "2" "$(grep -c 'is not set$' "$WORK/summary")"

run EVENT=workflow_dispatch A_KEY=x -- Mac secret:A_KEY var:B_ID secret:C_P12
expect "manual run, something missing → exit 1" "1 ready=false" "$CODE $(cat "$WORK/out")"
expect "  ...with 'Secret X is not set' for each missing secret" "1" "$(grep -c '^::error::Secret C_P12 is not set' <<<"$OUT")"
expect "  ...and 'Variable X is not set' for each missing variable" "1" "$(grep -c '^::error::Variable B_ID is not set' <<<"$OUT")"

run EVENT=push A_KEY=supersecretvalue -- Extension secret:A_KEY secret:B_KEY
expect "a value that is set is never printed" "0" "$(grep -c supersecretvalue <<<"$OUT$(cat "$WORK/summary")")"

run EVENT=push -- iOS 'secret:A;rm -rf /'
expect "a malformed name is refused" "2" "$CODE"
run EVENT=push -- iOS other:A_KEY
expect "a name without secret: or var: is refused" "2" "$CODE"
run -- iOS secret:A_KEY
expect "no EVENT (a misconfigured call) fails loudly, like a manual run" "1" "$CODE"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
