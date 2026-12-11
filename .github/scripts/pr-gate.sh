#!/usr/bin/env bash
# PR Gate — the checks every change must pass before it can merge into main.
# Rules and reasons: docs/engineering/PR-RULES.md
#
# Used by .github/workflows/pr-gate.yml and by people/agents locally:
#   bash .github/scripts/pr-gate.sh local            # every check for the areas you changed, against
#                                                    # origin/develop (origin/main on develop); prints
#                                                    # the "Local gate: PASS" line for the PR (§8)
#   bash .github/scripts/pr-gate.sh merge-check PR   # before merging a PR: its description carries the
#                                                    # gate and review lines for its head commit and it
#                                                    # has the "## Independent review" comment (needs gh)
#   bash .github/scripts/pr-gate.sh areas BASE HEAD  # which parts of the repo changed
#   bash .github/scripts/pr-gate.sh body             # PR description (reads $PR_BODY)
#   bash .github/scripts/pr-gate.sh tests BASE HEAD  # source changed => tests changed
#   bash .github/scripts/pr-gate.sh audit DIR BASE   # no NEW high/critical npm advisories in DIR
#   bash .github/scripts/pr-gate.sh secrets BASE HEAD
#   bash .github/scripts/pr-gate.sh sast BASE HEAD   # Semgrep, findings new since BASE only
#   bash .github/scripts/pr-gate.sh smoke            # the device/browser smoke flows hook alone
#
# Every failure says WHAT is wrong, WHY it matters and HOW to fix it.

set -uo pipefail

ROOT=$(git rev-parse --show-toplevel)
cd "$ROOT" || exit 2
FAILS=0
WARNS=0
SKIPPED=""
IN_CI=${GITHUB_ACTIONS:-false}

# ---------- output helpers ----------
summary() { [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$*" >> "$GITHUB_STEP_SUMMARY"; return 0; }

# fail "title" "what" "why" "how"
fail() {
  FAILS=$((FAILS + 1))
  if [ "$IN_CI" = true ]; then
    echo "::error title=$1::$2 — How to fix: $4"
  fi
  printf '\n\033[31m✗ %s\033[0m\n  What: %s\n  Why:  %s\n  Fix:  %s\n' "$1" "$2" "$3" "$4"
  summary "### ❌ $1" "- **What:** $2" "- **Why:** $3" "- **How to fix:** $4" ""
}
warn() {
  WARNS=$((WARNS + 1))
  [ "$IN_CI" = true ] && echo "::warning title=$1::$2"
  printf '\n\033[33m! %s\033[0m\n  %s\n' "$1" "$2"
  summary "### ⚠️ $1" "$2" ""
}
ok() { printf '\033[32m✓ %s\033[0m\n' "$1"; summary "- ✅ $1"; }
finish() {
  if [ "$FAILS" -gt 0 ]; then
    printf '\n\033[31m%d check(s) failed.\033[0m Rules: docs/engineering/PR-RULES.md\n' "$FAILS"
    exit 1
  fi
  exit 0
}

# AREAS_DIFF_FILTER: release-areas.sh passes ACDMR so that deleting a backend file still releases the backend.
changed_files() { git diff --name-only --diff-filter="${AREAS_DIFF_FILTER:-ACMR}" "$1...$2"; }

# ---------- areas ----------
cmd_areas() { areas_of "$(changed_files "$1" "$2")"; }
# Files no app builds, tests or ships never start a test job or a release (Actions minutes,
# 2026-12-09): Markdown, docs/, IDE and editor settings (.idea, .vscode, *.iml), .gitignore and
# .DS_Store. No app reads a .md file at build or run time (.mdx would still count).
no_build_path() {
  case "$1" in
    *.md|docs/*|.idea/*|*/.idea/*|*.iml|.vscode/*|*/.vscode/*|.gitignore|*/.gitignore|.DS_Store|*/.DS_Store) return 0 ;;
  esac
  return 1
}
# areas_of FILES — the areas a newline-separated list of changed paths belongs to.
areas_of() {
  # Plain variables, not an associative array: macOS ships bash 3.2.
  local files=$1 f line
  local backend=false web=false android=false ios=false desktop=false extension=false analytics=false ci=false
  while IFS= read -r f; do
    no_build_path "$f" && continue
    case "$f" in
      # The extension and the website bundle the Tibetan engine from these backend files
      # (shared/basic-check/tibetan-engine.js), and the basic check's script splitter and Harper lint
      # code (shared/basic-check/split.ts, harper-lints.ts re-export backend/src/utils/basic-check/).
      # Android runs them from shared/rules-bundle (built by tools/rules-bundle), so a change to them is
      # tested and built in all four areas. The bundle's test fixture is sampled from
      # benchmark/data/grammar/bo.jsonl, so a change there must rebuild it too ("Rules bundle out of date").
      backend/src/utils/tibetan/*|backend/src/utils/grammar-diff.ts|backend/src/utils/language.detector.ts|backend/src/utils/basic-check/*) backend=true; extension=true; web=true; android=true ;;
      backend/*) backend=true ;;
      Web/landing/*|netlify.toml) web=true ;;
      Android/*|tools/rules-bundle/*|benchmark/data/grammar/bo.jsonl) android=true ;;
      iOS/*) ios=true ;;
      Desktop/*) desktop=true ;;
      Extension/*) extension=true ;;
      # Staff analytics dashboard and its API contract (types only; no app or keyboard reads it).
      Analytics/*|shared/analytics-contract/*) analytics=true ;;
      # Browser-extension review fixtures: not keyboard fixtures, so Android and iOS are not rebuilt.
      shared/review-fixtures/*) extension=true ;;
      # The basic check's shared code and its contract: the extension and the website's instant check
      # bundle it (tests in Extension/tests/unit/ and Web/landing/src/), and tools/rules-bundle builds
      # Android's shared/rules-bundle and shared/rule-fixtures/tibetan-quick-check.json from it, so Android
      # runs the bundle check and its tests. No iOS code reads them yet.
      shared/basic-check/*|shared/rule-fixtures/*) extension=true; web=true; android=true ;;
      shared/*) android=true; ios=true ;;
      .github/*) ci=true ;;
    esac
  done <<< "$files"
  for line in "backend=$backend" "web=$web" "android=$android" "ios=$ios" "desktop=$desktop" "extension=$extension" "analytics=$analytics" "ci=$ci"; do
    echo "$line"
    [ -n "${GITHUB_OUTPUT:-}" ] && echo "$line" >> "$GITHUB_OUTPUT"
  done
  return 0
}

# ---------- PR description ----------
# Release model (2026-12-09): feature and fix PRs go into `develop` and run no CI at all; the only PR
# CI judges is the promotion PR develop -> main (or a hotfix/* PR into main). Its description is the
# release note: it must exist and, when it releases code, carry the two receipt lines below.
# The per-feature template sections (Why, Risk & rollback, Security & privacy, AI-authored) are not
# enforced here: `/pr-check` fills them in on the feature PRs, which nothing in CI reads
# (`merge-check` below is the check for those, run by whoever merges).
clean_body() { printf '%s' "$1" | tr -d '\r' | perl -0pe 's/<!--.*?-->//gs'; }
cmd_body() {
  local body
  # Drop HTML comments so placeholder hints don't count as content.
  body=$(clean_body "${PR_BODY:-}")
  if [ -z "$(printf '%s' "$body" | tr -d '[:space:]')" ]; then
    fail "PR description is empty" \
      "The pull request has no description." \
      "This is the release note: it says what ships to production, how it was tested and how to undo it." \
      "Edit the PR and describe what is released (the merged PRs), the risk and the rollback (see .github/pull_request_template.md)."
    return
  fi
  check_receipt "$body"
  [ "$FAILS" -eq 0 ] && ok "PR description present"
  return 0
}

# code_changed FILES — does this change need the gate and review lines? Yes for anything except the
# files no app builds or ships (no_build_path). It fails closed: a path that belongs to no area
# (Firestore rules, deploy scripts, maestro/, scanner allowlists, root files) counts as code, so
# "docs only" is decided by the short list of what docs are, not by what the areas happen to know.
# The files that define the review itself are Markdown, and count as well.
code_changed() {
  local f
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    case "$f" in .claude/*|docs/engineering/prompts/*|AGENTS.md|CLAUDE.md|CONTRIBUTING.md) return 0 ;; esac
    no_build_path "$f" || return 0
  done <<< "$1"
  return 1
}

# The two receipt lines. A PR that changes code (code_changed; docs alone need neither) must carry
# both in its description:
#   Local gate: PASS — <commit> — areas: … — <n> warning(s)             printed by `pr-gate.sh local`
#   Local review: PASS — <commit> — <n> finding(s) fixed, <m> open      written by the independent
#                                                                       review (/pr-check, PR-RULES §8)
# History: until 2026-12-11 only a Desktop change needed the gate line (CI tests the other areas on
# the release PR). Then ten AI-written PRs queued on develop with no independent review and no proof
# they had been tested together, so the release note now carries both lines for every code release:
# the gate line is the "everything on develop tested together" run (Desktop runs nowhere else), the
# review line is the review nothing else records.
# Both are statements by the author, like a signed-off checklist: CI can check that the line is there
# and which commit it names, not that the run or the review happened. A reviewer can ask for the output.
# Needs $BASE and $HEAD (set by pr-rules.yml); without them (a local `body` run) it is skipped.
# RECEIPT_STRICT=true (merge-check) fails a line that names another commit; the release note only
# warns, because a fix pushed after CI's findings would otherwise need the whole run twice.
# RECEIPT_FILES (merge-check) is the changed-file list from GitHub instead of git.
RECEIPT_RE='Local gate: PASS [^0-9a-f]*([0-9a-f]{7,40})'
REVIEW_RE='Local review: PASS [^0-9a-f]*([0-9a-f]{7,40})[^0-9a-f]+([0-9]+) finding\(s\) fixed, ([0-9]+) open'
NOT_RUN_RE='Local gate: PASS [^'$'\n'']*NOT run:([^'$'\n'']*)'
receipt_commit() { # NAME SHA HOW — is the line for the PR's head commit?
  case "$HEAD" in
    "$2"*) ok "$1 passed on the PR's head commit (${2:0:8})" ;;
    *) if [ "${RECEIPT_STRICT:-false}" = true ]; then
         fail "$1 result is for another commit" \
           "The pasted result is for ${2:0:8}, but the PR is now at ${HEAD:0:8}." \
           "Commits pushed after the run were never tested or reviewed, and nothing in CI checks a PR into develop." \
           "$3."
       else
         warn "$1 result is for an older commit" \
           "The pasted result is for ${2:0:8}, but the PR is now at ${HEAD:0:8}. $3, so reviewers know the latest push was covered."
       fi ;;
  esac
}
check_receipt() {
  local body=$1 files sha open
  [ -n "${BASE:-}" ] && [ -n "${HEAD:-}" ] || return 0
  if [ -n "${RECEIPT_FILES+set}" ]; then
    files=$RECEIPT_FILES
  # Every kind of change counts here, deletions too, and --no-renames lists a rename under both
  # names: moving code into docs/ is not a docs-only change.
  elif ! files=$(git diff --name-only --no-renames "$BASE...$HEAD" 2>&1); then
    fail "Could not list the changed files" "git diff $BASE...$HEAD failed: $(head -c 200 <<<"$files")" \
      "Without the list the check cannot tell a docs-only PR from a code change, so it does not guess." \
      "Fetch the full history (fetch-depth: 0) and run this again."
    return 0
  fi
  code_changed "$files" || return 0
  if [[ $body =~ $RECEIPT_RE ]]; then
    receipt_commit "Local gate" "${BASH_REMATCH[1]}" "Run 'bash .github/scripts/pr-gate.sh local' again and replace the line"
    # The line itself says what the run left out (iOS without Docker, GATE_SKIP_SEMGREP, no device).
    if [[ $body =~ $NOT_RUN_RE ]]; then
      warn "The local gate did NOT run:${BASH_REMATCH[1]//[^A-Za-z0-9 ,()-]/}" \
        "The description must say why, and the reviewer decides whether that is acceptable (PR-RULES §8)."
    fi
  else
    fail "No local gate result in the PR description" \
      "This PR changes code but the description has no 'Local gate: PASS — <commit>' line." \
      "The local gate is the only place the whole change is tested before it is merged (CI runs nothing for a PR into develop, and never tests Desktop)." \
      "Run 'bash .github/scripts/pr-gate.sh local' on the branch until it passes, then paste the 'Local gate: PASS — ...' line it prints into the description."
  fi
  if [[ $body =~ $REVIEW_RE ]]; then
    sha=${BASH_REMATCH[1]} open=${BASH_REMATCH[3]}
    receipt_commit "Local review" "$sha" "Have the new commits reviewed (/pr-check) and replace the line"
    if [ "$open" -gt 0 ]; then
      warn "Independent review left $open finding(s) open" \
        "The description must say, for each open finding, why it is not fixed (Critical and High are never left open; PR-RULES §1.4)."
    fi
  else
    fail "No independent review result in the PR description" \
      "This PR changes code but the description has no 'Local review: PASS — <commit> — <n> finding(s) fixed, <m> open' line." \
      "A review by the code's own author misses what the author missed; ten AI-written PRs once queued for release with no independent review." \
      "Run /pr-check (Claude), or have someone who did not write the code review the diff with docs/engineering/prompts/code-review.md and security-review.md; post the result as a PR comment starting '## Independent review' and add the line (PR-RULES §8)."
  fi
  return 0
}

# ---------- merge-check: is this PR ready for a human to merge? ----------
# A PR into develop runs no CI, so this is the machine check for it: whoever merges runs it first.
# It reads the PR from GitHub (gh) and fails unless, for a PR that changes code, the description
# carries both receipt lines for the PR's CURRENT head commit and the PR's newest comment that starts
# with "## Independent review" has, right under the heading, the line
#   Commit: <head commit> · … · Verdict: PASS        (or OK / OK WITH NOTES, at the end of the line)
# Only that line is read (HTML comments and blank lines dropped first): it starts with "Commit:" and
# the head commit, has the word "verdict" once, and ends with the verdict. A hash or a
# "Verdict: PASS" anywhere else (a table row, a quoted earlier round, a second verdict on the same
# line) does not count, and BLOCK, FIX BEFORE MERGE, CHANGES NEEDED, "PASS pending fixes" or no
# verdict do not pass.
# It proves the record exists, not that the review was good: read the comment.
# Run it from an up-to-date develop, not from the PR's own branch: a PR that edits this script would
# otherwise be judged by its own copy.
cmd_merge_check() {
  local pr=${1:-} json body files review second listed total
  [ -n "$pr" ] || { echo "usage: $0 merge-check PR_NUMBER"; exit 2; }
  if ! command -v gh >/dev/null || ! command -v jq >/dev/null; then
    fail "gh or jq not installed" "merge-check reads the pull request with the GitHub CLI and jq." "Without them the PR cannot be checked." "Install them (winget install GitHub.cli jqlang.jq / brew install gh jq) and run 'gh auth login'."
    return 0
  fi
  if ! json=$(gh pr view "$pr" --json body,headRefOid,files,changedFiles,comments 2>&1) || ! jq -e .headRefOid >/dev/null 2>&1 <<<"$json"; then
    fail "Could not read PR #$pr" "gh pr view failed: $(head -c 300 <<<"$json")" "An unread PR is an unchecked PR." "Check the number and 'gh auth status', then run this again."
    return 0
  fi
  HEAD=$(jq -r .headRefOid <<<"$json" | tr -d '\r') BASE=github
  files=$(jq -r '.files[].path' <<<"$json" | tr -d '\r')
  # gh lists at most 100 files. A longer PR is judged as code: the part that was not listed is unknown.
  listed=$(jq -r '.files | length' <<<"$json" | tr -d '\r') total=$(jq -r '.changedFiles // "unknown"' <<<"$json" | tr -d '\r')
  if [ "$listed" != "$total" ]; then
    echo "PR #$pr changes $total files and GitHub listed $listed: treating it as a code change."
    files="$files"$'\n'"(not every changed file was listed)"
  fi
  if ! code_changed "$files"; then
    ok "PR #$pr changes no code (docs only): no gate or review line needed"
    return 0
  fi
  body=$(clean_body "$(jq -r '.body // ""' <<<"$json")")
  RECEIPT_FILES=$files RECEIPT_STRICT=true check_receipt "$body"
  # The newest review comment decides, and the line under its heading names the commit and the verdict.
  review=$(jq -r '[.comments[].body | select(test("^\\s*## Independent review"))] | last // ""' <<<"$json")
  second=$(clean_body "$review" | grep -v '^[[:space:]]*$' | sed -n 2p)
  if [ -z "$review" ] || ! grep -Eq "^[^A-Za-z0-9]*Commit:[^A-Za-z0-9]*${HEAD:0:7}" <<<"$second"; then
    fail "No independent review comment for the head commit" \
      "The newest comment on PR #$pr that starts with '## Independent review' ${review:+is for another commit: it }does not have 'Commit: ${HEAD:0:7}…' on the line under the heading." \
      "The comment is the record of what the reviewers found; the line in the description only points at it." \
      "Run /pr-check on the branch (or review by hand with docs/engineering/prompts/code-review.md) and post the result with 'gh pr comment'. After a new push, review the new commits and post again."
  elif [ "$(grep -oi 'verdict' <<<"$second" | grep -c .)" != 1 ] ||
       ! grep -Eiq 'Verdict:[ *_`]*(PASS|OK|OK WITH NOTES)[ *_.`]*$' <<<"$second"; then
    fail "The independent review of the head commit does not say PASS" \
      "The 'Commit: ${HEAD:0:7}…' line of the newest '## Independent review' comment does not end with 'Verdict: PASS' (or OK): it says CHANGES NEEDED, BLOCK, FIX BEFORE MERGE, something else, or gives no verdict." \
      "The reviewers found something that must be fixed first; the PASS line in the description does not overrule them." \
      "Fix the findings, have the fix reviewed, and post the new review for the new head commit."
  else
    ok "The PR has an '## Independent review' comment for its head commit (${HEAD:0:8})"
  fi
  [ "$FAILS" -eq 0 ] && ok "PR #$pr: gate and independent review are recorded for ${HEAD:0:8}. A human may merge it."
  return 0
}

# ---------- tests touched ----------
cmd_tests() {
  local base=$1 head=$2 files diff
  files=$(changed_files "$base" "$head")
  diff=$(git diff -U0 "$base...$head" -- Desktop 2>/dev/null || true)
  check() { # area srcRegex testRegex extraTestCondition hint
    local area=$1 src=$2 tst=$3 extra=$4 hint=$5
    if grep -Eq "$src" <<<"$files"; then
      if grep -Eq "$tst" <<<"$files" || [ "$extra" = yes ]; then
        ok "$area: source changes come with test changes"
      elif [ "${NO_TESTS_LABEL:-false}" = true ]; then
        warn "$area: no test changes (label no-tests-needed)" "Make sure the PR's Testing section says why no test is needed."
      else
        fail "$area: code changed but no tests changed" \
          "Files under $area source changed, but no test file in $area was added or updated." \
          "Untested changes are how regressions reach production; main deploys on merge." \
          "$hint If a test really is impossible, add the 'no-tests-needed' label and explain why in the Testing section."
      fi
    fi
  }
  local rust_test=no
  # Here-string, not a pipe: see cmd_body. A large Rust diff used to lose its #[test] lines (PR #148).
  grep -Eq '^\+.*#\[(tokio::)?test\]' <<<"$diff" && rust_test=yes
  check backend '^backend/src/' '^backend/tests/' no "Add or update a Jest test in backend/tests/unit (route tests should cover 400/401/403, not only success)."
  check android '^Android/.*/src/main/.*\.(kt|java)$' '^Android/.*/src/(test|androidTest)/|^shared/keyboard-fixtures/' no "Add a JUnit/MockK test under app/src/test (keyboard engines: add a case to shared/keyboard-fixtures)."
  check ios '^iOS/Packages/.*/Sources/' '^iOS/Packages/.*/Tests/|^shared/keyboard-fixtures/' no "Add an XCTest in iOS/Packages/YiglyCore/Tests (keyboard engines: add a case to shared/keyboard-fixtures)."
  check extension '^Extension/(src|entrypoints)/' '^Extension/.*(/tests?/|\.test\.|\.spec\.)|^shared/review-fixtures/' no "Add a Vitest test in Extension/tests/unit (editor behaviour: add a Playwright case in Extension/tests/e2e)."
  check analytics '^Analytics/(src/|csp\.ts$|vite\.config\.ts$)' '^Analytics/.*\.test\.tsx?$' no "Add a Vitest test next to the code in Analytics/src (pure logic in src/lib, screens with Testing Library)."
  check desktop '^Desktop/(src|src-tauri/src)/' '^Desktop/.*(/tests?/|\.test\.|\.spec\.)' "$rust_test" "Add a #[test] next to the Rust code or a frontend test in Desktop/."
  return 0
}

# ---------- dependency audit (new advisories only) ----------
audit_set() { # dir -> lines "pkg:severity" for high/critical, prod deps only
  (cd "$1" && npm audit --package-lock-only --omit=dev --json 2>/dev/null) \
    | jq -r '.vulnerabilities // {} | to_entries[] | select(.value.severity=="high" or .value.severity=="critical") | "\(.key):\(.value.severity)"' \
    | sort -u
}
cmd_audit() {
  local dir=$1 base=$2 tmp new
  [ -f "$dir/package-lock.json" ] || { ok "$dir: no package-lock.json, audit skipped"; return 0; }
  command -v jq >/dev/null || { warn "jq not installed" "Install jq to run the dependency audit locally."; return 0; }
  tmp=$(mktemp -d)
  if git cat-file -e "$base:$dir/package-lock.json" 2>/dev/null; then
    git show "$base:$dir/package.json" > "$tmp/package.json"
    git show "$base:$dir/package-lock.json" > "$tmp/package-lock.json"
    audit_set "$tmp" > "$tmp/base.txt"
  else
    : > "$tmp/base.txt"
  fi
  audit_set "$dir" > "$tmp/head.txt"
  new=$(comm -13 "$tmp/base.txt" "$tmp/head.txt")
  rm -rf "$tmp"
  if [ -n "$new" ]; then
    fail "$dir: new high/critical dependency vulnerabilities" \
      "This PR adds: $(echo "$new" | tr '\n' ' ')" \
      "Known-vulnerable packages in production code are the easiest way in for an attacker." \
      "Run 'npm audit' in $dir, upgrade or replace the package (npm audit fix, without --force unless you test the major upgrade), or explain in Security & privacy why it is not reachable."
  else
    ok "$dir: no new high/critical npm advisories"
  fi
  return 0
}

# ---------- secrets ----------
cmd_secrets() {
  # GITLEAKS_BIN: another gitleaks than the one on PATH (the tests use it for a fake one).
  local base=$1 head=$2 gitleaks=${GITLEAKS_BIN:-gitleaks}
  if ! command -v "$gitleaks" >/dev/null 2>&1; then
    if [ "$IN_CI" = true ]; then
      fail "gitleaks missing" "The secret scanner is not installed on the runner." "Secrets must be scanned on every PR." "Fix the 'Install gitleaks' step in pr-gate.yml."
    else
      # A failure, not a warning (2026-12-11): CI scans only the release PR, long after a leaked key
      # was pushed to GitHub on the feature branch. One binary, no setup, so there is no opt-out.
      fail "gitleaks not installed" "The secret scan cannot run on this machine." \
        "Nothing else scans a branch before it is pushed, and a pushed secret must be treated as leaked." \
        "Install it (winget install gitleaks / brew install gitleaks), restart the shell (PATH) and run this again."
    fi
    return 0
  fi
  # `true` or a broken install in GITLEAKS_BIN must not count as a clean scan.
  if [[ ! $("$gitleaks" version 2>/dev/null) =~ ^v?[0-9]+\.[0-9]+ ]]; then
    fail "gitleaks does not answer" "'$gitleaks version' did not print a version number." \
      "A scanner that does not run finds nothing, which is not the same as a clean scan." \
      "Reinstall gitleaks (winget install gitleaks / brew install gitleaks), or unset GITLEAKS_BIN."
    return 0
  fi
  if "$gitleaks" git --no-banner --redact --verbose --log-opts="$base..$head" . ; then
    ok "No secrets in the new commits"
  else
    fail "Secret found in the commits of this PR" \
      "gitleaks found a credential-like value (redacted in the log above)." \
      "Anything pushed to GitHub must be treated as leaked, even after deleting it — history keeps it." \
      "1) Rotate/revoke the key now. 2) Remove it from the code (use env vars / GitHub secrets). 3) Rewrite the branch history so the value is gone. If it is a test fixture, add a narrow allowlist entry with a reason in .gitleaks.toml."
  fi
  return 0
}

# ---------- static security scan (Semgrep, new findings only) ----------
# The same scan as the "Static security scan" step of pr-gate.yml: same version, rule packs,
# severity and excludes (pr-gate-local.test.sh keeps the two in step), and only findings that are
# new since BASE (--baseline-commit: Semgrep scans the base in a temporary worktree of its own, so
# it needs no clean tree and touches no stash). CI keeps its own inline copy of the command because
# it runs main's copy of this script. Semgrep downloads the rule packs from semgrep.dev; no code
# leaves the machine (--metrics=off). Works natively on Windows (pip), no Docker.
# Local only: GATE_SKIP_SEMGREP=1 skips it, loudly, and the result line then says
# "NOT run: semgrep". It exists for a machine that is offline or cannot run Semgrep; CI still scans
# the release PR, so a finding is caught late rather than never.
SEMGREP_VERSION=1.183.0
SEMGREP_CONFIGS="p/default p/owasp-top-ten p/secrets p/typescript p/kotlin p/swift p/rust"
SEMGREP_EXCLUDES="node_modules *.min.js benchmark"
# Where Semgrep is looked for: $SEMGREP_BIN and nothing else when it is set; otherwise the venv the
# install hint below makes (~/.yigly-tools/semgrep, the pinned version, so nobody has to edit PATH
# on Windows), then PATH.
semgrep_bin() {
  local c
  if [ -n "${SEMGREP_BIN:-}" ]; then
    command -v "$SEMGREP_BIN" >/dev/null 2>&1 && echo "$SEMGREP_BIN"
    return
  fi
  for c in "$HOME/.yigly-tools/semgrep/Scripts/semgrep.exe" "$HOME/.yigly-tools/semgrep/bin/semgrep" semgrep; do
    command -v "$c" >/dev/null 2>&1 && { echo "$c"; return 0; }
  done
  return 1
}
cmd_sast() {
  local base=$1 bin have c code try args=()
  if [ "${GATE_SKIP_SEMGREP:-}" = 1 ] && [ "$IN_CI" != true ]; then
    warn "STATIC SECURITY SCAN SKIPPED (GATE_SKIP_SEMGREP=1)" \
      "Semgrep did NOT run. The result line below says 'NOT run: semgrep'; say why in the PR. CI scans the release PR, not this branch."
    SKIPPED="$SKIPPED semgrep"
    return 0
  fi
  if ! bin=$(semgrep_bin); then
    fail "Semgrep not installed" "The static security scan cannot run: no semgrep in ${SEMGREP_BIN:+SEMGREP_BIN ($SEMGREP_BIN), }~/.yigly-tools/semgrep or on PATH." \
      "CI runs Semgrep only on the release PR; this is the only scan of a branch before it merges into develop." \
      "Install the version CI uses into its own folder (the gate finds it there): 'python -m venv ~/.yigly-tools/semgrep' then '~/.yigly-tools/semgrep/Scripts/python -m pip install semgrep==$SEMGREP_VERSION' (macOS/Linux: bin/python). Or 'pip install semgrep==$SEMGREP_VERSION' with semgrep on PATH. Offline or unsupported machine: run with GATE_SKIP_SEMGREP=1 and say so in the PR."
    return 0
  fi
  have=$("$bin" --version 2>/dev/null | tr -d '\r' | tail -n 1)
  [ "$have" = "$SEMGREP_VERSION" ] || warn "Semgrep $have, CI uses $SEMGREP_VERSION" "Results can differ from CI. pip install semgrep==$SEMGREP_VERSION"
  for c in $SEMGREP_CONFIGS; do args+=(--config "$c"); done
  set -f; for c in $SEMGREP_EXCLUDES; do args+=(--exclude "$c"); done; set +f
  printf '\n\033[36m▶ static security scan (Semgrep %s, findings new since %s)\033[0m\n' "$have" "${base:0:8}"
  # Exit 0 = clean, 1 = findings, anything else = the scan did not run (most often the download of
  # the rule packs failed): try that once more before calling it a failure.
  # PYTHONUTF8: on Windows, Python otherwise reads and prints the Tibetan sources as cp1252 and stops.
  for try in 1 2; do
    PYTHONUTF8=1 PYTHONIOENCODING=utf-8 "$bin" scan --metrics=off --error --severity ERROR \
      --baseline-commit "$base" "${args[@]}" .
    code=$?
    [ "$code" -gt 1 ] && [ "$try" = 1 ] || break
    echo "Semgrep exited with $code (the scan did not run); trying once more."
  done
  case "$code" in
    0) ok "Static security scan: no new high-severity findings" ;;
    1) fail "New static-analysis security findings" \
         "Semgrep found new ERROR-severity issues in this branch (listed above)." \
         "These patterns (injection, unsafe crypto, hard-coded secrets, XSS) are common ways in." \
         "Fix the code at each location; a false positive gets '// nosemgrep: <rule-id> — <reason>' on that line (PR-RULES §10)." ;;
    *) fail "Static security scan did not run" \
         "Semgrep exited with $code twice without scanning (its message is above; usually semgrep.dev could not be reached for the rule packs)." \
         "A scan that did not run found nothing, which is not the same as a clean scan." \
         "Check the network and run this again. Offline or unsupported machine: GATE_SKIP_SEMGREP=1, and say so in the PR." ;;
  esac
  return 0
}

# What the local gate compares with. A promotion (branch develop) and a hotfix/* branch are judged
# against origin/main, which is what they merge into; any other branch (feature, fix, dependabot)
# merges into develop, so only its own changes count, not everything develop has not released yet.
# GATE_BASE=origin/x overrides.
gate_base() {
  [ -n "${GATE_BASE:-}" ] && { echo "$GATE_BASE"; return; }
  case "$(git branch --show-current 2>/dev/null)" in
    develop|hotfix/*) echo origin/main ;;
    *) if git rev-parse -q --verify origin/develop >/dev/null 2>&1; then echo origin/develop; else echo origin/main; fi ;;
  esac
}

# The line check_receipt looks for. Only on a pass, and only for committed
# code: a result for files that were never committed proves nothing about the PR.
print_receipt() {
  local areas
  if [ "$FAILS" -gt 0 ]; then return 0; fi
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    warn "No local gate result printed" "You have uncommitted changes to tracked files. Commit them and run this script again to get the line for the PR description."
    return 0
  fi
  areas=$(GITHUB_OUTPUT='' cmd_areas "$(git merge-base "$(gate_base)" HEAD)" HEAD | grep '=true$' | cut -d= -f1 | tr '\n' ' ')
  printf '\n\033[32mPaste this line under "## Testing" in the PR description:\033[0m\n'
  printf 'Local gate: PASS — %s — areas: %s— %d warning(s)%s\n' "$(git rev-parse HEAD)" "${areas:-none }" "$WARNS" "${SKIPPED:+ — NOT run:$SKIPPED}"
}

# ---------- local: every check for the changed areas ----------
run_step() { # title, command...
  local title=$1; shift
  printf '\n\033[36m▶ %s\033[0m\n' "$title"
  if "$@"; then ok "$title"; else
    fail "$title failed" "The command '$*' failed (output above)." "CI runs the same command; the PR cannot merge until it passes." "Fix the errors shown above and run this script again."
  fi
}
# HOOK — device and browser smoke flows (Maestro). Built in a separate PR: when maestro/run-smoke.sh
# exists the gate runs it for a change to an app with a screen. Contract for that script: exit 0 =
# flows passed; exit 77 = nothing to run them on (no emulator, device or browser), which is a
# warning and "NOT run: smoke" on the result line; any other exit code fails the gate.
# Until the script exists this only warns, so the result line's warning count shows the gap.
# `pr-gate.sh smoke` runs the hook alone, whatever changed.
smoke_hook() {
  local code
  if [ ! -f maestro/run-smoke.sh ]; then
    warn "No smoke flows yet (maestro/run-smoke.sh)" "The app's screens were not exercised on a device or browser. Check the changed flow by hand and say so under Testing."
    return 0
  fi
  printf '\n\033[36m▶ smoke flows (maestro/run-smoke.sh)\033[0m\n'
  bash maestro/run-smoke.sh; code=$?
  case "$code" in
    0) ok "smoke flows" ;;
    77) warn "Smoke flows NOT run: no emulator, device or browser" "Start one and run the gate again, or check the changed flow by hand and say so under Testing."
        SKIPPED="$SKIPPED smoke" ;;
    *) fail "smoke flows failed" "maestro/run-smoke.sh exited with $code (output above)." "A flow a user walks through is broken on a real screen." "Fix the flow or the code and run this script again." ;;
  esac
}
# Kept in step with the files in backend/tests/eval by pr-gate-local.test.sh.
BACKEND_OFFLINE_EVALS="tests/eval/benchmark.test.ts tests/eval/tibetan-rules-safety.test.ts"
cmd_local() {
  local ref base head
  ref=$(gate_base)
  git fetch -q origin "${ref#origin/}" || warn "git fetch failed" "Comparing against the last fetched $ref."
  base=$(git merge-base "$ref" HEAD); head=HEAD
  echo "Comparing with $ref"
  if [ -n "$(git status --porcelain)" ]; then
    warn "Uncommitted changes" "Only committed changes are compared with $ref; commit first so the result matches CI."
  fi
  eval "$(cmd_areas "$base" "$head" | sed 's/^/AREA_/')"
  echo "Changed areas: backend=$AREA_backend web=$AREA_web android=$AREA_android ios=$AREA_ios desktop=$AREA_desktop extension=$AREA_extension analytics=$AREA_analytics ci=$AREA_ci"

  cmd_secrets "$base" "$head"
  cmd_tests "$base" "$head"
  cmd_sast "$base" "$head"

  if [ "$AREA_ci" = true ]; then
    for t in .github/scripts/tests/*.test.sh; do
      run_step "ci: $(basename "$t" .test.sh) tests" bash "$t"
    done
  fi
  if [ "$AREA_backend" = true ]; then
    ( cd backend && npm ci --silent ) || fail "backend: npm ci failed" "Dependencies did not install." "Nothing else can be checked." "Check package.json/package-lock.json are in sync (npm install, commit the lockfile)."
    run_step "backend: typecheck" bash -c "cd backend && npm run typecheck"
    run_step "backend: lint" bash -c "cd backend && npm run lint"
    run_step "backend: unit tests" bash -c "cd backend && npm test -- --ci tests/unit"
    # The tests/eval suites that need no network, key or database: our own diff and Tibetan rule
    # code on the checked-in cases. The others there call live AI providers (english-chain.live,
    # honorific-eval, humanize-eval: billed, by hand only), rewrite a tracked report file
    # (tibetan-ground-truth), or cannot load (grammar-eval: its grammar-cases.json was never
    # committed, backend/.gitignore ignores *.json), so the gate never runs them.
    run_step "backend: offline eval suites" bash -c "cd backend && npm test -- --ci $BACKEND_OFFLINE_EVALS"
    cmd_audit backend "$base"
  fi
  if [ "$AREA_web" = true ]; then
    ( cd Web/landing && npm ci --silent ) || fail "web: npm ci failed" "Dependencies did not install." "Nothing else can be checked." "Sync package.json and package-lock.json."
    run_step "web: lint" bash -c "cd Web/landing && npm run lint"
    run_step "web: unit tests" bash -c "cd Web/landing && npm test"
    run_step "web: build" bash -c "cd Web/landing && ${WEB_BUILD_ENV:-NEXT_PUBLIC_FIREBASE_API_KEY=ci NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=ci.example NEXT_PUBLIC_FIREBASE_PROJECT_ID=ci NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=ci NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=0 NEXT_PUBLIC_FIREBASE_APP_ID=ci} npm run build"
    # On the build output: a link to a page that exists only in another PR passes lint, tests and build.
    run_step "web: internal links of the built site resolve" bash -c "cd Web/landing && node scripts/check-links.mjs"
    cmd_audit Web/landing "$base"
  fi
  if [ "$AREA_android" = true ]; then
    run_step "android: Tibetan rules bundle matches the TypeScript" bash -c "cd tools/rules-bundle && npm ci --silent --no-audit --no-fund && node build.mjs --check"
    run_step "android: unit tests + debug build" bash -c "cd Android/YiglyChecker && ./gradlew --no-daemon -q :app:testDebugUnitTest :app:assembleDebug"
  fi
  if [ "$AREA_ios" = true ]; then
    if command -v swift >/dev/null; then
      run_step "ios: YiglyCore swift test" bash -c "cd iOS/Packages/YiglyCore && swift test"
    elif command -v docker >/dev/null && timeout 10 docker info >/dev/null 2>&1; then
      # MSYS_NO_PATHCONV: in Git Bash on Windows, MSYS rewrites the container path in -w
      # (/src/... becomes C:/Program Files/Git/src/...) and docker fails; Linux and macOS ignore it.
      run_step "ios: YiglyCore swift test (docker)" env MSYS_NO_PATHCONV=1 docker run --rm -v "$ROOT:/src" -w /src/iOS/Packages/YiglyCore swift:6.0 swift test
    else
      warn "ios: swift not available" "Install Swift or start Docker to run YiglyCore tests locally. CI does not run them on pull requests, so they were NOT run: say so in the PR."
      SKIPPED="$SKIPPED ios"
    fi
  fi
  if [ "$AREA_desktop" = true ] && [ -d Desktop ]; then
    run_step "desktop: cargo test" bash -c "cd Desktop/src-tauri && cargo test"
    if [ -f Desktop/package.json ]; then
      ( cd Desktop && npm ci --silent ) && run_step "desktop: frontend tests" bash -c "cd Desktop && npm test --if-present"
      cmd_audit Desktop "$base"
    fi
  fi
  if [ "$AREA_extension" = true ] && [ -d Extension ]; then
    ( cd Extension && npm ci --silent ) || fail "extension: npm ci failed" "Dependencies did not install." "Nothing else can be checked." "Sync Extension/package.json and package-lock.json (npm install, commit the lockfile)."
    run_step "extension: typecheck" bash -c "cd Extension && npm run typecheck"
    run_step "extension: lint" bash -c "cd Extension && npm run lint"
    run_step "extension: unit tests" bash -c "cd Extension && npm test"
    run_step "extension: build" bash -c "cd Extension && NODE_ENV=production npm run build"
    run_step "extension: e2e (Playwright, bundled Chromium)" bash -c "cd Extension && npx playwright install chromium >/dev/null && npm run e2e"
    cmd_audit Extension "$base"
  fi

  if [ "$AREA_analytics" = true ] && [ -d Analytics ]; then
    ( cd Analytics && npm ci --silent ) || fail "analytics: npm ci failed" "Dependencies did not install." "Nothing else can be checked." "Sync Analytics/package.json and package-lock.json (npm install, commit the lockfile)."
    run_step "analytics: typecheck" bash -c "cd Analytics && npm run typecheck"
    run_step "analytics: lint" bash -c "cd Analytics && npm run lint"
    run_step "analytics: unit tests" bash -c "cd Analytics && npm test"
    run_step "analytics: build (sample data)" bash -c "cd Analytics && VITE_DATA_SOURCE=sample npm run build"
    cmd_audit Analytics "$base"
  fi

  case "$AREA_android$AREA_ios$AREA_web$AREA_desktop$AREA_extension" in *true*) smoke_hook ;; esac

  print_receipt
  printf '\n\033[36m▶ Next: independent review of your diff (the gate cannot do it)\033[0m\n'
  echo "  Claude: run /pr-check. It has reviewers that did not write the code read 'git diff $ref...HEAD' with"
  echo "  docs/engineering/prompts/code-review.md and security-review.md, posts '## Independent review (AI)' on the PR"
  echo "  and gives you the 'Local review: PASS — <commit> — <n> finding(s) fixed, <m> open' line for the description."
  echo "  Other AI or human: someone who did not write the code does the same by hand (PR-RULES §8)."
  echo "  Before merging: bash .github/scripts/pr-gate.sh merge-check <PR number>"
  finish
}

case "${1:-}" in
  areas)   cmd_areas "$2" "$3" ;;
  body)    cmd_body; finish ;;
  tests)   cmd_tests "$2" "$3"; finish ;;
  audit)   cmd_audit "$2" "$3"; finish ;;
  secrets) cmd_secrets "$2" "$3"; finish ;;
  sast)    cmd_sast "$2" "${3:-HEAD}"; finish ;;
  merge-check) cmd_merge_check "${2:-}"; finish ;;
  smoke)   smoke_hook; finish ;;
  local)   cmd_local ;;
  *) echo "usage: $0 {local|merge-check PR|areas BASE HEAD|body|tests BASE HEAD|audit DIR BASE|secrets BASE HEAD|sast BASE HEAD|smoke}"; exit 2 ;;
esac
