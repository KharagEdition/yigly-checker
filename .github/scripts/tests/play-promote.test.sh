#!/usr/bin/env bash
# Tests for `play.sh promote`: moving a build that is already on Play to alpha, beta or production
# without rebuilding it. A fake `curl` serves canned Play API replies from a per-case directory and
# logs every request, so nothing talks to Google. Run: bash .github/scripts/tests/play-promote.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../play.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
command -v jq >/dev/null && command -v openssl >/dev/null || { echo "jq and openssl are required"; exit 2; }
REAL_BASE64=$(command -v base64)

mkdir -p "$WORK/bin"
# `base64 -w0` is GNU only (the Linux runner); macOS base64 never wraps and has no -w. The JWT bytes
# do not matter here because the fake curl accepts any assertion.
cat > "$WORK/bin/base64" <<SHIM
#!/usr/bin/env bash
args=(); for a in "\$@"; do [ "\$a" = "-w0" ] || args+=("\$a"); done
exec "$REAL_BASE64" "\${args[@]}" | tr -d '\n'
SHIM
cat > "$WORK/bin/curl" <<'CURL'
#!/usr/bin/env bash
method=GET url="" body="" out=""
while [ $# -gt 0 ]; do
  case "$1" in
    -X) method=$2; shift ;;
    -o) out=$2; shift ;;
    -w|-H) shift ;;
    -d) body=$2; shift ;;
    https://*) url=$1 ;;
  esac
  shift
done
if [ "$url" = https://oauth2.googleapis.com/token ]; then echo '{"access_token":"fake-token"}'; exit 0; fi
path=${url#https://androidpublisher.googleapis.com/androidpublisher/v3}
echo "$method $path $body" >> "$CASE_DIR/requests.log"
key=$(sed -E 's#^/applications/[^/]+/edits(/[^/:]+)?##' <<<"$path")   # "", /tracks/internal, :commit
name="$method${key//\//_}"
code=200; [ -f "$CASE_DIR/code-$name" ] && code=$(cat "$CASE_DIR/code-$name")
if [ -f "$CASE_DIR/$name.json" ]; then cp "$CASE_DIR/$name.json" "$out"; else echo '{}' > "$out"; fi
printf '%s' "$code"
CURL
chmod +x "$WORK/bin/curl" "$WORK/bin/base64"

# A service-account key file with a real RSA key (play.sh signs a JWT with it before calling curl).
openssl genrsa -out "$WORK/key.pem" 2048 2>/dev/null
jq -n --arg k "$(cat "$WORK/key.pem")" '{client_email: "ci@example.iam.gserviceaccount.com", private_key: $k}' > "$WORK/sa.json"

PASS=0 FAILN=0
ok()   { PASS=$((PASS+1)); echo "ok   - $1"; }
bad()  { FAILN=$((FAILN+1)); echo "FAIL - $1"; [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/       /'; }

new_case() { CASE_DIR="$WORK/$1"; mkdir -p "$CASE_DIR"; echo '{"id":"E1"}' > "$CASE_DIR/POST.json"; : > "$CASE_DIR/requests.log"; }
rel()  { printf '{"status":"%s","versionCodes":["%s"]%s}' "$1" "$2" "${3:+,\"releaseNotes\":$3}"; }
track() { printf '{"track":"x","releases":[%s]}' "$(IFS=,; echo "$*")"; }

# promote ARGS... → sets OUT and CODE
promote() {
  OUT=$(PATH="$WORK/bin:$PATH" CASE_DIR="$CASE_DIR" PLAY_SA_JSON="$WORK/sa.json" PACKAGE_NAME=com.example.app \
        GITHUB_OUTPUT='' bash "$SCRIPT" promote "$@" 2>&1); CODE=$?
}
put_body()   { grep -E '^PUT .*/tracks/' "$CASE_DIR/requests.log" | head -1 | cut -d' ' -f3-; }
requests()   { cut -d' ' -f1,2 "$CASE_DIR/requests.log" | sed -E 's#/applications/[^/]+/edits#/edits#; s#/edits/E1#/edits/E1#'; }
check() { # NAME CONDITION(true|false) [DETAIL]
  if [ "$2" = true ]; then ok "$1"; else bad "$1" "${3:-}"; fi
}

# ── happy paths ──
new_case latest
track "$(rel completed 60)" "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
echo '{"track":"production","releases":[]}' > "$CASE_DIR/GET_tracks_production.json"
promote production "" 100
check "production, newest internal build, everyone: exit 0" "$([ $CODE = 0 ] && echo true || echo false)" "$OUT"
check "  ...promotes versionCode 61, the newest" "$([ "$(put_body | jq -r '.releases[0].versionCodes[0]')" = 61 ] && echo true || echo false)" "$(put_body)"
check "  ...as a completed release on the production track" "$([ "$(put_body | jq -r '[.track, .releases[0].status] | join(" ")')" = "production completed" ] && echo true || echo false)" "$(put_body)"
check "  ...with no userFraction" "$([ "$(put_body | jq 'any(.releases[]; has("userFraction"))')" = false ] && echo true || echo false)" "$(put_body)"
check "  ...and commits the edit" "$(grep -q '^POST /edits/E1:commit$' <<<"$(requests)" && echo true || echo false)" "$(requests)"
check "  ...without changesNotSentForReview" "$(grep -q 'changesNotSentForReview' "$CASE_DIR/requests.log" && echo false || echo true)"

new_case staged
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
promote production 61 20
check "staged rollout: inProgress at 0.2" "$([ "$(put_body | jq -c '[.releases[0].status, .releases[0].userFraction]')" = '["inProgress",0.2]' ] && echo true || echo false)" "$(put_body)"
new_case staged5
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
promote production 61 5
# The old workflow built the fraction as "0.<percent>", which turned 5% into 50%.
check "5% is 0.05, not 0.5" "$([ "$(put_body | jq -r '.releases[0].userFraction')" = 0.05 ] && echo true || echo false)" "$(put_body)"

new_case leadingzero
track "$(rel completed 60)" "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
echo '{"track":"production","releases":[]}' > "$CASE_DIR/GET_tracks_production.json"
promote production 0000000061
check "leading zeros are the same build (0000000061 is 61)" "$([ "$(put_body | jq -r '.releases[0].versionCodes[0]')" = 61 ] && echo true || echo false)" "$(put_body)"
new_case leadingzero_live
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_production.json"
promote production 0000000061
check "  ...so a build already live is still caught" "$([ $CODE != 0 ] && grep -q 'already fully released' <<<"$OUT" && echo true || echo false)" "$OUT"

new_case explicit
track "$(rel completed 60)" "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
promote beta 60
check "an explicit versionCode wins over the newest" "$([ "$(put_body | jq -r '.releases[0].versionCodes[0]')" = 60 ] && echo true || echo false)" "$(put_body)"
check "  ...onto the beta track" "$([ "$(put_body | jq -r .track)" = beta ] && echo true || echo false)" "$(put_body)"

new_case alpha
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
promote alpha 61 40
check "a percent below 100 is ignored outside production (completed, no fraction)" "$([ "$(put_body | jq -c '[.releases[0].status, (.releases[0] | has("userFraction"))]')" = '["completed",false]' ] && echo true || echo false)" "$(put_body)"

new_case notes
track "$(rel completed 61 '[{"language":"en-US","text":"Fixes"}]')" > "$CASE_DIR/GET_tracks_internal.json"
promote production 61
check "release notes of the build are kept" "$([ "$(put_body | jq -r '.releases[0].releaseNotes[0].text')" = Fixes ] && echo true || echo false)" "$(put_body)"

new_case widen
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
track "$(rel inProgress 61)" > "$CASE_DIR/GET_tracks_production.json"
promote production 61 50
check "a staged rollout can be widened (same build, higher percent)" "$([ $CODE = 0 ] && echo true || echo false)" "$OUT"

new_case notes_flag
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
CHANGES_NOT_SENT_FOR_REVIEW=true promote production 61
check "changesNotSentForReview=true reaches the commit" "$(grep -q 'POST .*:commit?changesNotSentForReview=true' "$CASE_DIR/requests.log" && echo true || echo false)" "$(requests)"

# ── refusals ──
new_case already
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_production.json"
promote production 61
check "a build already fully on the target is refused" "$([ $CODE != 0 ] && grep -q 'already fully released' <<<"$OUT" && echo true || echo false)" "$OUT"
check "  ...without publishing anything" "$(grep -qE '^(PUT|POST) .*(tracks|:commit)' "$CASE_DIR/requests.log" && echo false || echo true)" "$(requests)"
check "  ...and the edit is deleted" "$(grep -q '^DELETE ' "$CASE_DIR/requests.log" && echo true || echo false)" "$(requests)"

new_case empty
echo '{"track":"internal","releases":[]}' > "$CASE_DIR/GET_tracks_internal.json"
promote production
check "no build on the internal track is refused" "$([ $CODE != 0 ] && grep -q 'No build on the internal track' <<<"$OUT" && echo true || echo false)" "$OUT"

new_case putfails
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
echo '{"error":{"message":"Version code 61 is not valid"}}' > "$CASE_DIR/PUT_tracks_production.json"; echo 400 > "$CASE_DIR/code-PUT_tracks_production"
promote production 61
check "Play rejecting the release fails the run" "$([ $CODE != 0 ] && echo true || echo false)" "$OUT"
check "  ...shows Play's message" "$(grep -q 'Version code 61 is not valid' <<<"$OUT" && echo true || echo false)" "$OUT"
check "  ...and never commits" "$(grep -q ':commit' "$CASE_DIR/requests.log" && echo false || echo true)"

new_case commitfails
track "$(rel completed 61)" > "$CASE_DIR/GET_tracks_internal.json"
echo '{"error":{"message":"Changes cannot be sent for review"}}' > "$CASE_DIR/POST:commit.json"; echo 400 > "$CASE_DIR/code-POST:commit"
promote production 61
check "a refused commit fails the run and points at changesNotSentForReview" "$([ $CODE != 0 ] && grep -q 'changesNotSentForReview' <<<"$OUT" && echo true || echo false)" "$OUT"

for bad_args in "internal" "gamma" "" "production 61 0" "production 61 101" "production 61 abc" "production 12a"; do
  new_case "badargs"; rm -f "$CASE_DIR/requests.log"; : > "$CASE_DIR/requests.log"
  # shellcheck disable=SC2086
  promote $bad_args
  check "refused before calling Play: promote ${bad_args:-<nothing>}" "$([ $CODE != 0 ] && [ ! -s "$CASE_DIR/requests.log" ] && echo true || echo false)" "$OUT"
done

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
