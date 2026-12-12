#!/usr/bin/env bash
# Runs the Node tests of the store clients: appstore.mjs (App Store Connect), webstore.mjs (Chrome Web
# Store), ios-profile.mjs (provisioning profile check). The PR gate and `pr-gate.sh local` run every
# tests/*.test.sh, so this wrapper is how the *.test.mjs files run there. Each test fakes the store's
# API (fetch is injected): nothing calls Apple or Google.
# Run: bash .github/scripts/tests/store-scripts.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
command -v node >/dev/null || { echo "FAIL - node is not installed (Node 20 or newer runs these tests)"; exit 1; }
major=$(node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 20 ] || { echo "FAIL - Node $major is too old (20 or newer)"; exit 1; }
out=$(node --test --test-reporter=tap "$HERE"/appstore.test.mjs "$HERE"/webstore.test.mjs "$HERE"/ios-profile.test.mjs 2>&1); code=$?
grep -E '^(not ok|# (pass|fail))' <<<"$out" | sed 's/^# //'
[ "$code" = 0 ] || { echo "$out" | grep -vE '^\s*(ok|# Subtest)' | head -80; }
pass=$(sed -n 's/^# pass //p' <<<"$out"); fail=$(sed -n 's/^# fail //p' <<<"$out")
echo "${pass:-0} passed, ${fail:-?} failed"
exit "$code"
