#!/usr/bin/env bash
# Tests for `play.sh check-version` (security audit 2026-11-04, finding CI-6): the versionCode and
# versionName dispatch inputs reach Gradle only when they are plain version strings.
# Run: bash .github/scripts/tests/play-check-version.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../play.sh"

PASS=0 FAILN=0
# run EXPECT(ok|refused) CODE NAME DESCRIPTION [MAX]
run() {
  local expect=$1 code=$2 name=$3 desc=$4 max=${5:-} out got
  out=$(bash "$SCRIPT" check-version "$code" "$name" "$max" 2>&1) && got=ok || got=refused
  if [ "$got" != "$expect" ]; then
    FAILN=$((FAILN+1)); echo "FAIL - $desc (expected $expect, got $got)"; printf '%s\n' "$out" | sed 's/^/       /'
  elif grep -q '^::' <<<"$(grep -v '^::error::' <<<"$out")" ||grep -qE 'curl x|\$\(id\)|-Pfoo' <<<"$out"; then
    # A rejected value echoed into the log could smuggle in a workflow command (::...::).
    FAILN=$((FAILN+1)); echo "FAIL - $desc (the rejected value was echoed into the log)"
  else
    PASS=$((PASS+1)); echo "ok   - $desc"
  fi
}

run ok      31 ""                "a versionCode alone passes"
run ok      1234 "1.31"          "a two-part versionName passes"
run ok      1234 "1.31.2"        "a three-part versionName passes"
run ok      1234 "1.31.2-beta.1" "a pre-release suffix passes"
run refused 30 ""                "a versionCode at or below the hard-coded default is refused"
run refused 2100000000 ""        "a versionCode at Play's limit is refused"
run refused "12a" ""             "a non-numeric versionCode is refused"
run refused "31 -Pfoo=1" ""      "extra Gradle arguments in versionCode are refused"
run refused 1234 '1.31; curl x'  "a shell command in versionName is refused"
run refused 1234 '$(id)'         "command substitution in versionName is refused"
run refused 1234 '1.31 -Dorg.gradle.jvmargs=x' "extra Gradle arguments in versionName are refused"
run refused 1234 $'1.31\n::warning::x' "a newline (log command) in versionName is refused"
run refused 1234 "1.31.2.3.4"    "more than four numeric parts are refused"
run refused 1234 "1.31.2-$(printf 'a%.0s' {1..40})" "a versionName over 32 characters is refused"
run refused 1234 "v1.31"         "a leading letter is refused"

# A build's versionCode override may not run far ahead of Play (security review SEC-6, 2026-12-09).
run ok      161 ""               "a versionCode exactly 100 above Play's next code passes"  161
run refused 162 ""               "a versionCode more than 100 above Play's next code is refused" 161
run refused 2099999999 "1.31"    "an override that would use up the version numbers is refused" 161
run ok      0000000062 ""        "leading zeros are the same number (62 is within range)" 161
run refused 0000000300 ""        "leading zeros do not slip a large code past the limit" 161

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
