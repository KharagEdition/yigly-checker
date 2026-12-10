#!/usr/bin/env bash
# shellcheck disable=SC2034  # variables are read by check's eval
# Tests for `heroku.sh boot-test` (security audit 2026-11-04, finding CI-4): only allow-listed config
# vars reach the container, every secret value is masked, and no value is on the docker command line.
# Fake `curl` and `docker` replace Heroku and Docker, so nothing leaves the machine.
# Run: bash .github/scripts/tests/heroku-boot-test.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/../heroku.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
command -v jq >/dev/null || { echo "jq is required"; exit 2; }

mkdir -p "$WORK/bin"
# Fake curl: the Heroku config-vars endpoint serves $STATE/config.json; /health answers 200.
cat > "$WORK/bin/curl" <<'CURL'
#!/usr/bin/env bash
case "$*" in
  */config-vars*) cat "$STATE/config.json" ;;
  */health*) printf 200 ;;
  *) echo "fake curl: unexpected call" >&2; exit 1 ;;
esac
CURL
# Fake docker: `run` records its argv and the environment the container would get (-e NAME takes
# the value from the caller's environment, -e NAME=VALUE is literal), NUL-separated.
cat > "$WORK/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
case "$1" in
  run)
    shift
    printf '%s\n' "$@" > "$STATE/argv"
    : > "$STATE/env"
    while [ $# -gt 0 ]; do
      if [ "$1" = -e ]; then
        shift
        case "$1" in
          *=*) printf '%s\0' "$1" >> "$STATE/env" ;;
          *) [ -n "${!1+x}" ] && printf '%s=%s\0' "$1" "${!1}" >> "$STATE/env" ;;
        esac
      fi
      shift
    done ;;
  inspect) case "$*" in *Running*) echo true ;; *ExitCode*) echo 0 ;; esac ;;
  logs) printf 'Configuration ready\nAI Provider ready\nCache ready\n' ;;
  rm|stop) ;;
  *) echo "fake docker: unexpected $1" >&2; exit 1 ;;
esac
DOCKER
chmod +x "$WORK/bin/curl" "$WORK/bin/docker"

# Fake production config. Values are made up; the PEM key has real newlines like Heroku stores it.
# The PEM armour is assembled at runtime so the secret scanner does not mistake this fixture for a key.
ARMOUR="PRIVATE"" KEY"
PEM="-----BEGIN $ARMOUR-----"$'\n'"FAKEPEMLINEONEaaaaaaaaaaaaaaaaaa"$'\n'"FAKEPEMLINETWObbbbbbbbbbbbbbbbbb"$'\n'"-----END $ARMOUR-----"
config() { # AI_PROVIDER
  jq -n --arg pem "$PEM" --arg provider "$1" '{
    NODE_ENV: "production", AI_PROVIDER: $provider, OPENAI_MODEL: "gpt-fake",
    JWT_SECRET: "fake-real-jwt-secret-0123456789abcdef0123456789",
    ADMIN_SECRET: "fake-admin-secret-value",
    GEMINI_API_KEY: "fake-gemini-key-value", OPENAI_API_KEY: "fake-openai-key-value",
    OPENROUTER_API_KEY: "fake-openrouter-key-value",
    FIREBASE_PROJECT_ID: "fake-project", FIREBASE_CLIENT_EMAIL: "fake-sa@fake-project.example",
    FIREBASE_PRIVATE_KEY: $pem,
    REDIS_URL: "redis://default:fake-redis-password@fake.example:6379",
    NEW_RELIC_LICENSE_KEY: "fake-newrelic-license"
  }'
}

PASS=0 FAILN=0
ok()   { PASS=$((PASS+1)); echo "ok   - $1"; }
bad()  { FAILN=$((FAILN+1)); echo "FAIL - $1"; [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/       /'; return 0; }
# check NAME CONDITION [DETAIL] — CONDITION is eval'd, so the variables it reads look unused to shellcheck.
check() { if eval "$2"; then ok "$1"; else bad "$1" "${3:-}"; fi; }
# env_value NAME — the value the container got for NAME (empty if not passed)
env_value() { tr '\0' '\n' < "$STATE/env.lines" | sed -n "s/^$1=//p" | head -1; }
has_env() { grep -q "^$1=" <<<"$(tr '\0' '\n' < "$STATE/env.lines")"; }

boot() { # AI_PROVIDER
  STATE="$WORK/$1"; mkdir -p "$STATE"; export STATE
  config "$1" > "$STATE/config.json"
  OUT=$(PATH="$WORK/bin:$PATH" HEROKU_APP=fake-app HEROKU_API_KEY=fake-heroku-key IMAGE_REF=fake/image@sha256:0 \
        GITHUB_ACTIONS=true HEROKU_API=http://heroku.invalid bash "$SCRIPT" boot-test 2>&1); CODE=$?
  # The PEM value spans lines, so keep the NUL-separated record and compare the key exactly.
  cp "$STATE/env" "$STATE/env.lines" 2>/dev/null || : > "$STATE/env.lines"
}

boot gemini
check "boot test passes with the fakes" '[ "$CODE" = 0 ]' "$OUT"

leaked=""
for v in fake-real-jwt-secret fake-admin-secret fake-gemini-key fake-openai-key fake-openrouter-key \
         fake-sa@ FAKEPEMLINE fake-redis-password fake-newrelic-license fake-heroku-key; do
  grep -q -- "$v" "$STATE/argv" && leaked+="$v "
done
check "no config value is on the docker command line" '[ -z "$leaked" ]' "found: $leaked"

check "the Firestore service account reaches the container" \
  '[ "$(env_value FIREBASE_PROJECT_ID)" = fake-project ] && [ "$(env_value FIREBASE_CLIENT_EMAIL)" = fake-sa@fake-project.example ]'
pem_got=$(tr '\0' '\n' < "$STATE/env.lines" | awk '/^FIREBASE_PRIVATE_KEY=/{p=1; sub(/^FIREBASE_PRIVATE_KEY=/, "")} p{print} /END PRIVATE KEY/{p=0}')
check "the multi-line private key arrives intact" '[ "$pem_got" = "$PEM" ]'
check "the active provider's key (Gemini) reaches the container" '[ "$(env_value GEMINI_API_KEY)" = fake-gemini-key-value ]'

notpassed=""
for n in ADMIN_SECRET REDIS_URL NEW_RELIC_LICENSE_KEY OPENROUTER_API_KEY OPENAI_API_KEY HEROKU_API_KEY; do
  has_env "$n" && notpassed+="$n "
done
check "secrets the boot does not need stay out of the container" '[ -z "$notpassed" ]' "passed: $notpassed"

jwt=$(env_value JWT_SECRET)
check "JWT_SECRET is a throwaway value, not production's" \
  '[ "${#jwt}" -ge 32 ] && [ "$jwt" != fake-real-jwt-secret-0123456789abcdef0123456789 ]'
check "the throwaway JWT_SECRET is masked" 'grep -qxF "::add-mask::$jwt" <<<"$OUT"'

unmasked=""
for v in fake-gemini-key-value fake-sa@fake-project.example fake-project \
         FAKEPEMLINEONEaaaaaaaaaaaaaaaaaa FAKEPEMLINETWObbbbbbbbbbbbbbbbbb "-----BEGIN $ARMOUR-----"; do
  grep -qxF -- "::add-mask::$v" <<<"$OUT" || unmasked+="$v "
done
check "every secret value passed to the container is masked (PEM line by line)" '[ -z "$unmasked" ]' "not masked: $unmasked"

printed=$(grep -v '^::add-mask::' <<<"$OUT" | grep -E 'fake-(real-jwt|admin|gemini-key|openai-key|openrouter|sa@|redis-password|newrelic|heroku-key)|FAKEPEMLINE' || true)
check "no secret value is printed outside mask commands" '[ -z "$printed" ]' "$printed"

boot openai
check "boot test passes with AI_PROVIDER=openai" '[ "$CODE" = 0 ]' "$OUT"
check "with openai, the OpenAI key is passed and the Gemini key is not" \
  '[ "$(env_value OPENAI_API_KEY)" = fake-openai-key-value ] && ! has_env GEMINI_API_KEY'

STATE="$WORK/escaped"; mkdir -p "$STATE"; export STATE
# eval "$(...)", not source <(...): process substitution into source needs bash 4 (macOS ships 3.2).
OUT=$(GITHUB_ACTIONS=true bash -c "eval \"\$(sed -n '/^mask() {/,/^}/p' '$SCRIPT')\"; mask 'ESCLINEONE\\nESCLINETWO'")
check "a key stored with escaped \\n is masked whole and per line" \
  'grep -qxF "::add-mask::ESCLINEONE" <<<"$OUT" && grep -qxF "::add-mask::ESCLINETWO" <<<"$OUT" && grep -qxF "::add-mask::ESCLINEONE\\nESCLINETWO" <<<"$OUT"' "$OUT"
OUT=$(GITHUB_ACTIONS=false bash -c "eval \"\$(sed -n '/^mask() {/,/^}/p' '$SCRIPT')\"; mask 'LOCALSECRET'")
check "outside GitHub Actions nothing is printed (a mask command would echo the value)" '[ -z "$OUT" ]' "$OUT"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
