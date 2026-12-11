#!/usr/bin/env bash
# Tests for the local-only parts of pr-gate.sh (2026-12-11): the Semgrep scan (`sast`), the secret
# scan failing when gitleaks is missing, the smoke-flow hook, the result line of `local`, and the
# lists that must stay in step with CI. Fake `semgrep` and `gitleaks` programs stand in for the real
# ones (through SEMGREP_BIN and GITLEAKS_BIN, so PATH is never edited), and a throwaway repository
# with its own `origin` stands in for the branch. No network.
# Run: bash .github/scripts/tests/pr-gate-local.test.sh [REPO_ROOT]
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
GATE="$HERE/../pr-gate.sh"
ROOT=${1:-$(cd "$HERE/../../.." && pwd)}
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

PASS=0 FAILN=0
result() { # NAME PATTERN OUTPUT — passes when OUTPUT has a line containing PATTERN
  if grep -qF -- "$2" <<<"$3"; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; printf '%s\n' "$3" | sed 's/^/       /'; fi
}
absent() { # NAME PATTERN OUTPUT — passes when no line of OUTPUT contains PATTERN
  if ! grep -qF -- "$2" <<<"$3"; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; printf '%s\n' "$3" | sed 's/^/       /'; fi
}
exits() { # NAME WANT GOT — passes when the exit code is exactly WANT
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1 (exit code $3, expected $2)"; fi
}
problems() { # NAME PROBLEMS — passes when PROBLEMS is empty
  if [ -z "$2" ]; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; printf '%s\n' "$2" | sed 's/^/       /'; fi
}

# Fake tools. semgrep: prints FAKE_SEMGREP_VERSION for --version, otherwise appends its arguments
# to a file and exits with FAKE_SEMGREP_EXIT. gitleaks: exits with FAKE_GITLEAKS_EXIT.
mkdir -p "$WORK/bin" "$WORK/empty"
cat > "$WORK/bin/semgrep" <<'EOF'
#!/usr/bin/env bash
if [ "${1:-}" = --version ]; then echo "${FAKE_SEMGREP_VERSION:-1.183.0}"; exit 0; fi
{ printf '%s ' "$@"; echo; } >> "$FAKE_SEMGREP_ARGS"
exit "${FAKE_SEMGREP_EXIT:-0}"
EOF
printf '#!/usr/bin/env bash\n[ "${1:-}" = version ] && { echo 8.30.1; exit 0; }\nexit "${FAKE_GITLEAKS_EXIT:-0}"\n' > "$WORK/bin/gitleaks"
chmod +x "$WORK/bin/semgrep" "$WORK/bin/gitleaks"
export FAKE_SEMGREP_ARGS="$WORK/semgrep-args.txt"
FAKE_SEMGREP="$WORK/bin/semgrep" FAKE_GITLEAKS="$WORK/bin/gitleaks" MISSING="$WORK/bin/not-installed"
gate_version=$(sed -n 's/^SEMGREP_VERSION=//p' "$GATE")
export FAKE_SEMGREP_VERSION=$gate_version
# HOME is an empty folder: without SEMGREP_BIN the gate looks in ~/.yigly-tools/semgrep first.
export HOME="$WORK/empty"

# A repository with an `origin` whose main is the base commit, on a feature branch with one commit.
new_repo() { # DIR FILE
  git init -q --bare "$1.origin" || exit 2
  mkdir -p "$1" && cd "$1" || exit 2
  git init -q . && git config user.email t@example.invalid && git config user.name test
  git config core.autocrlf false
  echo base > README.md && git add -A && git commit -qm base && git branch -M main
  git remote add origin "$1.origin" && git push -q origin main 2>/dev/null && git fetch -q origin
  git checkout -q -b feature
  mkdir -p "$(dirname "$2")" && echo change > "$2" && git add -A && git commit -qm change
}
new_repo "$WORK/docs" docs/notes.md
base=$(git -C "$WORK/docs" rev-parse origin/main)
head=$(git -C "$WORK/docs" rev-parse HEAD)
gate() { (cd "$WORK/docs" && GITHUB_ACTIONS=false bash "$GATE" "$@" 2>&1); }
runs() { if [ -e "$FAKE_SEMGREP_ARGS" ]; then grep -c . "$FAKE_SEMGREP_ARGS"; else echo 0; fi; } # times the fake Semgrep scanned

# ---------- sast ----------
out=$(SEMGREP_BIN="$FAKE_SEMGREP" gate sast "$base" HEAD); code=$?
args=$(cat "$FAKE_SEMGREP_ARGS" 2>/dev/null)
result "sast: a clean scan passes" "Static security scan: no new high-severity findings" "$out"
exits "sast: a clean scan exits 0" 0 "$code"
absent "sast: the pinned version does not warn" "CI uses" "$out"
result "sast: only findings new since the base (--baseline-commit BASE)" "--baseline-commit $base " "$args"
result "sast: ERROR severity fails the scan" "--error --severity ERROR " "$args"
result "sast: no metrics are sent" "--metrics=off " "$args"
for c in p/default p/owasp-top-ten p/secrets p/typescript p/kotlin p/swift p/rust; do
  result "sast: rule pack $c" "--config $c " "$args"
done
result "sast: excludes are passed unexpanded" "--exclude node_modules --exclude *.min.js --exclude benchmark " "$args"

rm -f "$FAKE_SEMGREP_ARGS"
out=$(SEMGREP_BIN="$FAKE_SEMGREP" FAKE_SEMGREP_EXIT=1 gate sast "$base" HEAD); code=$?
result "sast: findings fail the gate" "New static-analysis security findings" "$out"
exits "sast: findings exit 1" 1 "$code"
exits "sast: findings are not retried" 1 "$(runs)"

# Exit 2 and above: Semgrep did not scan (rule packs not downloaded). Tried twice, then a failure
# that does not claim findings and does not pass.
rm -f "$FAKE_SEMGREP_ARGS"
out=$(SEMGREP_BIN="$FAKE_SEMGREP" FAKE_SEMGREP_EXIT=2 gate sast "$base" HEAD); code=$?
exits "sast: a scan that did not run is tried once more" 2 "$(runs)"
result "sast: a scan that did not run twice fails" "Static security scan did not run" "$out"
absent "sast: a scan that did not run is not reported as findings" "New static-analysis security findings" "$out"
absent "sast: a scan that did not run is not reported as clean" "no new high-severity findings" "$out"
exits "sast: a scan that did not run exits 1" 1 "$code"

out=$(SEMGREP_BIN="$FAKE_SEMGREP" FAKE_SEMGREP_VERSION=1.100.0 gate sast "$base" HEAD)
result "sast: another Semgrep version warns" "Semgrep 1.100.0, CI uses $gate_version" "$out"

out=$(SEMGREP_BIN="$MISSING" gate sast "$base" HEAD); code=$?
result "sast: Semgrep missing fails, it is not skipped" "Semgrep not installed" "$out"
result "sast: Semgrep missing says how to install the pinned version" "-m pip install semgrep==$gate_version" "$out"
exits "sast: Semgrep missing exits 1" 1 "$code"

mkdir -p "$WORK/home/.yigly-tools/semgrep/bin" && cp "$FAKE_SEMGREP" "$WORK/home/.yigly-tools/semgrep/bin/semgrep"
out=$(HOME="$WORK/home" gate sast "$base" HEAD)
result "sast: Semgrep installed in ~/.yigly-tools/semgrep is found without PATH or SEMGREP_BIN" "Static security scan: no new high-severity findings" "$out"

rm -f "$FAKE_SEMGREP_ARGS"
out=$(SEMGREP_BIN="$FAKE_SEMGREP" GATE_SKIP_SEMGREP=1 gate sast "$base" HEAD); code=$?
result "sast: GATE_SKIP_SEMGREP=1 skips loudly" "STATIC SECURITY SCAN SKIPPED (GATE_SKIP_SEMGREP=1)" "$out"
exits "sast: the opt-out is a warning, not a failure" 0 "$code"
exits "sast: the opt-out really does not run Semgrep" 0 "$(runs)"
out=$(cd "$WORK/docs" && SEMGREP_BIN="$MISSING" GITHUB_ACTIONS=true GITHUB_STEP_SUMMARY= GATE_SKIP_SEMGREP=1 bash "$GATE" sast "$base" HEAD 2>&1)
result "sast: the opt-out is ignored in CI" "Semgrep not installed" "$out"

# ---------- secrets ----------
out=$(GITLEAKS_BIN="$MISSING" gate secrets "$base" HEAD); code=$?
result "secrets: gitleaks missing fails locally (it was a warning until 2026-12-11)" "gitleaks not installed" "$out"
exits "secrets: gitleaks missing exits 1" 1 "$code"
absent "secrets: gitleaks missing is not reported as a pass" "No secrets in the new commits" "$out"
out=$(GITLEAKS_BIN="$FAKE_GITLEAKS" gate secrets "$base" HEAD)
result "secrets: a clean scan passes" "No secrets in the new commits" "$out"
out=$(GITLEAKS_BIN="$FAKE_GITLEAKS" FAKE_GITLEAKS_EXIT=1 gate secrets "$base" HEAD); code=$?
result "secrets: a finding fails" "Secret found in the commits of this PR" "$out"
exits "secrets: a finding exits 1" 1 "$code"
out=$(GITLEAKS_BIN=true gate secrets "$base" HEAD); code=$?
result "secrets: a program that is not gitleaks is not a clean scan" "gitleaks does not answer" "$out"
absent "secrets: a program that is not gitleaks does not pass" "No secrets in the new commits" "$out"
exits "secrets: a program that is not gitleaks exits 1" 1 "$code"

# ---------- local: the result line ----------
local_gate() { SEMGREP_BIN="${SG-$FAKE_SEMGREP}" GITLEAKS_BIN="${GL-$FAKE_GITLEAKS}" gate local; }
out=$(local_gate); code=$?
result "local: a docs-only branch passes with the scans run" "Local gate: PASS — $head — areas: none — 0 warning(s)" "$out"
exits "local: a pass exits 0" 0 "$code"
absent "local: nothing was skipped" "NOT run" "$out"
result "local: points at the independent review" "Local review: PASS — <commit> — <n> finding(s) fixed, <m> open" "$out"
result "local: points at merge-check" "pr-gate.sh merge-check <PR number>" "$out"
absent "local: no smoke-flow warning when no app with a screen changed" "smoke flows" "$out"

out=$(GATE_SKIP_SEMGREP=1 local_gate)
result "local: the opt-out shows on the result line" "Local gate: PASS — $head — areas: none — 1 warning(s) — NOT run: semgrep" "$out"

out=$(FAKE_SEMGREP_EXIT=1 local_gate); code=$?
absent "local: Semgrep findings print no result line" "Local gate: PASS" "$out"
exits "local: Semgrep findings exit 1" 1 "$code"

out=$(SG="$MISSING" local_gate); code=$?
absent "local: without Semgrep there is no result line" "Local gate: PASS" "$out"
exits "local: without Semgrep the run exits 1" 1 "$code"
out=$(GL="$MISSING" local_gate); code=$?
absent "local: without gitleaks there is no result line" "Local gate: PASS" "$out"
result "local: without gitleaks the run fails" "gitleaks not installed" "$out"
exits "local: without gitleaks the run exits 1" 1 "$code"

# ---------- smoke-flow hook (maestro/run-smoke.sh, built in another PR) ----------
out=$(gate smoke); code=$?
result "smoke: no script yet is a warning" "No smoke flows yet (maestro/run-smoke.sh)" "$out"
exits "smoke: no script yet does not fail" 0 "$code"
mkdir -p "$WORK/docs/maestro"
smoke() { printf '#!/usr/bin/env bash\nexit %s\n' "$1" > "$WORK/docs/maestro/run-smoke.sh"; gate smoke; }
out=$(smoke 0); code=$?
result "smoke: the script passing passes" "✓ smoke flows" "$out"
exits "smoke: the script passing exits 0" 0 "$code"
out=$(smoke 77); code=$?
result "smoke: exit 77 (no device or browser) is a warning" "Smoke flows NOT run: no emulator, device or browser" "$out"
exits "smoke: exit 77 does not fail" 0 "$code"
out=$(smoke 1); code=$?
result "smoke: any other exit code fails" "smoke flows failed" "$out"
exits "smoke: a failing flow exits 1" 1 "$code"
rm -rf "$WORK/docs/maestro"

# ---------- lists that must stay in step ----------
yml="$ROOT/.github/workflows/pr-gate.yml"
evals=$(sed -n 's/^BACKEND_OFFLINE_EVALS="\(.*\)"$/\1/p' "$GATE")
# Suites the gate does not run, and why:
#   english-chain.live, honorific-eval, humanize-eval   call live AI providers (billed; by hand only)
#   tibetan-ground-truth                                rewrites a tracked report file on every run
#   grammar-eval                                        cannot load: tests/eval/grammar-cases.json was
#                                                       never committed (backend/.gitignore: *.json).
#                                                       Move it to BACKEND_OFFLINE_EVALS once the file is.
never="english-chain.live.test.ts honorific-eval.test.ts humanize-eval.test.ts tibetan-ground-truth.test.ts grammar-eval.test.ts"
problems "backend: every tests/eval suite is either run by the gate or listed here as never run" "$(
  [ -n "$evals" ] || echo "BACKEND_OFFLINE_EVALS not found in pr-gate.sh"
  for f in $evals; do [ -f "$ROOT/backend/$f" ] || echo "$f is in BACKEND_OFFLINE_EVALS but does not exist"; done
  for f in "$ROOT"/backend/tests/eval/*.test.ts; do
    n=$(basename "$f")
    case " $evals " in *" tests/eval/$n "*) in_gate=yes ;; *) in_gate=no ;; esac
    case " $never " in *" $n "*) in_never=yes ;; *) in_never=no ;; esac
    [ "$in_gate$in_never" = nono ] && echo "$n: new eval suite. Add it to BACKEND_OFFLINE_EVALS (no network, key or database) or to the never-run list in this test, with the reason"
    [ "$in_gate$in_never" = yesyes ] && echo "$n: is both run by the gate and on the never-run list"
  done
)"
problems "backend: CI runs the same offline eval suites as the local gate" "$(grep -qF "npm test -- --ci $evals" "$yml" || echo "pr-gate.yml: no step runs 'npm test -- --ci $evals'")"

problems "Semgrep: CI and the local gate use the same version, rule packs, severity and excludes" "$(
  grep -qF "\"semgrep==$gate_version\"" "$yml" || echo "pr-gate.yml does not install semgrep==$gate_version (SEMGREP_VERSION in pr-gate.sh)"
  local_configs=$(sed -n 's/^SEMGREP_CONFIGS="\(.*\)"$/\1/p' "$GATE" | tr ' ' '\n' | sort)
  ci_configs=$(grep -oE -- '--config p/[a-z0-9-]+' "$yml" | sed 's/--config //' | sort)
  [ -n "$local_configs" ] && [ "$local_configs" = "$ci_configs" ] || echo "rule packs differ: local [$(echo $local_configs)] CI [$(echo $ci_configs)]"
  local_ex=$(sed -n 's/^SEMGREP_EXCLUDES="\(.*\)"$/\1/p' "$GATE" | tr ' ' '\n' | sort)
  ci_ex=$(grep -oE -- "--exclude '[^']+'" "$yml" | sed "s/--exclude '//; s/'$//" | sort)
  [ -n "$local_ex" ] && [ "$local_ex" = "$ci_ex" ] || echo "excludes differ: local [$(echo $local_ex)] CI [$(echo $ci_ex)]"
  for flag in '--metrics=off' '--error --severity ERROR' '--baseline-commit "$BASE"'; do
    grep -qF -- "$flag" "$yml" || echo "pr-gate.yml: Semgrep runs without $flag"
    grep -qF -- "${flag%\"\$BASE\"}" "$GATE" || echo "pr-gate.sh: Semgrep runs without $flag"
  done
)"

web_job=$(awk '$0 == "  web:" { inj = 1; print; next } inj && /^  [a-z_-]+:$/ { exit } inj' "$yml")
problems "web: CI and the local gate both run the unit tests and the link check on the built site" "$(
  grep -qE '^        run: npm test$' <<<"$web_job" || echo "pr-gate.yml: the web job does not run 'npm test'"
  grep -qF 'node scripts/check-links.mjs' <<<"$web_job" || echo "pr-gate.yml: the web job does not run scripts/check-links.mjs"
  build_line=$(grep -n 'npm run build' <<<"$web_job" | head -1 | cut -d: -f1)
  links_line=$(grep -n 'node scripts/check-links.mjs' <<<"$web_job" | head -1 | cut -d: -f1)
  [ -n "$build_line" ] && [ -n "$links_line" ] && [ "$links_line" -gt "$build_line" ] || echo "pr-gate.yml: the link check must come after the build"
  grep -qF 'run_step "web: unit tests" bash -c "cd Web/landing && npm test"' "$GATE" || echo "pr-gate.sh: the local gate does not run the web unit tests"
  grep -qF 'cd Web/landing && node scripts/check-links.mjs' "$GATE" || echo "pr-gate.sh: the local gate does not run the link check"
  [ -f "$ROOT/Web/landing/scripts/check-links.mjs" ] || echo "Web/landing/scripts/check-links.mjs is missing"
  grep -qF 'scripts/**/*.test.mjs' "$ROOT/Web/landing/vitest.config.mts" || echo "vitest.config.mts does not run scripts/*.test.mjs (the link check's own tests)"
)"

# The independent review: the prompt and the skill exist and name the line and comment the gate reads.
skill="$ROOT/.claude/skills/pr-check/SKILL.md"
problems "review: the prompt, the skill and the gate agree on the comment heading and the line" "$(
  [ -f "$ROOT/docs/engineering/prompts/code-review.md" ] || echo "docs/engineering/prompts/code-review.md is missing"
  grep -qF '## Independent review (AI)' "$skill" || echo "the pr-check skill does not post '## Independent review (AI)'"
  grep -qF 'Local review: PASS — <full head sha> — <n> finding(s) fixed, <m> open' "$skill" || echo "the pr-check skill does not give the 'Local review: PASS' line"
  grep -qF 'never a fork' "$skill" || echo "the pr-check skill must forbid forked (context-sharing) reviewers"
  grep -qF 'merge-check' "$skill" || echo "the pr-check skill does not mention merge-check"
  # A change to the skill needs a human line-by-line review, like the other rule files: the same
  # path list in the deploy guard, PR Rules and the PR Gate's warning.
  for f in scripts/deploy-guard.sh workflows/pr-rules.yml workflows/pr-gate.yml; do
    grep -qF "'^(\.github/|\.claude/|" "$ROOT/.github/$f" || echo "$f: the gate-change path list does not start with .github/ and .claude/"
  done
)"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
