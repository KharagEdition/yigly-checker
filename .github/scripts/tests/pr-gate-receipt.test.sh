#!/usr/bin/env bash
# Tests for the local-gate receipt rule in `pr-gate.sh body`. CI tests every area of the release PR
# except Desktop, so only a PR that changes Desktop must carry the "Local gate: PASS — <commit>" line
# that `pr-gate.sh local` prints (2026-12-09). A throwaway git repository stands in for the PR.
# Run: bash .github/scripts/tests/pr-gate-receipt.test.sh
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
absent() { # NAME PATTERN OUTPUT — passes when no line of OUTPUT contains PATTERN
  if ! grep -qF -- "$2" <<<"$3"; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; printf '%s\n' "$3" | sed 's/^/       /'; fi
}

# new_repo DIR FILE — a repository with a base commit and one commit that adds FILE
new_repo() {
  mkdir -p "$1" && cd "$1" || exit 2
  git init -q . && git config user.email t@example.invalid && git config user.name test
  git config core.autocrlf false
  echo base > README.md && git add -A && git commit -qm base
  mkdir -p "$(dirname "$2")" && echo change > "$2" && git add -A && git commit -qm change
}
# body_with TESTING_TEXT — a complete PR description whose Testing section is TESTING_TEXT
body_with() {
  printf '## Why\nx\n## What changed\nx\n## Risk & rollback\nx\n## Testing\n%s\n## Security & privacy\nx\n## AI-authored\nno\n' "$1"
}
gate_body() { # DIR BODY
  (cd "$1" && GITHUB_ACTIONS=false PR_BODY="$2" BASE=$(git rev-list --max-parents=0 HEAD) HEAD=$(git rev-parse HEAD) \
    bash "$GATE" body 2>&1)
}

new_repo "$WORK/app" Desktop/src/a.ts
head=$(git -C "$WORK/app" rev-parse HEAD)
base=$(git -C "$WORK/app" rev-list --max-parents=0 HEAD)

out=$(gate_body "$WORK/app" "$(body_with 'Ran the tests.')")
result "a Desktop change without the local gate line fails" "No local gate result in the PR description" "$out"

out=$(gate_body "$WORK/app" "$(body_with "Local gate: PASS — $head — areas: extension — 0 warning(s)")")
result "the line for the head commit passes" "Local gate passed on the PR's head commit" "$out"
result "the line for the head commit completes the check" "PR description present" "$out"

out=$(gate_body "$WORK/app" "$(body_with "Local gate: PASS — ${head:0:12}")")
result "a short commit hash is accepted" "Local gate passed on the PR's head commit" "$out"

out=$(gate_body "$WORK/app" "$(body_with "Local gate: PASS — $base — areas: extension — 0 warning(s)")")
result "a line for an older commit warns" "Local gate result is for an older commit" "$out"
result "a line for an older commit does not block" "PR description present" "$out"

out=$(gate_body "$WORK/app" "$(body_with "<!-- Local gate: PASS — $head -->Ran it.")")
result "a line inside an HTML comment (the template hint) does not count" "No local gate result in the PR description" "$out"

# Areas CI tests itself need no line: asking for it meant installing every toolchain to repeat CI.
for file in Extension/src/a.ts Android/YiglyChecker/app/src/main/A.kt backend/src/a.ts Web/landing/src/a.ts iOS/a.swift Analytics/src/a.ts; do
  dir="$WORK/ci-tested/${file%%/*}"
  new_repo "$dir" "$file"
  out=$(gate_body "$dir" "$(body_with 'CI runs the tests.')")
  result "a ${file%%/*} change needs no local gate line (CI tests it)" "PR description present" "$out"
  absent "a ${file%%/*} change is not asked for the line" "No local gate result" "$out"
done

new_repo "$WORK/mixed" Extension/src/a.ts
(cd "$WORK/mixed" && mkdir -p Desktop/src && echo change > Desktop/src/b.ts && git add -A && git commit -qm desktop)
out=$(gate_body "$WORK/mixed" "$(body_with 'Ran the tests.')")
result "Desktop changed together with other areas still needs the line" "No local gate result in the PR description" "$out"

new_repo "$WORK/docs" docs/notes.md
out=$(gate_body "$WORK/docs" "$(body_with 'Docs only.')")
result "a docs-only PR needs no local gate line" "PR description present" "$out"
absent "a docs-only PR is not asked for the line" "No local gate result" "$out"

new_repo "$WORK/ci" .github/workflows/x.yml
out=$(gate_body "$WORK/ci" "$(body_with 'CI only.')")
result "a CI-only PR needs no local gate line (CI tests itself)" "PR description present" "$out"

# Without BASE/HEAD (someone running `pr-gate.sh body` by hand) the receipt is not checked.
out=$(cd "$WORK/app" && GITHUB_ACTIONS=false PR_BODY="$(body_with 'Ran it.')" bash "$GATE" body 2>&1)
result "without BASE and HEAD the receipt is not checked" "PR description present" "$out"

# The release note must exist: an empty description fails, whatever the diff is.
out=$(gate_body "$WORK/docs" "")
result "an empty description fails" "PR description is empty" "$out"
out=$(gate_body "$WORK/docs" "<!-- Why: -->")
result "a description that is only template comments fails" "PR description is empty" "$out"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
