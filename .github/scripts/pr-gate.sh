#!/usr/bin/env bash
# PR Gate — the checks every change must pass before it can merge into main.
# Rules and reasons: docs/engineering/PR-RULES.md
#
# Used by .github/workflows/pr-gate.yml and by people/agents locally:
#   bash .github/scripts/pr-gate.sh local            # every check for the areas you changed, against
#                                                    # origin/main; prints the "Local gate: PASS" line,
#                                                    # which a promotion PR (develop -> main) that
#                                                    # changes Desktop must carry (PR-RULES.md §8)
#   bash .github/scripts/pr-gate.sh areas BASE HEAD  # which parts of the repo changed
#   bash .github/scripts/pr-gate.sh body             # PR description (reads $PR_BODY)
#   bash .github/scripts/pr-gate.sh tests BASE HEAD  # source changed => tests changed
#   bash .github/scripts/pr-gate.sh audit DIR BASE   # no NEW high/critical npm advisories in DIR
#   bash .github/scripts/pr-gate.sh secrets BASE HEAD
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
cmd_areas() {
  # Plain variables, not an associative array: macOS ships bash 3.2.
  local base=$1 head=$2 files f line
  local backend=false web=false android=false ios=false desktop=false extension=false analytics=false ci=false
  files=$(changed_files "$base" "$head")
  while IFS= read -r f; do
    # Files no app builds, tests or ships never start a test job or a release (Actions minutes,
    # 2026-12-09): Markdown, docs/, IDE and editor settings (.idea, .vscode, *.iml), .gitignore and
    # .DS_Store. No app reads a .md file at build or run time (.mdx would still count).
    case "$f" in
      *.md|docs/*|.idea/*|*/.idea/*|*.iml|.vscode/*|*/.vscode/*|.gitignore|*/.gitignore|.DS_Store|*/.DS_Store) continue ;;
    esac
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
# release note: it must exist, and when Desktop changed it must carry the local-gate receipt below.
# The per-feature template sections (Why, Risk & rollback, Security & privacy, AI-authored) are no
# longer enforced here: `/pr-check` fills them in on the feature PRs, which nothing in CI reads.
cmd_body() {
  local body=${PR_BODY:-}
  # Drop HTML comments so placeholder hints don't count as content.
  body=$(printf '%s' "$body" | tr -d '\r' | perl -0pe 's/<!--.*?-->//gs')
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

# Local gate receipt. CI tests every area on the promotion PR except Desktop (a Windows runner bills
# double on the free plan), so only a PR that changes Desktop needs proof from the author's machine:
# the receipt line `pr-gate.sh local` prints on a pass, pasted into the description. Asking for it on
# every release meant installing every toolchain (Rust, NDK, Playwright) to repeat what CI was about
# to run (2026-12-09). It is trust-based, like a signed-off checklist: a reviewer can ask for the output.
# Needs $BASE and $HEAD (set by pr-rules.yml); without them (a local `body` run) it is skipped.
RECEIPT_RE='Local gate: PASS [^0-9a-f]*([0-9a-f]{7,40})'
check_receipt() {
  local body=$1 areas sha
  [ -n "${BASE:-}" ] && [ -n "${HEAD:-}" ] || return 0
  areas=$(GITHUB_OUTPUT='' cmd_areas "$BASE" "$HEAD")
  # Here-string, not a pipe: `grep -q` can close a pipe early, which pipefail reads as "no match".
  grep -qx 'desktop=true' <<<"$areas" || return 0
  if [[ ! $body =~ $RECEIPT_RE ]]; then
    fail "No local gate result in the PR description" \
      "This PR changes the Desktop app but the description has no 'Local gate: PASS — <commit>' line." \
      "CI covers every area except Desktop (Windows minutes bill double), so the local run is the only place Desktop is tested before release." \
      "Run 'bash .github/scripts/pr-gate.sh local' on develop until it passes, then paste the 'Local gate: PASS — ...' line it prints into the description."
    return 0
  fi
  sha=${BASH_REMATCH[1]}
  case "$HEAD" in
    "$sha"*) ok "Local gate passed on the PR's head commit (${sha:0:8})" ;;
    *) warn "Local gate result is for an older commit" \
         "The pasted result is for ${sha:0:8}, but the PR is now at ${HEAD:0:8}. Run 'bash .github/scripts/pr-gate.sh local' again and replace the line, so reviewers know the latest push was tested." ;;
  esac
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
  local base=$1 head=$2
  if ! command -v gitleaks >/dev/null; then
    if [ "$IN_CI" = true ]; then
      fail "gitleaks missing" "The secret scanner is not installed on the runner." "Secrets must be scanned on every PR." "Fix the 'Install gitleaks' step in pr-gate.yml."
    else
      warn "gitleaks not installed — secret scan skipped locally" "Install it (winget install gitleaks / brew install gitleaks) so you catch leaks before pushing; CI will scan anyway."
    fi
    return 0
  fi
  if gitleaks git --no-banner --redact --log-opts="$base..$head" . ; then
    ok "No secrets in the new commits"
  else
    fail "Secret found in the commits of this PR" \
      "gitleaks found a credential-like value (redacted in the log above)." \
      "Anything pushed to GitHub must be treated as leaked, even after deleting it — history keeps it." \
      "1) Rotate/revoke the key now. 2) Remove it from the code (use env vars / GitHub secrets). 3) Rewrite the branch history so the value is gone. If it is a test fixture, add a narrow allowlist entry with a reason in .gitleaks.toml."
  fi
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
    cmd_audit backend "$base"
  fi
  if [ "$AREA_web" = true ]; then
    ( cd Web/landing && npm ci --silent ) || fail "web: npm ci failed" "Dependencies did not install." "Nothing else can be checked." "Sync package.json and package-lock.json."
    run_step "web: lint" bash -c "cd Web/landing && npm run lint"
    run_step "web: build" bash -c "cd Web/landing && ${WEB_BUILD_ENV:-NEXT_PUBLIC_FIREBASE_API_KEY=ci NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=ci.example NEXT_PUBLIC_FIREBASE_PROJECT_ID=ci NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=ci NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=0 NEXT_PUBLIC_FIREBASE_APP_ID=ci} npm run build"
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

  print_receipt
  printf '\n\033[36m▶ Next: security review of your diff\033[0m\n'
  echo "  Claude: run /pr-check. Other AI or human: review 'git diff $ref...HEAD' with docs/engineering/prompts/security-review.md"
  echo "  and paste the verdict into the PR's 'Security & privacy' section."
  finish
}

case "${1:-}" in
  areas)   cmd_areas "$2" "$3" ;;
  body)    cmd_body; finish ;;
  tests)   cmd_tests "$2" "$3"; finish ;;
  audit)   cmd_audit "$2" "$3"; finish ;;
  secrets) cmd_secrets "$2" "$3"; finish ;;
  local)   cmd_local ;;
  *) echo "usage: $0 {local|areas BASE HEAD|body|tests BASE HEAD|audit DIR BASE|secrets BASE HEAD}"; exit 2 ;;
esac
