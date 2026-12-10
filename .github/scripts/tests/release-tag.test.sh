#!/usr/bin/env bash
# Tests for .github/scripts/release-tag.sh. A fake `gh` records the tag requests; nothing talks to GitHub.
# Run: bash .github/scripts/tests/release-tag.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../release-tag.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
SHA=1234567890abcdef1234567890abcdef12345678
OTHER=ffffffffffffffffffffffffffffffffffffffff

mkdir -p "$WORK/bin"
# gh api -X POST repos/o/r/git/refs -f ref=refs/tags/NAME -f sha=SHA   → logs NAME; 422 when exists-<NAME> is set
# gh api repos/o/r/git/ref/tags/NAME --jq .object.sha                   → prints the sha in exists-<NAME>
cat > "$WORK/bin/gh" <<'GH'
#!/usr/bin/env bash
shift; method=GET ref="" endpoint=""
while [ $# -gt 0 ]; do
  case "$1" in -X) method=$2; shift ;; -f) shift; case "$1" in ref=refs/tags/*) ref=${1#ref=refs/tags/} ;; esac ;; --jq) shift ;; *) [ -z "$endpoint" ] && endpoint=$1 ;; esac
  shift
done
if [ "$method" = POST ]; then
  echo "POST $ref" >> "$CASE_DIR/requests.log"
  [ -f "$CASE_DIR/exists-${ref//\//_}" ] && { echo '{"message":"Reference already exists"}' >&2; exit 1; }
  [ -f "$CASE_DIR/broken" ] && { echo 'HTTP 502' >&2; exit 1; }
  exit 0
fi
name=${endpoint#*/git/ref/tags/}
[ -f "$CASE_DIR/exists-${name//\//_}" ] && { cat "$CASE_DIR/exists-${name//\//_}"; exit 0; }
exit 1
GH
chmod +x "$WORK/bin/gh"

PASS=0 FAILN=0
case_dir() { CASE_DIR="$WORK/$1"; mkdir -p "$CASE_DIR"; : > "$CASE_DIR/requests.log"; }
tags() { sed 's/^POST //' "$CASE_DIR/requests.log" | sort | tr '\n' ' ' | sed 's/ $//'; }
# run VAR=VALUE... → sets CODE and OUT
run() { OUT=$(env PATH="$WORK/bin:$PATH" CASE_DIR="$CASE_DIR" GH_TOKEN=x REPO=o/r SHA=$SHA TAG_RETRY_DELAY=0 "$@" bash "$SCRIPT" 2>&1); CODE=$?; }
expect() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"; else FAILN=$((FAILN+1)); echo "FAIL - $1"; echo "       want: $2"; echo "       got:  $3"; [ -n "${OUT:-}" ] && echo "$OUT" | sed 's/^/       | /'; fi; }
today=$(date -u +%Y-%m-%d)

case_dir all;      run BACKEND=success WEB=success WEB_PROD=true ANDROID=success ANDROID_NAME=1.61
expect "three successful releases are tagged" "android/v1.61 backend/1234567 web/$today-1234567" "$(tags)"
case_dir preview;  run WEB=success WEB_PROD=false
expect "a website preview is never tagged" "" "$(tags)"
case_dir failed;   run BACKEND=failure WEB=cancelled ANDROID=skipped ANDROID_NAME=1.61 WEB_PROD=true
expect "failed, cancelled and skipped releases are not tagged (so the next push retries them)" "" "$(tags)"
case_dir promote;  run ANDROID=success ANDROID_NAME=
expect "an Android promote tags nothing" "" "$(tags)"
case_dir only;     run BACKEND=success WEB=skipped ANDROID=skipped
expect "only the area that released is tagged" "backend/1234567" "$(tags)"
case_dir same;     echo "$SHA" > "$CASE_DIR/exists-backend_1234567"; run BACKEND=success
expect "a tag already on this commit is fine" "0" "$CODE"
case_dir other;    echo "$OTHER" > "$CASE_DIR/exists-android_v1.61"; run ANDROID=success ANDROID_NAME=1.61
expect "a tag name already used for another commit warns and does not fail the release" "0 true" "$CODE $(grep -q 'already exists at fffffff' <<<"$OUT" && echo true || echo false)"
case_dir broken;   : > "$CASE_DIR/broken"; run BACKEND=success
expect "an API failure after two tries is a warning, not a failed release" "0 true" "$CODE $(grep -q '::warning title=Release tag::could not create tag backend/1234567' <<<"$OUT" && echo true || echo false)"
expect "  ...and was tried twice" "2" "$(wc -l < "$CASE_DIR/requests.log" | tr -d ' ')"
case_dir stores;   run IOS=success IOS_NAME=1.42 EXTENSION=success EXTENSION_NAME=1.5.0 MAC=success MAC_NAME=1.3.0
expect "iOS, extension and Mac releases are tagged with their versions" "extension/v1.5.0 ios/v1.42 mac/v1.3.0" "$(tags)"
case_dir skipped;  run IOS=success IOS_NAME= EXTENSION=success EXTENSION_NAME= MAC=success MAC_NAME=
expect "a store area that skipped itself (success, but no version) tags nothing, so the next push retries it" "" "$(tags)"
case_dir submit;   run IOS=success IOS_NAME=
expect "an iOS submit (no rebuild) tags nothing" "" "$(tags)"
case_dir storefail; run IOS=failure IOS_NAME=1.42 EXTENSION=cancelled EXTENSION_NAME=1.5.0 MAC=skipped MAC_NAME=1.3.0
expect "failed, cancelled and skipped store areas are not tagged" "" "$(tags)"
case_dir evil3;    run MAC=success 'MAC_NAME=1.3.0/../../heads/main'
expect "a version that would leave the tag namespace is refused" "" "$(tags)"
case_dir evil;     run ANDROID=success 'ANDROID_NAME=1.0; curl evil'
expect "a version name with shell characters is refused" "" "$(tags)"
case_dir evil2;    run ANDROID=success 'ANDROID_NAME=1.0
::set-output name=x::y'
expect "a version name with a newline (log command) is refused" "" "$(tags)"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
