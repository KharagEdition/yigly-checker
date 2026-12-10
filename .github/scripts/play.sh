#!/usr/bin/env bash
# Google Play helpers used by .github/workflows/_android.yml. Talks to the Play Developer API
# directly with a service-account key (no gcloud, no fastlane).
#
# Usage: bash .github/scripts/play.sh <command>
#   check-key          Print the upload keystore's certificate SHA-1; fail if EXPECTED_SHA1 is set and differs
#   next-version-code  Print the highest versionCode Play knows for PACKAGE_NAME, plus one
#   check-version CODE [NAME [MAX]]  Fail unless CODE is a valid versionCode (and at most MAX, if
#                      given) and NAME (if given) a plain version name such as 1.31 or 1.31.2-beta
#                      (no API calls, no env needed)
#   promote TRACK [CODE] [PERCENT]  Move a build that is already on Play to alpha, beta or production
#                      without rebuilding it: CODE empty = the newest build on the internal track;
#                      PERCENT (production only) below 100 is a staged rollout
#
# Env: check-key         ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, [EXPECTED_SHA1]
#      next-version-code PLAY_SA_JSON (path to the service-account key file), PACKAGE_NAME
#      promote           PLAY_SA_JSON, PACKAGE_NAME, [CHANGES_NOT_SENT_FOR_REVIEW=true]
# Secret values are never printed.

set -euo pipefail

API="https://androidpublisher.googleapis.com/androidpublisher/v3"
TOKEN=""

fail() { echo "::error::$*"; exit 1; }
b64url() { base64 -w0 | tr '+/' '-_' | tr -d '='; }

# Service-account JWT bearer flow → short-lived access token in $TOKEN.
get_token() {
  local now header claims unsigned sig response
  now=$(date +%s)
  header=$(printf '{"alg":"RS256","typ":"JWT"}' | b64url)
  claims=$(jq -nc --arg iss "$(jq -r .client_email "$PLAY_SA_JSON")" --argjson iat "$now" --argjson exp "$((now + 600))" \
    '{iss: $iss, scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token", iat: $iat, exp: $exp}' | b64url)
  unsigned="$header.$claims"
  sig=$(printf '%s' "$unsigned" | openssl dgst -sha256 -sign <(jq -r .private_key "$PLAY_SA_JSON") | b64url)
  response=$(curl -sS https://oauth2.googleapis.com/token \
    -d grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer -d "assertion=$unsigned.$sig")
  TOKEN=$(jq -r '.access_token // empty' <<<"$response")
  [ -n "$TOKEN" ] || fail "Could not get an access token for the Play service account: $(jq -r '.error_description // .error // "no response"' <<<"$response")"
}

# play_api METHOD PATH [JSON_BODY] — response body on stdout; on an HTTP error prints Play's message and returns 1.
play_api() {
  local method=$1 path=$2 body=${3:-} out code
  local args=(-sS -X "$method" "$API$path" -H "Authorization: Bearer $TOKEN")
  [ -n "$body" ] && args+=(-H "Content-Type: application/json" -d "$body")
  out=$(mktemp)
  code=$(curl "${args[@]}" -o "$out" -w '%{http_code}')
  if [ "$code" -ge 200 ] && [ "$code" -lt 300 ]; then
    cat "$out"; rm -f "$out"; return 0
  fi
  echo "::error::Play API $method $path → HTTP $code: $(jq -r '.error.message // .' "$out" 2>/dev/null | head -c 400)" >&2
  rm -f "$out"
  return 1
}

delete_edit() { play_api DELETE "/applications/$PACKAGE_NAME/edits/$1" > /dev/null 2>&1 || true; }

cmd_next_version_code() {
  : "${PLAY_SA_JSON:?PLAY_SA_JSON is required}"
  : "${PACKAGE_NAME:?PACKAGE_NAME is required}"
  [ -s "$PLAY_SA_JSON" ] || fail "Service-account key file not found: $PLAY_SA_JSON"
  get_token

  local edit_id bundles tracks max
  edit_id=$(play_api POST "/applications/$PACKAGE_NAME/edits" '{}' | jq -r '.id // empty') \
    || fail "Could not open a Play edit for $PACKAGE_NAME — is the service account invited to the app in Play Console (Users and permissions)?"
  [ -n "$edit_id" ] || fail "Play edit has no id"

  # Highest versionCode across every retained bundle and every track release. A new upload must beat it.
  bundles=$(play_api GET "/applications/$PACKAGE_NAME/edits/$edit_id/bundles") || { delete_edit "$edit_id"; fail "Could not list bundles"; }
  tracks=$(play_api GET "/applications/$PACKAGE_NAME/edits/$edit_id/tracks") || { delete_edit "$edit_id"; fail "Could not list tracks"; }
  delete_edit "$edit_id"

  max=$(jq -n --argjson b "$bundles" --argjson t "$tracks" \
    '[($b.bundles // [])[].versionCode, (($t.tracks // [])[].releases // [])[].versionCodes[]?] | map(tonumber) | max // 0')
  {
    echo "Play bundles: $(jq -c '[.bundles[]?.versionCode] | sort' <<<"$bundles")"
    echo "Play tracks:  $(jq -c '[.tracks[]? | {track, codes: [.releases[]?.versionCodes[]?]}]' <<<"$tracks")"
    echo "Highest versionCode on Play: $max"
  } >&2
  # Production is at 30; anything lower means the API answered for the wrong app or with no data.
  [ "$max" -ge 30 ] || fail "Play reports highest versionCode $max (expected >= 30) — wrong package or missing permissions?"
  echo $((max + 1))
}

cmd_check_key() {
  : "${ANDROID_KEYSTORE_PATH:?ANDROID_KEYSTORE_PATH is required}"
  : "${ANDROID_KEYSTORE_PASSWORD:?ANDROID_KEYSTORE_PASSWORD is required}"
  : "${ANDROID_KEY_ALIAS:?ANDROID_KEY_ALIAS is required}"
  local sha1
  # -storepass:env keeps the password off the command line.
  sha1=$(keytool -list -v -keystore "$ANDROID_KEYSTORE_PATH" -storepass:env ANDROID_KEYSTORE_PASSWORD \
    -alias "$ANDROID_KEY_ALIAS" 2>/dev/null | awk '/SHA1:/ {print $2; exit}') || true
  [ -n "$sha1" ] || fail "Could not read alias '$ANDROID_KEY_ALIAS' from the keystore (wrong store password or alias?)"
  echo "Upload key certificate SHA-1: $sha1"
  [ -n "${GITHUB_OUTPUT:-}" ] && echo "sha1=$sha1" >> "$GITHUB_OUTPUT"
  if [ -n "${EXPECTED_SHA1:-}" ]; then
    [ "${sha1^^}" = "${EXPECTED_SHA1^^}" ] \
      || fail "Keystore SHA-1 $sha1 does not match PLAY_UPLOAD_KEY_SHA1 ($EXPECTED_SHA1) — this is not the upload key registered with Play"
    echo "✅ Matches PLAY_UPLOAD_KEY_SHA1"
  else
    echo "::warning::Repository variable PLAY_UPLOAD_KEY_SHA1 is not set. Compare the SHA-1 above with Play Console → App integrity → Upload key certificate, then set the variable so this check can fail fast."
  fi
}

# versionName comes from a workflow_dispatch input, so it is untrusted text that ends up as a Gradle
# argument. Only plain version strings pass (security audit 2026-11-04, finding CI-6).
cmd_check_version() {
  local code=${1:-} name=${2:-} max=${3:-}
  # The rejected value is not echoed: it could carry workflow commands (::...::) into the log.
  [[ "$code" =~ ^[0-9]{1,10}$ ]] && [ "$((10#$code))" -gt 30 ] && [ "$((10#$code))" -lt 2100000000 ] \
    || fail "versionCode must be an integer between 31 and 2099999999"
  # MAX (optional): the highest code this run may use. A version code can never go down on Play, so a
  # typo such as 2099999999 would use up the app's version numbers for good.
  [ -z "$max" ] || [ "$((10#$code))" -le "$max" ] \
    || fail "versionCode is more than 100 above the next code on Play ($((max - 100))); a version code can never go down, so use $((max - 100)) or a little more"
  if [ -n "$name" ]; then
    [ "${#name}" -le 32 ] && [[ "$name" =~ ^[0-9]+(\.[0-9]+){1,3}(-[0-9A-Za-z]+(\.[0-9A-Za-z]+)*)?$ ]] \
      || fail "versionName must look like 1.31, 1.31.2 or 1.31.2-beta.1 (digits, dots and one -suffix; at most 32 characters)"
  fi
  return 0
}

# promote TRACK [CODE] [PERCENT] — the build production gets is the build the internal testers installed.
# Rebuilding for production (what a manual run used to do) gives a new versionCode that nobody tested.
cmd_promote() {
  local track=${1:-} code=${2:-} percent=${3:-100}
  case "$track" in alpha|beta|production) ;; *) fail "promote target must be alpha, beta or production" ;; esac
  [[ "$percent" =~ ^([1-9]|[1-9][0-9]|100)$ ]] || fail "rollout percent must be a whole number from 1 to 100"
  [ -z "$code" ] || [[ "$code" =~ ^[0-9]{1,10}$ ]] || fail "versionCode must be a whole number"
  [ -z "$code" ] || code=$((10#$code))   # 0000000061 is build 61, so every comparison below is numeric
  : "${PLAY_SA_JSON:?PLAY_SA_JSON is required}"
  : "${PACKAGE_NAME:?PACKAGE_NAME is required}"
  [ -s "$PLAY_SA_JSON" ] || fail "Service-account key file not found: $PLAY_SA_JSON"
  get_token

  local edit_id internal target notes status="completed" fraction="" body query=""
  edit_id=$(play_api POST "/applications/$PACKAGE_NAME/edits" '{}' | jq -r '.id // empty') \
    || fail "Could not open a Play edit for $PACKAGE_NAME — is the service account invited to the app in Play Console (Users and permissions)?"
  [ -n "$edit_id" ] || fail "Play edit has no id"
  local base="/applications/$PACKAGE_NAME/edits/$edit_id"

  internal=$(play_api GET "$base/tracks/internal") || { delete_edit "$edit_id"; fail "Could not read the internal track"; }
  if [ -z "$code" ]; then
    code=$(jq -r '[(.releases // [])[] | select(.status == "completed" or .status == "inProgress") | (.versionCodes // [])[] | tonumber] | max // empty' <<<"$internal")
    [ -n "$code" ] || { delete_edit "$edit_id"; fail "No build on the internal track to promote. Release Android first (Release → android, mode build)."; }
  fi
  echo "Promoting versionCode $code to $track"

  # Already fully live there: say so instead of re-publishing (a staged rollout may still be widened).
  target=$(play_api GET "$base/tracks/$track") || { delete_edit "$edit_id"; fail "Could not read the $track track"; }
  if jq -e --arg c "$code" '[(.releases // [])[] | select(.status == "completed" and any((.versionCodes // [])[]; . == $c))] | length > 0' <<<"$target" >/dev/null; then
    delete_edit "$edit_id"; fail "versionCode $code is already fully released on $track"
  fi

  # Keep the release notes the build was uploaded with.
  notes=$(jq -c --arg c "$code" '[(.releases // [])[] | select(any((.versionCodes // [])[]; . == $c))] | first | .releaseNotes // []' <<<"$internal")
  if [ "$track" = production ] && [ "$percent" != 100 ]; then
    status="inProgress"; fraction=$(awk -v p="$percent" 'BEGIN { printf "%g", p / 100 }')
  fi
  body=$(jq -nc --arg t "$track" --arg c "$code" --arg s "$status" --arg f "$fraction" --argjson n "$notes" \
    '{track: $t, releases: [ {status: $s, versionCodes: [$c]}
        + (if $f == "" then {} else {userFraction: ($f | tonumber)} end)
        + (if ($n | length) > 0 then {releaseNotes: $n} else {} end) ]}')
  play_api PUT "$base/tracks/$track" "$body" >/dev/null || { delete_edit "$edit_id"; fail "Could not set the $track release"; }

  [ "${CHANGES_NOT_SENT_FOR_REVIEW:-}" = true ] && query="?changesNotSentForReview=true"
  play_api POST "$base:commit$query" '{}' >/dev/null \
    || fail "Play refused the release (see the message above). If it asks for changesNotSentForReview, run again with that box ticked."

  echo "✅ versionCode $code is on $track (${status}${fraction:+, $percent% of users})"
  [ -n "${GITHUB_OUTPUT:-}" ] && echo "code=$code" >> "$GITHUB_OUTPUT"
  return 0
}

case "${1:-}" in
  promote)           cmd_promote "${2:-}" "${3:-}" "${4:-}" ;;
  check-version)     cmd_check_version "${2:-}" "${3:-}" "${4:-}" ;;
  check-key)         cmd_check_key ;;
  next-version-code) cmd_next_version_code ;;
  *) echo "Usage: $0 {check-key|next-version-code|check-version CODE [NAME [MAX]]|promote TRACK [CODE] [PERCENT]}" >&2; exit 2 ;;
esac
