#!/usr/bin/env bash
# Tests for maestro/run-smoke.sh with a fake `maestro` and a fake `adb`: no emulator, no Java, no
# network. Each case copies the runner into a temporary folder with one or two dummy flows, runs it
# and checks the line it prints, its exit code and the state it leaves on the (fake) emulator.
#
#   bash maestro/tests/run-smoke.test.sh
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNNER="$HERE/../run-smoke.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fails=0

# ---------------------------------------------------------------------------- fakes
mkdir -p "$TMP/bin" "$TMP/maestro-home/bin"

# Fake adb: one running emulator; its settings live in files under $FAKE_STATE.
cat >"$TMP/bin/adb" <<'EOF'
#!/usr/bin/env bash
st="$FAKE_STATE"
[ "$1" = "devices" ] && { printf 'List of devices attached\nemulator-5554\tdevice\n'; exit 0; }
[ "$1" = "-s" ] && shift 2
[ "$1" = "install" ] && exit 0
[ "$1" = "shell" ] || exit 0
shift
case "$*" in
  "getprop sys.boot_completed") echo 1 ;;
  "pm list packages "*) echo "package:com.kharagedition.yiglychecker" ;;
  "dumpsys package "*) echo "flags=[ DEBUGGABLE HAS_CODE ]" ;;
  "cat /proc/loadavg") echo "0.50 0.40 0.30 1/100 1" ;;
  "settings get secure default_input_method") cat "$st/ime" ;;
  "settings get global airplane_mode_on") cat "$st/airplane" ;;
  "cmd connectivity airplane-mode enable") [ -f "$st/airplane-stuck" ] || echo 1 >"$st/airplane" ;;
  "cmd connectivity airplane-mode disable") echo 0 >"$st/airplane" ;;
  "ime set "*) echo "$3" >"$st/ime" ;;
  "ime enable "*) grep -qxF "$3" "$st/enabled" || echo "$3" >>"$st/enabled" ;;
  "ime disable "*) grep -vxF "$3" "$st/enabled" >"$st/enabled.new"; mv "$st/enabled.new" "$st/enabled" ;;
  "ime list -s") cat "$st/enabled" ;;
  "dumpsys connectivity")
    if [ "$(cat "$st/airplane")" = "1" ] && [ ! -f "$st/wifi-stays-on" ]; then echo "Active default network: none"
    else echo "Active default network: 102"; fi ;;
esac
exit 0
EOF

# Fake maestro: writes a JUnit report with the statuses in $FAKE_CASES (comma list) and records
# whether the emulator was offline while it ran.
cat >"$TMP/maestro-home/bin/maestro" <<'EOF'
#!/usr/bin/env bash
[ "${2:-}" = "--version" ] || [ "${1:-}" = "--version" ] && { echo 2.13.0; exit 0; }
echo "$MAESTRO_CLI_NO_ANALYTICS/$MAESTRO_DISABLE_UPDATE_CHECK/$SE_AVOID_STATS" >"$FAKE_STATE/telemetry"
cat "$FAKE_STATE/airplane" >"$FAKE_STATE/airplane-during-run"
out=""
while [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; shift; done
[ -n "${FAKE_SLEEP:-}" ] && { touch "$FAKE_STATE/maestro-started"; sleep "$FAKE_SLEEP"; }
code=0
{
  echo "<?xml version='1.0' encoding='UTF-8'?><testsuites><testsuite>"
  i=0
  for s in ${FAKE_CASES//,/ }; do
    i=$((i + 1))
    echo "<testcase id=\"f$i\" name=\"f$i\" status=\"$s\"></testcase>"
    if [ "$s" = "SUCCESS" ]; then echo "[Passed] f$i (1s)" >&2; else echo "[Failed] f$i (1s) (boom)" >&2; code=1; fi
  done
  echo "</testsuite></testsuites>"
} >"$out"
exit "${FAKE_EXIT:-$code}"
EOF
chmod +x "$TMP/bin/adb" "$TMP/maestro-home/bin/maestro"

# A copy of the runner with one app flow and one keyboard flow, and no web flow.
make_tree() {
  local root="$TMP/tree"
  rm -rf "$root"; mkdir -p "$root/maestro/android" "$root/maestro/web"
  cp "$RUNNER" "$root/maestro/run-smoke.sh"
  printf 'appId: x\ntags:\n  - android\n  - smoke\n---\n- launchApp\n' >"$root/maestro/android/01-app.yaml"
  printf 'appId: x\ntags:\n  - keyboard\n  - smoke\n---\n- launchApp\n' >"$root/maestro/android/20-kb.yaml"
  printf 'flows:\n  - "android/*.yaml"\n' >"$root/maestro/config.yaml"
  export FAKE_STATE="$TMP/state"
  rm -rf "$FAKE_STATE"; mkdir -p "$FAKE_STATE"
  echo "com.example/.OtherKeyboard" >"$FAKE_STATE/ime"
  echo "com.example/.OtherKeyboard" >"$FAKE_STATE/enabled"
  echo 0 >"$FAKE_STATE/airplane"
}

# run_runner <args…>: sets OUTPUT and CODE.
run_runner() {
  OUTPUT="$(env -u MAESTRO_CLI_NO_ANALYTICS -u MAESTRO_DISABLE_UPDATE_CHECK -u SE_AVOID_STATS \
    PATH="$TMP/bin:$PATH" MAESTRO_HOME="$TMP/maestro-home" JAVA_HOME="$TMP" \
    MAESTRO_SMOKE_OUT="$TMP/out" bash "$TMP/tree/maestro/run-smoke.sh" "$@" 2>&1)"
  CODE=$?
}

check() { # check <name> <condition…>
  local name="$1"; shift
  if "$@"; then printf 'ok   %s\n' "$name"; else printf 'FAIL %s\n' "$name"; printf '%s\n' "$OUTPUT" | sed 's/^/     | /'; fails=$((fails + 1)); fi
}
has() { printf '%s\n' "$OUTPUT" | grep -qF -- "$1"; }
lacks() { ! has "$1"; }
state_is() { [ "$(cat "$FAKE_STATE/$1")" = "$2" ]; }
restored() { state_is airplane 0 && state_is ime "com.example/.OtherKeyboard" && ! grep -q Yigly "$FAKE_STATE/enabled"; }

# ---------------------------------------------------------------------------- cases
make_tree; export FAKE_CASES="SUCCESS"
run_runner android
check "all flows pass: PASS line, exit 0" has "Maestro smoke: PASS"
check "all flows pass: exit 0" [ "$CODE" -eq 0 ]
check "the emulator was offline while Maestro ran" state_is airplane-during-run 1
check "telemetry switched off for Maestro" state_is telemetry "1/1/true"
check "emulator state restored after a pass" restored

make_tree; export FAKE_CASES="SUCCESS,ERROR"
run_runner android
check "a failed flow: FAIL, exit 1" bash -c '[ "$0" -eq 1 ]' "$CODE"
check "a failed flow: FAIL line" has "Maestro smoke: FAIL"
check "emulator state restored after a failure" restored

# Maestro reports fewer flows than the folder holds (a flow skipped without a word).
make_tree; export FAKE_CASES=""
run_runner android
check "no flow reported: not a PASS" lacks "PASS"
check "no flow reported: FAIL, exit 1" bash -c '[ "$0" -eq 1 ]' "$CODE"

# A status other than SUCCESS (for example WARNING) is not a pass.
make_tree; export FAKE_CASES="WARNING"
run_runner android
check "status WARNING: not a PASS" lacks "PASS"

# Airplane mode does not switch on: nothing runs online.
make_tree; export FAKE_CASES="SUCCESS"; touch "$FAKE_STATE/airplane-stuck"
run_runner android
check "airplane mode stuck: Maestro never ran" bash -c '[ ! -f "$0/airplane-during-run" ]' "$FAKE_STATE"
check "airplane mode stuck: NOT RUN, no PASS" has "NOT RUN"
check "airplane mode stuck: keyboard state untouched" restored

# Airplane mode switches on but Wi-Fi stays up: nothing runs online.
make_tree; export FAKE_CASES="SUCCESS"; touch "$FAKE_STATE/wifi-stays-on"
run_runner android
check "still online in airplane mode: Maestro never ran" bash -c '[ ! -f "$0/airplane-during-run" ]' "$FAKE_STATE"
check "still online in airplane mode: airplane mode put back" restored

# One side not run while the other passes: PARTIAL, never PASS. (No web flow in this tree.)
make_tree; export FAKE_CASES="SUCCESS"
run_runner android web
check "web not run: PARTIAL" has "Maestro smoke: PARTIAL"
check "web not run: no PASS" lacks "PASS"
check "web not run: exit 0" [ "$CODE" -eq 0 ]
make_tree; export FAKE_CASES="SUCCESS"
MAESTRO_SMOKE_STRICT=1 run_runner android web
check "web not run, strict: exit 3" bash -c '[ "$0" -eq 3 ]' "$CODE"

# Stopped in the middle of a run (TERM; an interactive Ctrl-C takes the same trap): state restored.
make_tree; export FAKE_CASES="SUCCESS" FAKE_SLEEP=2
env -u MAESTRO_CLI_NO_ANALYTICS PATH="$TMP/bin:$PATH" MAESTRO_HOME="$TMP/maestro-home" JAVA_HOME="$TMP" \
  MAESTRO_SMOKE_OUT="$TMP/out" bash "$TMP/tree/maestro/run-smoke.sh" android >"$TMP/term.log" 2>&1 &
pid=$!
for _ in $(seq 1 100); do [ -f "$FAKE_STATE/maestro-started" ] && break; sleep 0.1; done
kill -TERM "$pid"; wait "$pid"; CODE=$?; OUTPUT="$(cat "$TMP/term.log")"
check "stopped mid-run: exit 130" [ "$CODE" -eq 130 ]
check "stopped mid-run: emulator state restored" restored
check "stopped mid-run: no PASS" lacks "PASS"
unset FAKE_SLEEP

echo
if [ $fails -eq 0 ]; then echo "run-smoke.sh tests: all passed"; exit 0; fi
echo "run-smoke.sh tests: $fails failed"; exit 1
