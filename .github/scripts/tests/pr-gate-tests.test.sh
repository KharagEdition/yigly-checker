#!/usr/bin/env bash
# Tests for `pr-gate.sh tests` (the "source changes come with test changes" rule) on large diffs.
# Bug (seen on PR #148): `printf "$big" | grep -q` under `set -o pipefail`. grep -q exits at the
# first match, printf then dies of SIGPIPE (status 141), so the pipeline counts as "no match" and a
# real source or test change is missed. A throwaway git repository stands in for the PR.
# Run: bash .github/scripts/tests/pr-gate-tests.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
GATE="$HERE/../pr-gate.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

PASS=0 FAILN=0
result() { # NAME PATTERN OUTPUT — passes when OUTPUT has a line containing PATTERN
  if grep -qF -- "$2" <<<"$3"; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; printf '%s\n' "$3" | sed 's/^/       /'; fi
}

# new_repo DIR — a repository with one base commit; prints nothing
new_repo() {
  mkdir -p "$1" && cd "$1" || exit 2
  git init -q . && git config user.email t@example.invalid && git config user.name test
  git config core.autocrlf false
  mkdir -p Desktop/src-tauri/src && echo 'fn main() {}' > Desktop/src-tauri/src/main.rs
  git add -A && git commit -qm base
}
gate_tests() { (cd "$1" && GITHUB_ACTIONS=false bash "$GATE" tests "$(git rev-list --max-parents=0 HEAD)" HEAD 2>&1); }

# 1. Rust source change whose #[test] sits at the top of a ~2 MB diff (the PR #148 case).
new_repo "$WORK/rust"
{
  echo '#[test]'
  echo 'fn adds() { assert_eq!(1 + 1, 2); }'
  awk 'BEGIN { for (i = 0; i < 40000; i++) printf "pub const C%d: &str = \"padding padding padding\";\n", i }'
} >> Desktop/src-tauri/src/main.rs
git add -A && git commit -qm "big rust change with a test"
out=$(gate_tests "$WORK/rust")
result "a #[test] early in a large Rust diff counts as a test change" "desktop: source changes come with test changes" "$out"

# 2. Many changed files with the source file listed first: the source check must still see it,
#    and a test file listed after thousands of other files must still count.
new_repo "$WORK/files"
mkdir -p Desktop/src Desktop/zassets Desktop/zz
echo 'export const a = 1;' > Desktop/src/a.ts
i=0
while [ $i -lt 3000 ]; do echo "$i" > "Desktop/zassets/generated-asset-file-number-$i.txt"; i=$((i + 1)); done
echo 'test("a", () => {});' > Desktop/zz/a.test.ts
git add -A && git commit -qm "many files"
out=$(gate_tests "$WORK/files")
result "a source file at the top of a long file list is still seen, with the test file at the end" \
  "desktop: source changes come with test changes" "$out"

# 3. Control: a large source change with no test still fails the rule (the fix must not hide that).
new_repo "$WORK/notest"
awk 'BEGIN { for (i = 0; i < 40000; i++) printf "pub const C%d: &str = \"padding padding padding\";\n", i }' \
  >> Desktop/src-tauri/src/main.rs
git add -A && git commit -qm "big rust change without a test"
out=$(gate_tests "$WORK/notest")
result "a large source change without a test still fails the rule" "desktop: code changed but no tests changed" "$out"

# 4. Browser extension area (Extension/, shared/review-fixtures/, shared/basic-check/, shared/rule-fixtures/);
#    shared/basic-check/, shared/rule-fixtures/ and the Tibetan engine also mark the web area, and
#    Android (tools/rules-bundle builds the device rules and their fixture from them).
gate_areas() { (cd "$1" && GITHUB_ACTIONS=false GITHUB_OUTPUT= bash "$GATE" areas "$(git rev-list --max-parents=0 HEAD)" HEAD 2>&1); }
new_repo "$WORK/ext"
mkdir -p Extension/src/core && echo 'export const a = 1;' > Extension/src/core/a.ts
git add -A && git commit -qm "extension source without a test"
out=$(gate_areas "$WORK/ext")
result "an Extension/ change marks the extension area" "extension=true" "$out"
result "an Extension/ change does not mark Android" "android=false" "$out"
out=$(gate_tests "$WORK/ext")
result "extension source without a test fails the rule" "extension: code changed but no tests changed" "$out"
mkdir -p Extension/tests/unit && echo 'test("a", () => {});' > Extension/tests/unit/a.test.ts
git add -A && git commit -qm "add the test"
out=$(gate_tests "$WORK/ext")
result "extension source with a unit test passes the rule" "extension: source changes come with test changes" "$out"

new_repo "$WORK/engine"
mkdir -p backend/src/utils/tibetan backend/src/modules && echo 'export const r = 1;' > backend/src/utils/tibetan/engine.ts
git add -A && git commit -qm "tibetan engine change"
out=$(gate_areas "$WORK/engine")
result "a Tibetan engine change marks the backend area" "backend=true" "$out"
result "a Tibetan engine change marks the extension area (it ships there too)" "extension=true" "$out"
result "a Tibetan engine change marks the web area (the instant check ships it)" "web=true" "$out"
result "a Tibetan engine change marks the Android area (its rules bundle)" "android=true" "$out"
echo 'export const m = 1;' > backend/src/modules/m.ts
git add -A && git commit -qm "other backend change"
out=$(cd "$WORK/engine" && GITHUB_ACTIONS=false GITHUB_OUTPUT= bash "$GATE" areas HEAD~1 HEAD 2>&1)
result "another backend change does not mark the extension area" "extension=false" "$out"
result "another backend change does not mark the web area" "web=false" "$out"
result "another backend change does not mark the Android area" "android=false" "$out"

new_repo "$WORK/basic-backend"
mkdir -p backend/src/utils/basic-check && echo 'export const s = 1;' > backend/src/utils/basic-check/split.ts
git add -A && git commit -qm "basic check code in the backend"
out=$(gate_areas "$WORK/basic-backend")
result "backend/src/utils/basic-check marks the backend area" "backend=true" "$out"
result "backend/src/utils/basic-check marks the extension area (shared/basic-check re-exports it)" "extension=true" "$out"
result "backend/src/utils/basic-check marks the web area (the instant check bundles it)" "web=true" "$out"

new_repo "$WORK/fixtures"
mkdir -p shared/review-fixtures && echo '[]' > shared/review-fixtures/offsets.json
git add -A && git commit -qm "review fixtures"
out=$(gate_areas "$WORK/fixtures")
result "review fixtures mark the extension area" "extension=true" "$out"
result "review fixtures do not rebuild Android" "android=false" "$out"
result "review fixtures do not rebuild iOS" "ios=false" "$out"

for f in shared/basic-check/split.ts shared/basic-check/tibetan.ts shared/rule-fixtures/script-split.json shared/rule-fixtures/tibetan-quick-check.json; do
  new_repo "$WORK/split-$(basename "$f")"
  mkdir -p "$(dirname "$f")" && echo '{}' > "$f"
  git add -A && git commit -qm "basic check shared file"
  out=$(gate_areas "$WORK/split-$(basename "$f")")
  result "$f marks the extension area" "extension=true" "$out"
  result "$f marks the web area (the website's instant check uses it)" "web=true" "$out"
  result "$f rebuilds Android (tools/rules-bundle builds the device rules from it)" "android=true" "$out"
  result "$f does not rebuild iOS" "ios=false" "$out"
done

new_repo "$WORK/keyboard"
mkdir -p shared/keyboard-fixtures && echo '[]' > shared/keyboard-fixtures/a.json
git add -A && git commit -qm "keyboard fixtures"
out=$(gate_areas "$WORK/keyboard")
result "keyboard fixtures still rebuild Android" "android=true" "$out"
result "keyboard fixtures do not mark the extension" "extension=false" "$out"
result "keyboard fixtures do not mark the web" "web=false" "$out"

new_repo "$WORK/benchmark"
mkdir -p benchmark/data/grammar && echo '{}' > benchmark/data/grammar/bo.jsonl
git add -A && git commit -qm "Tibetan benchmark data"
out=$(gate_areas "$WORK/benchmark")
result "the Tibetan benchmark data marks Android (the rules bundle's fixture is sampled from it)" "android=true" "$out"
echo '{}' > benchmark/data/grammar/en.jsonl
git add -A && git commit -qm "English benchmark data"
out=$(cd "$WORK/benchmark" && GITHUB_ACTIONS=false GITHUB_OUTPUT= bash "$GATE" areas HEAD~1 HEAD 2>&1)
result "the English benchmark data does not mark Android" "android=false" "$out"

# 5. Staff analytics dashboard (Analytics/) and its contract (shared/analytics-contract/): their own
#    area, so the contract no longer rebuilds Android and iOS (the shared/* rule).
new_repo "$WORK/analytics"
mkdir -p Analytics/src/lib && echo 'export const a = 1;' > Analytics/src/lib/a.ts
git add -A && git commit -qm "dashboard source without a test"
out=$(gate_areas "$WORK/analytics")
result "an Analytics/ change marks the analytics area" "analytics=true" "$out"
result "an Analytics/ change does not mark the web" "web=false" "$out"
out=$(gate_tests "$WORK/analytics")
result "dashboard source without a test fails the rule" "analytics: code changed but no tests changed" "$out"
echo 'test("a", () => {});' > Analytics/src/lib/a.test.ts
git add -A && git commit -qm "add the test"
out=$(gate_tests "$WORK/analytics")
result "dashboard source with a Vitest test passes the rule" "analytics: source changes come with test changes" "$out"
mkdir -p shared/analytics-contract && echo 'export type A = 1;' > shared/analytics-contract/index.ts
git add -A && git commit -qm "contract"
out=$(cd "$WORK/analytics" && GITHUB_ACTIONS=false GITHUB_OUTPUT= bash "$GATE" areas HEAD~1 HEAD 2>&1)
result "the analytics contract marks the analytics area" "analytics=true" "$out"
result "the analytics contract does not rebuild Android" "android=false" "$out"
result "the analytics contract does not rebuild iOS" "ios=false" "$out"

# 5. Files no app builds or ships start no test job (Actions minutes, 2026-12-09): Markdown, docs/,
#    IDE and editor settings, .gitignore. A source file next to them still counts.
new_repo "$WORK/noise"
mkdir -p Android/YiglyChecker/.idea Extension/.vscode Web/landing docs backend .github shared
echo '<project/>' > Android/YiglyChecker/.idea/misc.xml
echo '<module/>' > Android/YiglyChecker/app.iml
echo '{}' > Extension/.vscode/settings.json
echo 'node_modules' > Web/landing/.gitignore
echo '# notes' > docs/notes.md
echo '# backend' > backend/README.md
echo '# CI' > .github/README.md
echo '# shared' > shared/README.md
git add -A && git commit -qm "IDE settings, docs and Markdown only"
out=$(gate_areas "$WORK/noise")
for a in backend web android ios desktop extension analytics ci; do
  result "IDE settings, docs and Markdown do not mark $a" "$a=false" "$out"
done
mkdir -p Android/YiglyChecker/app/src/main && echo 'class A' > Android/YiglyChecker/app/src/main/A.kt
echo '<project v="2"/>' > Android/YiglyChecker/.idea/misc.xml
git add -A && git commit -qm "source next to IDE settings"
out=$(cd "$WORK/noise" && GITHUB_ACTIONS=false GITHUB_OUTPUT= bash "$GATE" areas HEAD~1 HEAD 2>&1)
result "a source file next to IDE settings still marks its area" "android=true" "$out"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
