#!/usr/bin/env bash
# Runs Yigly's Maestro live tests on this computer: the Android app and keyboard on a running
# emulator, and the website on a local server this script starts and stops. Nothing here talks to
# production: the emulator is put in airplane mode for the run, and the website is built with fake
# Firebase keys and an API address nobody listens on.
#
#   bash maestro/run-smoke.sh              # android + web
#   bash maestro/run-smoke.sh android      # app flows, then keyboard flows
#   bash maestro/run-smoke.sh web
#   bash maestro/run-smoke.sh --tags full  # smoke plus the slower flows (default: smoke)
#   bash maestro/run-smoke.sh prep-keyboard   # only: select the Yigly keyboard and open the test
#                                             # field, to run one keyboard flow by hand afterwards
#
# Prints one line at the end, for the PR description:
#   Maestro smoke: PASS — <commit> — android:<flows passed> web:<flows passed>
# PASS only when every part asked for ran and passed. PARTIAL: what ran passed, but a part says
# "NOT run (reason)". NOT RUN: nothing could run. FAIL: a flow failed or did not run.
# Exit code: 0 PASS, PARTIAL or NOT RUN (the line says which), 1 a flow failed,
# 2 bad arguments or Maestro missing, 3 something could not run and MAESTRO_SMOKE_STRICT=1.
#
# Settings (environment):
#   MAESTRO_HOME              folder that holds bin/maestro (default: ~/maestro)
#   MAESTRO_SMOKE_DEVICE      adb serial to use (default: the first running emulator)
#   MAESTRO_SMOKE_ALLOW_PHONE=1   allow a real phone. The flows CLEAR THE APP'S DATA on the device.
#   MAESTRO_SMOKE_KEEP_NETWORK=1  leave the emulator's network on (default: airplane mode for the run)
#   MAESTRO_SMOKE_STRICT=1    "could not run" counts as a failure
#   MAESTRO_SMOKE_OUT         output folder (default: maestro/.out/<time>)
# Full guide: maestro/README.md

set -u

APP_ID="com.kharagedition.yiglychecker"
IME_ID="$APP_ID/.keyboard.ime.YiglyInputMethodService"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
APK="$ROOT/Android/YiglyChecker/app/build/outputs/apk/debug/app-debug.apk"
WEB_DIR="$ROOT/Web/landing"

say()  { printf '%s\n' "$*"; }
note() { printf '[maestro] %s\n' "$*"; }

# ---------------------------------------------------------------------------- arguments
want_android=0; want_web=0; prep_only=0; TAGS="smoke"
while [ $# -gt 0 ]; do
  case "$1" in
    android) want_android=1 ;;
    web) want_web=1 ;;
    prep-keyboard) prep_only=1 ;;
    --tags) shift; TAGS="${1:-}"; [ -n "$TAGS" ] || { say "--tags needs a value (smoke, full, needs-backend, after-<PR> …)"; exit 2; } ;;
    -h|--help) awk 'NR > 1 && !/^#/ { exit } NR > 1' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) say "Unknown argument: $1 (use: android, web, prep-keyboard, --tags <tag>)"; exit 2 ;;
  esac
  shift
done
if [ $want_android -eq 0 ] && [ $want_web -eq 0 ] && [ $prep_only -eq 0 ]; then want_android=1; want_web=1; fi
# "full" means the smoke flows too.
case ",$TAGS," in *,full,*) TAGS="$TAGS,smoke" ;; esac

# ---------------------------------------------------------------------------- Maestro
find_maestro() {
  local dir
  for dir in "${MAESTRO_HOME:-}" "$HOME/maestro" "$HOME/.maestro"; do
    [ -n "$dir" ] && [ -f "$dir/bin/maestro" ] && { printf '%s' "$dir/bin/maestro"; return 0; }
  done
  command -v maestro 2>/dev/null
}
MAESTRO="$(find_maestro)"
if [ -z "$MAESTRO" ]; then
  say "Maestro smoke: NOT RUN — Maestro is not installed."
  say "  Install (once, about 350 MB, needs Java 17+):"
  say "    curl -L -o maestro.zip https://github.com/mobile-dev-inc/maestro/releases/latest/download/maestro.zip"
  say "    unzip maestro.zip -d \"\$HOME\"        # gives ~/maestro/bin/maestro"
  say "  or set MAESTRO_HOME to the folder that holds bin/maestro. See maestro/README.md."
  [ "${MAESTRO_SMOKE_STRICT:-0}" = "1" ] && exit 3
  exit 2
fi
if ! command -v java >/dev/null 2>&1 && [ -z "${JAVA_HOME:-}" ]; then
  say "Maestro smoke: NOT RUN — Java 17 or newer is needed (java is not on PATH and JAVA_HOME is not set)."
  [ "${MAESTRO_SMOKE_STRICT:-0}" = "1" ] && exit 3
  exit 2
fi

# Telemetry off (maestro/README.md, "What Maestro sends out"): no usage events to PostHog, no
# version check against GitHub, no Selenium Manager statistics, no "try the cloud" notice state.
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_DISABLE_UPDATE_CHECK=1
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
export SE_AVOID_STATS=true
export NEXT_TELEMETRY_DISABLED=1
# Never a cloud key from the environment: these flows are local only.
unset MAESTRO_CLOUD_API_KEY MAESTRO_API_URL MAESTRO_CLOUD_API_URL
# Tibetan in Maestro's messages and logs (Java 17 on Windows prints "?" for it otherwise).
export MAESTRO_OPTS="${MAESTRO_OPTS:-} -Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 -Dsun.stderr.encoding=UTF-8"

SHA="$(git -C "$ROOT" rev-parse --short=12 HEAD 2>/dev/null || echo unknown)"
if [ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ]; then SHA="$SHA+uncommitted"; fi
OUT="${MAESTRO_SMOKE_OUT:-$HERE/.out/$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$OUT"

# How many flows in folder $1 carry the platform tag $2 and at least one of the tags in $3 (comma
# list) — read from the part of each file above "---".
count_flows() {
  local dir="$1" platform="$2" any="$3" f n=0 head t ok
  for f in "$dir"/*.yaml; do
    [ -f "$f" ] || continue
    head="$(awk '/^---/{exit} {print}' "$f")"
    printf '%s\n' "$head" | grep -Eq "^[[:space:]]*-[[:space:]]*$platform[[:space:]]*$" || continue
    ok=0
    for t in ${any//,/ }; do
      printf '%s\n' "$head" | grep -Eq "^[[:space:]]*-[[:space:]]*$t[[:space:]]*$" && ok=1
    done
    [ $ok -eq 1 ] && n=$((n + 1))
  done
  printf '%s' "$n"
}

# Runs one group of flows. $1 name, $2 the two platform tags to leave out, $3 how many flows the
# group must run (count_flows), rest: more `maestro test` options. Sets PASSED / TOTAL /
# FAILED_NAMES for the group. A flow counts as passed only with status="SUCCESS" in the report, and
# a group that ran fewer (or more) flows than expected did not pass: a flow skipped by Maestro
# without a word must not turn into a PASS.
run_group() {
  local name="$1" drop="$2" expected="$3"; shift 3
  local dir="$OUT/$name" report="$OUT/$name/report.xml" log="$OUT/$name/maestro.log"
  mkdir -p "$dir"
  note "$name: running (log: $log)"
  "$MAESTRO" --no-ansi test "$@" \
    --config "$HERE/config.yaml" \
    --include-tags "$TAGS" --exclude-tags "$drop" \
    --format junit --output "$report" \
    --test-output-dir "$dir" \
    "$HERE" >"$log" 2>&1
  local code=$?
  grep -aE '^\[(Passed|Failed)\]' "$log" | sed 's/^/  /'
  TOTAL=0; PASSED=0; FAILED_NAMES=""
  if [ -f "$report" ]; then
    TOTAL="$(grep -ao '<testcase ' "$report" | wc -l | tr -d ' ')"
    PASSED="$(grep -aoE '<testcase [^>]*status="SUCCESS"' "$report" | wc -l | tr -d ' ')"
    FAILED_NAMES="$(grep -aE '^\[Failed\]' "$log" | sed -E 's/^\[Failed\] ([^ ]+).*/\1/' | tr '\n' ' ')"
  fi
  if [ "$TOTAL" -ne "$expected" ]; then
    FAILED_NAMES="${FAILED_NAMES}($name: Maestro ran $TOTAL of the $expected flows, see $log) "
    PASSED=0; TOTAL="$expected"
  elif [ "$PASSED" -ne "$TOTAL" ] && [ -z "$FAILED_NAMES" ]; then
    FAILED_NAMES="($name: $((TOTAL - PASSED)) flow(s) did not end in SUCCESS, see $report) "
  fi
  # No report, or Maestro failed without naming a flow: the group did not pass.
  if [ $code -ne 0 ] && [ "$PASSED" = "$TOTAL" ]; then
    FAILED_NAMES="${FAILED_NAMES}(maestro exit $code, see $log) "
    PASSED=0
  fi
  return $code
}

android_result=""; web_result=""; failed=0; not_run=0; failures=""

# ---------------------------------------------------------------------------- Android
ADB=""
find_adb() {
  if command -v adb >/dev/null 2>&1; then ADB="$(command -v adb)"; return 0; fi
  local sdk
  for sdk in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}" "${LOCALAPPDATA:-}/Android/Sdk" "$HOME/Android/Sdk" "$HOME/Library/Android/sdk"; do
    [ -n "$sdk" ] || continue
    if [ -f "$sdk/platform-tools/adb.exe" ]; then ADB="$sdk/platform-tools/adb.exe"; break; fi
    if [ -f "$sdk/platform-tools/adb" ]; then ADB="$sdk/platform-tools/adb"; break; fi
  done
  [ -n "$ADB" ] || return 1
  # Maestro looks for adb on PATH too.
  PATH="$(dirname "$ADB"):$PATH"; export PATH
}

DEVICE=""; prev_ime=""; prev_airplane=""; prev_ime_enabled=""
# MSYS_NO_PATHCONV: Git Bash would turn /sdcard/… and /proc/… into Windows paths.
adbs() { MSYS_NO_PATHCONV=1 "$ADB" -s "$DEVICE" shell "$@" 2>/dev/null | tr -d '\r'; }

restore_device() {
  [ -n "$DEVICE" ] || return 0
  if [ -n "$prev_ime" ] && [ "$prev_ime" != "null" ]; then adbs ime set "$prev_ime" >/dev/null; fi
  # The Yigly keyboard was switched on in the keyboard list by this run: switch it off again.
  if [ "$prev_ime_enabled" = "0" ] && [ "$prev_ime" != "$IME_ID" ]; then adbs ime disable "$IME_ID" >/dev/null; fi
  # Airplane mode goes off again unless it was on before the run ("1"; an emulator that never had
  # the setting answers "null", which means off).
  if [ -n "$prev_airplane" ] && [ "$prev_airplane" != "1" ]; then adbs cmd connectivity airplane-mode disable >/dev/null; fi
  prev_ime=""; prev_airplane=""; prev_ime_enabled=""
}

# A busy emulator shows "… isn't responding" over everything. Its Wait button (android:id/aerr_wait)
# keeps the process; it is tapped by its own position, never "Close app".
dismiss_not_responding() {
  local i bounds x y
  for i in 1 2 3; do
    adbs uiautomator dump /sdcard/yigly-maestro-ui.xml >/dev/null
    bounds="$(adbs cat /sdcard/yigly-maestro-ui.xml | grep -o 'resource-id="android:id/aerr_wait"[^>]*bounds="[^"]*"' | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1)"
    [ -n "$bounds" ] || break
    x="$(printf '%s' "$bounds" | tr -c '0-9' ' ' | awk '{print int(($1+$3)/2)}')"
    y="$(printf '%s' "$bounds" | tr -c '0-9' ' ' | awk '{print int(($2+$4)/2)}')"
    note "android: a system \"isn't responding\" dialog is showing (slow emulator): tapping Wait"
    adbs input tap "$x" "$y" >/dev/null
    sleep 3
  done
  adbs rm -f /sdcard/yigly-maestro-ui.xml >/dev/null
}

# Just after it starts, an emulator is too busy to test on (flows time out, dialogs pop up).
# Wait, at most 4 minutes, until its one-minute load is under 6.
wait_until_calm() {
  local i load
  for i in $(seq 1 24); do
    load="$(adbs cat /proc/loadavg | cut -d. -f1)"
    case "$load" in ''|*[!0-9]*) return 0 ;; esac
    [ "$load" -lt 6 ] && return 0
    [ "$i" -eq 1 ] && note "android: the emulator is busy (load $load), waiting for it to settle"
    sleep 10
  done
  note "android: the emulator is still busy; running anyway"
}

# Keyboard flows start here: clean app data (English, default keyboard settings), the Yigly keyboard
# selected, and the debug-only test field on screen. Clearing data or force-stopping the app makes
# Android pick another keyboard, so the keyboard is selected after that and the flows never restart
# the app.
prep_keyboard() {
  adbs pm clear "$APP_ID" >/dev/null
  adbs ime enable "$IME_ID" >/dev/null
  adbs ime set "$IME_ID" >/dev/null
  adbs am start -n "$APP_ID/.DemoFieldActivity" >/dev/null
  sleep 2
  if [ "$(adbs settings get secure default_input_method)" != "$IME_ID" ]; then
    note "android: could not select the Yigly keyboard"; return 1
  fi
}

run_android() {
  if ! find_adb; then android_result="NOT run (adb not found: set ANDROID_HOME to the Android SDK)"; not_run=1; return; fi
  if [ -n "${MAESTRO_SMOKE_DEVICE:-}" ]; then
    DEVICE="$MAESTRO_SMOKE_DEVICE"
  else
    DEVICE="$("$ADB" devices | tr -d '\r' | awk '$2=="device" && $1 ~ /^emulator-/ {print $1; exit}')"
  fi
  if [ -z "$DEVICE" ]; then
    android_result="NOT run (no running emulator: start one, e.g. emulator -avd Medium_Phone_API_37.0 -no-snapshot-save)"; not_run=1; return
  fi
  case "$DEVICE" in
    emulator-*) ;;
    *) if [ "${MAESTRO_SMOKE_ALLOW_PHONE:-0}" != "1" ]; then
         android_result="NOT run ($DEVICE is not an emulator; the flows clear the app's data, set MAESTRO_SMOKE_ALLOW_PHONE=1 to allow it)"; not_run=1; DEVICE=""; return
       fi ;;
  esac
  if [ "$(adbs getprop sys.boot_completed)" != "1" ]; then
    android_result="NOT run ($DEVICE has not finished starting)"; not_run=1; DEVICE=""; return
  fi

  local build_note=""
  if [ -f "$APK" ]; then
    note "android: installing $APK on $DEVICE"
    if ! "$ADB" -s "$DEVICE" install -r "$APK" >"$OUT/adb-install.log" 2>&1; then
      android_result="NOT run (adb install failed, see $OUT/adb-install.log)"; not_run=1; DEVICE=""; return
    fi
  elif adbs pm list packages "$APP_ID" | grep -q "$APP_ID"; then
    build_note=" (the build already on the device)"
    note "android: no APK at Android/YiglyChecker/app/build/outputs/apk/debug — testing the build already on $DEVICE"
  else
    android_result="NOT run (no debug APK: cd Android/YiglyChecker && ./gradlew :app:assembleDebug)"; not_run=1; DEVICE=""; return
  fi
  # debug_route (opens a screen signed out) and the test field exist in debug builds only.
  if ! adbs dumpsys package "$APP_ID" | grep -q 'DEBUGGABLE'; then
    android_result="NOT run (the build on $DEVICE is not a debug build)"; not_run=1; DEVICE=""; return
  fi

  wait_until_calm
  dismiss_not_responding

  if [ $prep_only -eq 1 ]; then
    # The keyboard stays selected and the network as it is: the next thing run is a flow by hand.
    if prep_keyboard; then android_result="keyboard ready on $DEVICE"; else android_result="NOT run (keyboard not selected)"; not_run=1; fi
    DEVICE=""
    return
  fi

  prev_ime="$(adbs settings get secure default_input_method)"
  if adbs ime list -s | grep -qxF "$IME_ID"; then prev_ime_enabled=1; else prev_ime_enabled=0; fi
  prev_airplane="$(adbs settings get global airplane_mode_on)"
  if [ "${MAESTRO_SMOKE_KEEP_NETWORK:-0}" != "1" ]; then
    note "android: airplane mode on for the run (no network: nothing can reach production or Firebase)"
    adbs cmd connectivity airplane-mode enable >/dev/null
    # Never run online by accident: if the switch did not take, or a network is still up (Android
    # keeps Wi-Fi on in airplane mode once someone switched it on there), nothing runs.
    local offline=0 i
    for i in $(seq 1 10); do
      if [ "$(adbs settings get global airplane_mode_on)" = "1" ] \
         && adbs dumpsys connectivity | grep -q '^Active default network: none'; then offline=1; break; fi
      sleep 1
    done
    if [ $offline -ne 1 ]; then
      restore_device
      android_result="NOT run (could not take $DEVICE offline with airplane mode; MAESTRO_SMOKE_KEEP_NETWORK=1 runs with the network on)"
      not_run=1; DEVICE=""; return
    fi
  else
    prev_airplane=""
  fi

  local passed=0 total=0 names="" n
  n="$(count_flows "$HERE/android" android "$TAGS")"
  if [ "$n" -gt 0 ]; then
    run_group android "web,keyboard" "$n" --udid "$DEVICE"
    passed=$((passed + PASSED)); total=$((total + TOTAL)); names="$names$FAILED_NAMES"
  fi
  n="$(count_flows "$HERE/android" keyboard "$TAGS")"
  if [ "$n" -gt 0 ]; then
    dismiss_not_responding
    if prep_keyboard; then
      run_group keyboard "web,android" "$n" --udid "$DEVICE"
      passed=$((passed + PASSED)); total=$((total + TOTAL)); names="$names$FAILED_NAMES"
    else
      total=$((total + 1)); names="${names}keyboard-not-selected "
    fi
  fi
  restore_device

  if [ $total -eq 0 ]; then
    android_result="NOT run (no Android flow has the tag: $TAGS)"; not_run=1
  elif [ $passed -eq $total ]; then
    android_result="$passed$build_note"
  else
    android_result="$passed/$total$build_note"; failed=1; failures="$failures $names"
  fi
  DEVICE=""
}

# ---------------------------------------------------------------------------- website
server_pid=""
stop_server() {
  [ -n "$server_pid" ] || return 0
  kill "$server_pid" 2>/dev/null
  wait "$server_pid" 2>/dev/null
  server_pid=""
}

# The build is only reused when this script made it from the same code and settings.
web_build_stamp() {
  {
    git -C "$ROOT" rev-parse HEAD 2>/dev/null
    git -C "$ROOT" status --porcelain -- Web/landing shared backend 2>/dev/null
    git -C "$ROOT" diff -- Web/landing shared backend 2>/dev/null
    printf 'api=%s\n' "$NEXT_PUBLIC_API_BASE_URL"
  } | git hash-object --stdin
}

run_web() {
  local n_web; n_web="$(count_flows "$HERE/web" web "$TAGS")"
  if [ "$n_web" -eq 0 ]; then
    web_result="NOT run (no web flow has the tag: $TAGS)"; not_run=1; return
  fi
  if ! command -v node >/dev/null 2>&1; then web_result="NOT run (node is not installed)"; not_run=1; return; fi
  if [ ! -f "$WEB_DIR/node_modules/next/dist/bin/next" ]; then
    web_result="NOT run (website dependencies missing: cd Web/landing && npm ci)"; not_run=1; return
  fi

  # Fake Firebase keys (the same ones CI builds with) and an API address with nothing behind it:
  # without NEXT_PUBLIC_API_BASE_URL the site would call the production API.
  export NEXT_PUBLIC_FIREBASE_API_KEY=ci NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=ci.example NEXT_PUBLIC_FIREBASE_PROJECT_ID=ci
  export NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=ci NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=0 NEXT_PUBLIC_FIREBASE_APP_ID=ci
  export NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:9"

  local stamp_file="$WEB_DIR/.next/maestro-build-stamp" stamp
  stamp="$(web_build_stamp)"
  if [ ! -f "$WEB_DIR/.next/BUILD_ID" ] || [ "$(cat "$stamp_file" 2>/dev/null)" != "$stamp" ]; then
    note "web: building the site (a few minutes; log: $OUT/web-build.log)"
    if ! (cd "$WEB_DIR" && npm run build) >"$OUT/web-build.log" 2>&1; then
      web_result="NOT run (website build failed, see $OUT/web-build.log)"; failed=1; failures="$failures web-build"; return
    fi
    printf '%s' "$stamp" >"$stamp_file"
  else
    note "web: reusing the build of this commit"
  fi

  local port
  port="$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
  (cd "$WEB_DIR" && exec node node_modules/next/dist/bin/next start -p "$port" -H 127.0.0.1) >"$OUT/web-server.log" 2>&1 &
  server_pid=$!
  local base="http://127.0.0.1:$port" tries=0
  until curl -s -o /dev/null --max-time 5 "$base/robots.txt"; do
    tries=$((tries + 1))
    if [ $tries -ge 60 ] || ! kill -0 "$server_pid" 2>/dev/null; then
      stop_server
      web_result="NOT run (the local web server did not start, see $OUT/web-server.log)"; failed=1; failures="$failures web-server"; return
    fi
    sleep 1
  done
  note "web: local server at $base"

  run_group web "android,keyboard" "$n_web" -p web --headless --screen-size 1366x900 -e "BASE_URL=$base"
  stop_server
  if [ "$TOTAL" -eq 0 ]; then
    web_result="0/0"; failed=1; failures="$failures $FAILED_NAMES"
  elif [ "$PASSED" -eq "$TOTAL" ]; then
    web_result="$PASSED"
  else
    web_result="$PASSED/$TOTAL"; failed=1; failures="$failures $FAILED_NAMES"
  fi
}

cleanup() { stop_server; restore_device; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

if [ $prep_only -eq 1 ]; then
  run_android
  say "Maestro prep-keyboard: $android_result"
  case "$android_result" in NOT*) exit 3 ;; esac
  exit 0
fi

note "Maestro $("$MAESTRO" --version 2>/dev/null | tail -1) — tags: $TAGS — output: $OUT"
[ $want_android -eq 1 ] && run_android
[ $want_web -eq 1 ] && run_web

# ---------------------------------------------------------------------------- the line
parts=""
[ $want_android -eq 1 ] && parts="$parts android:$android_result"
[ $want_web -eq 1 ] && parts="$parts web:$web_result"
label="smoke"; [ "$TAGS" = "smoke" ] || label="$TAGS"

ran_something=0
case "$android_result" in ""|NOT*) ;; *) ran_something=1 ;; esac
case "$web_result" in ""|NOT*) ;; *) ran_something=1 ;; esac

if [ $failed -eq 1 ]; then
  say "Maestro $label: FAIL — $SHA —$parts — failed:$failures — screenshots and logs: $OUT"
  exit 1
fi
if [ $ran_something -eq 0 ]; then
  say "Maestro $label: NOT RUN — $SHA —$parts"
  [ "${MAESTRO_SMOKE_STRICT:-0}" = "1" ] && exit 3
  exit 0
fi
# PASS only when every part that was asked for ran: one side passing must not read as a pass of both.
if [ $not_run -eq 1 ]; then
  say "Maestro $label: PARTIAL — $SHA —$parts"
  [ "${MAESTRO_SMOKE_STRICT:-0}" = "1" ] && exit 3
  exit 0
fi
say "Maestro $label: PASS — $SHA —$parts"
exit 0
