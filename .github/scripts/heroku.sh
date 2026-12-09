#!/usr/bin/env bash
# Heroku deploy steps used by .github/workflows/deploy-backend.yml and
# sync-heroku-config.yml. Talks to the Heroku Platform API directly (no CLI).
#
# Usage: bash .github/scripts/heroku.sh <command>
#   check-config FILE  Validate a config JSON object (no API calls)
#   preflight   Check API key, app, stack and required config vars (read-only)
#   image-id    Print the config digest of IMAGE_REF (must be a Docker v2 manifest)
#   boot-test   Run IMAGE_REF locally with an allow-listed part of the app's Heroku config (masked,
#               never on a command line); fail if it doesn't boot cleanly
#   release     Release IMAGE_ID to the web process and wait for the release to succeed
#               (no-op when web already runs that image, e.g. a commit that only touched tests or docs)
#   ensure-eco  Make sure web runs exactly 1 Eco dyno (scales to 0 if Eco isn't available)
#   smoke-test  Wait for <web_url>/health to return 200 and the web dyno to stay up
#
# Env: HEROKU_APP, HEROKU_API_KEY (all commands); IMAGE_REF (image-id, boot-test); IMAGE_ID (release)
# Secret values are never printed: only config var names and pass/fail results.

set -euo pipefail

API="${HEROKU_API:-https://api.heroku.com}"
BOOT_PORT="${BOOT_PORT:-5000}"
BOOT_HOST="${BOOT_HOST:-localhost}"
BOOT_CONTAINER="heroku-boot-test"

fail() { echo "::error::$*"; exit 1; }
warn() { echo "::warning::$*"; }

# api METHOD PATH [JSON_BODY] [ACCEPT_VARIANT]
api() {
  local method=$1 path=$2 body=${3:-} variant=${4:-}
  local args=(-sS --fail-with-body -X "$method" "$API$path"
    -H "Authorization: Bearer $HEROKU_API_KEY"
    -H "Accept: application/vnd.heroku+json; version=3${variant:+.$variant}")
  if [ -n "$body" ]; then
    args+=(-H "Content-Type: application/json" -d "$body")
  fi
  curl "${args[@]}"
}

latest_release() {
  curl -sS --fail-with-body "$API/apps/$HEROKU_APP/releases" \
    -H "Authorization: Bearer $HEROKU_API_KEY" \
    -H "Accept: application/vnd.heroku+json; version=3" \
    -H "Range: version ..; order=desc, max=1;"
}

# Problems that would make the app exit or crash at startup (mirrors backend/src/config/env.ts
# and backend/src/config/firebase.ts). Reads the config-vars JSON object on stdin.
# shellcheck disable=SC2016  # jq program, not shell expansion
CONFIG_CHECKS='
def need($k): if (.[$k] // "") == "" then "\($k) is not set" else empty end;
(.AI_PROVIDER // "gemini") as $provider
| [
    (if (.JWT_SECRET // "" | length) < 32 then "JWT_SECRET is missing or shorter than 32 characters" else empty end),
    (if (.NODE_ENV // "production") == "production" then empty else "NODE_ENV must be production" end),
    (if ($provider | IN("gemini", "openai", "anthropic")) then empty else "AI_PROVIDER must be gemini, openai or anthropic" end),
    (({gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY"}[$provider] // null) as $key
      | if $key then need($key) else empty end),
    need("FIREBASE_PROJECT_ID"),
    need("FIREBASE_CLIENT_EMAIL"),
    (if (.FIREBASE_PRIVATE_KEY // "" | contains("PRIVATE KEY")) then empty else "FIREBASE_PRIVATE_KEY is missing or not a PEM private key" end),
    (["RATE_LIMIT_WINDOW_MS", "RATE_LIMIT_MAX_REQUESTS"][] as $k
      | select(has($k)) | select((.[$k] | tonumber? // 0) <= 0) | "\($k) must be a positive number"),
    (if has("PORT") then "PORT must not be set (Heroku assigns it)" else empty end)
  ]
| .[]'

cmd_preflight() {
  api GET /account > /dev/null || fail "HEROKU_API_KEY is invalid or expired"

  local app stack
  app=$(api GET "/apps/$HEROKU_APP") || fail "Heroku app '$HEROKU_APP' not found"
  stack=$(jq -r .build_stack.name <<<"$app")
  [ "$stack" = "container" ] || fail "App stack is '$stack', expected 'container'"
  echo "App: $HEROKU_APP (region $(jq -r .region.name <<<"$app"), stack $stack)"

  local config
  config=$(api GET "/apps/$HEROKU_APP/config-vars")
  echo "Config vars: $(jq -c keys <<<"$config")"
  report_config_problems <<<"$config" \
    || fail "Heroku config is incomplete — run the 'Sync Heroku Config' workflow (or fix the GitHub secrets) first"
  echo "✅ Preflight passed"
}

# Reads a config JSON object on stdin; prints each problem and returns 1 if any.
report_config_problems() {
  local problems
  problems=$(jq -r "$CONFIG_CHECKS") || { echo "::error::Config is not a valid JSON object"; return 1; }
  [ -z "$problems" ] && return 0
  while IFS= read -r p; do echo "::error::$p"; done <<<"$problems"
  return 1
}

cmd_check_config() {
  local file=${1:?Usage: heroku.sh check-config <config.json>}
  report_config_problems < "$file" || fail "Config is invalid — fix the GitHub secrets listed above"
  echo "✅ Config is valid"
}

cmd_image_id() {
  : "${IMAGE_REF:?IMAGE_REF (image@digest) is required}"
  local raw media_type
  raw=$(docker buildx imagetools inspect "$IMAGE_REF" --raw)
  media_type=$(jq -r .mediaType <<<"$raw")
  [ "$media_type" = "application/vnd.docker.distribution.manifest.v2+json" ] \
    || fail "Unsupported manifest type for Heroku: $media_type"
  jq -r .config.digest <<<"$raw"
}

boot_logs() { docker logs "$BOOT_CONTAINER" 2>&1 || true; }
boot_logs_tail() { boot_logs | grep -v '"name":"newrelic"' | tail -n 40; }
boot_cleanup() { docker rm -f "$BOOT_CONTAINER" > /dev/null 2>&1 || true; }

# The boot test gets only the config vars it needs to prove the release can start: the Firestore
# service account and the active AI provider's key, plus plain settings that change how startup
# runs. Everything else (JWT_SECRET, ADMIN_SECRET, REDIS_URL, New Relic, the other AI keys) stays on
# Heroku; JWT_SECRET is replaced by a throwaway value so env validation passes.
# Security audit 2026-11-04, finding CI-4.
BOOT_PLAIN_VARS="NODE_ENV AI_PROVIDER GEMINI_MODEL OPENAI_MODEL ANTHROPIC_MODEL AI_FALLBACK_ENABLED"
BOOT_SECRET_VARS="FIREBASE_PROJECT_ID FIREBASE_CLIENT_EMAIL FIREBASE_PRIVATE_KEY"

# mask VALUE — hide VALUE in the GitHub Actions log. Values fetched from an API are not masked
# automatically. Multi-line values (PEM keys, with real or escaped newlines) are masked line by line.
mask() {
  [ "${GITHUB_ACTIONS:-}" = true ] || return 0
  local line
  [[ "$1" == *$'\n'* ]] || echo "::add-mask::$1"
  while IFS= read -r line; do
    [ -n "$line" ] && echo "::add-mask::$line"
  done < <(printf '%s\n' "$1" | sed 's/\\n/\n/g')
  return 0
}

cmd_boot_test() {
  : "${IMAGE_REF:?IMAGE_REF is required}"
  local config provider key
  config=$(api GET "/apps/$HEROKU_APP/config-vars")
  provider=$(jq -r '.AI_PROVIDER // "gemini"' <<<"$config")
  case "$provider" in
    gemini) key=GEMINI_API_KEY ;;
    openai) key=OPENAI_API_KEY ;;
    anthropic) key=ANTHROPIC_API_KEY ;;
    *) fail "AI_PROVIDER must be gemini, openai or anthropic" ;;
  esac

  boot_cleanup
  echo "Booting $IMAGE_REF with the allow-listed Heroku config (PORT=$BOOT_PORT)..."
  # Values are exported only inside this subshell and handed to docker as bare names (-e NAME), so
  # they never appear on a command line (visible to every process) or in a file on the runner.
  (
    local names=() name value
    for name in $BOOT_PLAIN_VARS $BOOT_SECRET_VARS $key; do
      value=$(jq -r --arg k "$name" '.[$k] // empty' <<<"$config")
      [ -n "$value" ] || continue
      case " $BOOT_PLAIN_VARS " in *" $name "*) ;; *) mask "$value" ;; esac
      export "$name=$value"
      names+=(-e "$name")
    done
    JWT_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '\n')
    mask "$JWT_SECRET"
    export JWT_SECRET
    names+=(-e JWT_SECRET)
    # New Relic is off so the test run doesn't report to the production APM app.
    docker run -d --name "$BOOT_CONTAINER" "${names[@]}" -e "PORT=$BOOT_PORT" -e NEW_RELIC_ENABLED=false \
      -p "$BOOT_PORT:$BOOT_PORT" "$IMAGE_REF" > /dev/null
  )

  local code="000" i
  for i in $(seq 1 30); do
    if [ "$(docker inspect -f '{{.State.Running}}' "$BOOT_CONTAINER")" != "true" ]; then
      boot_logs_tail
      boot_cleanup
      fail "Container exited during startup (see log above)"
    fi
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://$BOOT_HOST:$BOOT_PORT/health" || true)
    [ "$code" = "200" ] && break
    sleep 2
  done
  if [ "$code" != "200" ]; then
    boot_logs_tail
    boot_cleanup
    fail "/health did not return 200 within 60 s"
  fi
  echo "  /health → 200"

  # Service init runs in order after listen(): Configuration (Firestore), AI Provider, Cache.
  local cache_done=false
  for i in $(seq 1 30); do
    if grep -qE 'Cache (ready|initialization failed)' <<<"$(boot_logs)"; then
      cache_done=true
      break
    fi
    sleep 1
  done

  local logs failed
  logs=$(boot_logs)
  failed=$(grep -E 'initialization failed' <<<"$logs" || true)
  if grep -qE '(Configuration|AI Provider) initialization failed' <<<"$failed"; then
    echo "$failed"
    boot_cleanup
    fail "Startup check failed: Firestore or AI provider could not initialize with the Heroku config"
  fi
  if [ -n "$failed" ]; then
    warn "Non-critical init warning: $failed"
  fi
  grep -q 'Configuration ready' <<<"$logs" || { boot_logs_tail; boot_cleanup; fail "App never reported 'Configuration ready'"; }
  if [ "$cache_done" = true ]; then
    echo "  Firestore config, AI provider and cache initialized"
  else
    echo "  Firestore config and AI provider initialized"
    warn "Cache still initializing after 30 s (is REDIS_URL reachable?) — the app runs without cache until it connects"
  fi

  docker stop -t 15 "$BOOT_CONTAINER" > /dev/null
  [ "$(docker inspect -f '{{.State.ExitCode}}' "$BOOT_CONTAINER")" = "0" ] \
    || warn "Container did not shut down cleanly on SIGTERM"
  boot_cleanup
  echo "✅ Boot test passed"
}

# Short image ID (first 12 hex digits, no "sha256:") the web process currently runs, or empty if
# unknown. Heroku's formation API does not return the image digest: its docker_image field is an
# object holding Heroku's own UUID ({"id": "<uuid>", "image_ref": null}), so it can never equal
# IMAGE_ID. The release list does carry the digest, in descriptions like "Deployed web (60a3f1aca0ea)".
# The newest release that changed the image decides; a rollback since then makes it unknown.
# Config-var and add-on releases do not change the image and are skipped.
current_web_image() {
  curl -sS --fail-with-body "$API/apps/$HEROKU_APP/releases" \
    -H "Authorization: Bearer $HEROKU_API_KEY" \
    -H "Accept: application/vnd.heroku+json; version=3" \
    -H "Range: version ..; order=desc, max=50;" |
    jq -r 'first(.[] | (.description // "") | select(test("^(Deployed web |Rollback )")))
      | capture("^Deployed web [(](?<id>[0-9a-f]{12})[)]$").id // empty'
}

# True when the web process already runs IMAGE_ID.
web_runs_image() {
  local current
  current=$(current_web_image || true)
  [ -n "$current" ] && [ "$current" = "$(short_image_id "$IMAGE_ID")" ]
}

short_image_id() { local id=${1#sha256:}; printf '%s' "${id:0:12}"; }

cmd_release() {
  : "${IMAGE_ID:?IMAGE_ID (sha256:...) is required}"
  local prev version status release
  prev=$(latest_release | jq -r '.[0].version // 0')

  # Heroku only creates a release when the image changes. If web already runs this exact image
  # (the commit touched nothing inside the Docker build context), there is nothing to release.
  if web_runs_image; then
    echo "::notice::web already runs $IMAGE_ID (release v$prev) — nothing to release"
    return 0
  fi

  echo "Releasing $IMAGE_ID (current release v$prev)..."

  api PATCH "/apps/$HEROKU_APP/formation" \
    "$(jq -nc --arg id "$IMAGE_ID" '{updates: [{type: "web", docker_image: $id}]}')" \
    docker-releases > /dev/null

  version=$prev
  status=none
  for _ in $(seq 1 36); do
    release=$(latest_release)
    version=$(jq -r '.[0].version' <<<"$release")
    status=$(jq -r '.[0].status' <<<"$release")
    if [ "$version" -gt "$prev" ]; then
      echo "  v$version: $status"
      [ "$status" = "succeeded" ] && break
      [ "$status" = "pending" ] || fail "Release v$version $status"
    fi
    sleep 5
  done
  if [ "$version" -le "$prev" ] || [ "$status" != "succeeded" ]; then
    # Safety net: a 2xx PATCH that produced no new release can only mean the image was already live.
    if [ "$version" -le "$prev" ] && web_runs_image; then
      warn "Heroku created no new release: web already runs $IMAGE_ID"
      return 0
    fi
    fail "Release not confirmed within 3 minutes"
  fi
  echo "✅ Release v$version succeeded"
}

cmd_ensure_eco() {
  local formation quantity size
  formation=$(api GET "/apps/$HEROKU_APP/formation/web")
  quantity=$(jq -r .quantity <<<"$formation")
  size=$(jq -r '(.dyno_size.name // .size) | ascii_downcase' <<<"$formation")
  echo "web: quantity=$quantity size=$size"
  if [ "$quantity" = "1" ] && [ "$size" = "eco" ]; then
    return 0
  fi
  echo "Scaling web to 1 × Eco..."
  if ! api PATCH "/apps/$HEROKU_APP/formation/web" '{"quantity": 1, "dyno_size": {"name": "Eco"}}' > /dev/null; then
    api PATCH "/apps/$HEROKU_APP/formation/web" '{"quantity": 0}' > /dev/null || true
    fail "Could not switch web to Eco (is the Eco plan subscribed under Billing?). Scaled web to 0 to avoid Basic dyno charges."
  fi
  echo "✅ web = 1 × Eco"
}

cmd_smoke_test() {
  local web_url url code i states
  web_url=$(api GET "/apps/$HEROKU_APP" | jq -r .web_url)
  web_url="${web_url%/}"
  url="$web_url/health"

  # Eco has no preboot: give the old dyno time to stop and the new one to boot.
  sleep 15
  code="000"
  for i in $(seq 1 18); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 "$url" || true)
    echo "  [$i] $url → $code"
    [ "$code" = "200" ] && break
    sleep 10
  done
  [ "$code" = "200" ] || fail "Health check failed — check the app logs in the Heroku dashboard"

  # Make sure the dyno stays up after the first successful request (no crash loop).
  sleep 20
  states=$(api GET "/apps/$HEROKU_APP/dynos" | jq -r '[.[] | select(.type == "web") | .state] | join(",")')
  echo "  web dyno state: ${states:-none}"
  case ",$states," in
    *,crashed,*|*,down,*|,,) fail "Web dyno is not running (state: ${states:-none})" ;;
  esac
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 25 "$url" || true)
  [ "$code" = "200" ] || fail "Health check failed after 20 s (HTTP $code)"

  echo "✅ Live: $web_url"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    {
      echo "### ✅ Backend deployed to Heroku"
      echo "- App: \`$HEROKU_APP\`"
      echo "- URL: $web_url"
      echo "- Commit: \`${GITHUB_SHA:-unknown}\`"
    } >> "$GITHUB_STEP_SUMMARY"
  fi
}

if [ "${1:-}" = "check-config" ]; then
  cmd_check_config "${2:-}"
  exit 0
fi

: "${HEROKU_APP:?HEROKU_APP is required}"
: "${HEROKU_API_KEY:?HEROKU_API_KEY is required}"

case "${1:-}" in
  preflight)  cmd_preflight ;;
  image-id)   cmd_image_id ;;
  boot-test)  cmd_boot_test ;;
  release)    cmd_release ;;
  ensure-eco) cmd_ensure_eco ;;
  smoke-test) cmd_smoke_test ;;
  *) echo "Usage: $0 {check-config FILE|preflight|image-id|boot-test|release|ensure-eco|smoke-test}" >&2; exit 2 ;;
esac
