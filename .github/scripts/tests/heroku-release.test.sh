#!/usr/bin/env bash
# Tests for `heroku.sh release`: when web already runs the image there is nothing to release, and
# that is detected from the release list ("Deployed web (<12 hex>)"), because Heroku's formation API
# returns its own UUID for docker_image, never the sha256 digest. Before this, an unchanged image
# (only tests changed) waited 3 minutes for a release Heroku never makes and failed the deploy
# (Deploy Backend 2026-12-06, commit 6499fb55, image 60a3f1aca0ea already live as v64).
# A fake `curl` replaces Heroku and a fake `sleep` returns at once, so nothing leaves the machine.
# Run: bash .github/scripts/tests/heroku-release.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../heroku.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
command -v jq >/dev/null || { echo "jq is required"; exit 2; }

mkdir -p "$WORK/bin"
# Fake curl. GET /releases serves $STATE/releases.json (newest first; a max=1 Range gets only the
# first). PATCH /formation is logged and, when $STATE/after-patch.json exists, the release list
# becomes that file. GET /formation/web answers like the real API: a UUID, not the digest.
cat > "$WORK/bin/curl" <<'CURL'
#!/usr/bin/env bash
args="$*"
case "$args" in
  *"-X PATCH"*/formation*)
    echo patch >> "$STATE/calls"
    [ -f "$STATE/after-patch.json" ] && mv "$STATE/after-patch.json" "$STATE/releases.json"
    echo '[]' ;;
  */formation/web*) echo '{"docker_image":{"id":"7e898215-dbc0-421b-845d-3f25f1af66f7","image_ref":null}}' ;;
  */releases*)
    if [[ $args == *"max=1;"* ]]; then jq '.[:1]' "$STATE/releases.json"; else cat "$STATE/releases.json"; fi ;;
  *) echo "fake curl: unexpected call: $args" >&2; exit 1 ;;
esac
CURL
printf '#!/usr/bin/env bash\nexit 0\n' > "$WORK/bin/sleep"
chmod +x "$WORK/bin/curl" "$WORK/bin/sleep"

PASS=0 FAILN=0
ok()  { PASS=$((PASS+1)); echo "ok   - $1"; }
bad() { FAILN=$((FAILN+1)); echo "FAIL - $1"; [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/       /'; return 0; }
check() { if eval "$2"; then ok "$1"; else bad "$1" "${3:-}"; fi; }

LIVE=sha256:60a3f1aca0ea56764c3903f4388df6e586e25d59185ba09f32940d26ade340ac
NEW=sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef

# run IMAGE_ID RELEASES_JSON [AFTER_PATCH_JSON] -> sets OUT, CODE, PATCHES
run() {
  STATE="$WORK/state-$RANDOM$RANDOM"; mkdir -p "$STATE"; : > "$STATE/calls"
  printf '%s' "$2" > "$STATE/releases.json"
  [ -n "${3:-}" ] && printf '%s' "$3" > "$STATE/after-patch.json"
  OUT=$(STATE="$STATE" PATH="$WORK/bin:$PATH" HEROKU_APP=app HEROKU_API_KEY=fake IMAGE_ID="$1" \
    HEROKU_API=https://heroku.invalid bash "$SCRIPT" release 2>&1)
  CODE=$?
  PATCHES=$(grep -c patch "$STATE/calls")
}

rel() { printf '{"version":%s,"status":"%s","description":"%s"}' "$1" "$2" "$3"; }

run "$LIVE" "[$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)'),$(rel 63 succeeded 'Deployed web (67ba361f0855)')]"
check "image already live: success" '[ "$CODE" = 0 ]' "$OUT"
check "image already live: no release is attempted" '[ "$PATCHES" = 0 ]' "$OUT"
check "image already live: says nothing to release" '[[ $OUT == *"nothing to release"* ]]' "$OUT"

run "$LIVE" "[$(rel 65 succeeded 'Set FOO config vars'),$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]"
check "config change after the deploy: still seen as live" '[ "$CODE" = 0 ] && [ "$PATCHES" = 0 ]' "$OUT"

run "$LIVE" "[$(rel 65 succeeded 'Rollback to v63'),$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]" \
  "[$(rel 66 succeeded 'Deployed web (60a3f1aca0ea)'),$(rel 65 succeeded 'Rollback to v63')]"
check "rollback since the deploy: the image is released again" '[ "$CODE" = 0 ] && [ "$PATCHES" = 1 ]' "$OUT"

run "$NEW" "[$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]" \
  "[$(rel 65 succeeded 'Deployed web (0123456789ab)'),$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]"
check "new image: released and confirmed" '[ "$CODE" = 0 ] && [ "$PATCHES" = 1 ] && [[ $OUT == *"v65 succeeded"* ]]' "$OUT"

run "$NEW" "[$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]" \
  "[$(rel 65 failed 'Deployed web (0123456789ab)'),$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]"
check "new image: a failed release fails the job" '[ "$CODE" != 0 ] && [[ $OUT == *"Release v65 failed"* ]]' "$OUT"

run "$NEW" "[$(rel 64 succeeded 'Deployed web (60a3f1aca0ea)')]"
check "new image but no release appears: fails" '[ "$CODE" != 0 ] && [[ $OUT == *"not confirmed"* ]]' "$OUT"

run "$NEW" "[]"
check "no releases at all: tries to release" '[ "$PATCHES" = 1 ]' "$OUT"

echo
echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
