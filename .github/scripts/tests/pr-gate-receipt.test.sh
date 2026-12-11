#!/usr/bin/env bash
# Tests for the two receipt lines in `pr-gate.sh body` (the release note) and `pr-gate.sh merge-check`
# (a PR into develop, which runs no CI). A PR that changes app or CI code must carry
#   Local gate: PASS — <commit> …                                   printed by `pr-gate.sh local`
#   Local review: PASS — <commit> — <n> finding(s) fixed, <m> open   written by the independent review
# Until 2026-12-11 only a Desktop change needed the gate line and there was no review line.
# A throwaway git repository stands in for the PR.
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
exits() { # NAME WANT GOT — passes when the exit code is exactly WANT
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1 (exit code $3, expected $2)"; fi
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
NL=$'\n'

new_repo "$WORK/app" Desktop/src/a.ts
head=$(git -C "$WORK/app" rev-parse HEAD)
base=$(git -C "$WORK/app" rev-list --max-parents=0 HEAD)
gate_line="Local gate: PASS — $head — areas: desktop — 0 warning(s)"
review_line="Local review: PASS — $head — 2 finding(s) fixed, 0 open"

out=$(gate_body "$WORK/app" "$(body_with 'Ran the tests.')")
result "a Desktop change without the local gate line fails" "No local gate result in the PR description" "$out"
result "a Desktop change without the review line fails" "No independent review result in the PR description" "$out"

out=$(gate_body "$WORK/app" "$(body_with "$gate_line$NL$review_line")")
result "the line for the head commit passes" "Local gate passed on the PR's head commit" "$out"
result "the review line for the head commit passes" "Local review passed on the PR's head commit" "$out"
result "the lines for the head commit complete the check" "PR description present" "$out"
absent "the lines for the head commit: nothing fails" "✗" "$out"
absent "the lines for the head commit: nothing warns" "! " "$out"

out=$(gate_body "$WORK/app" "$(body_with "Local gate: PASS — ${head:0:12}${NL}Local review: PASS — ${head:0:12} — 0 finding(s) fixed, 0 open")")
result "a short commit hash is accepted" "Local gate passed on the PR's head commit" "$out"
result "a short commit hash is accepted in the review line" "Local review passed on the PR's head commit" "$out"

out=$(gate_body "$WORK/app" "$(body_with "Local gate: PASS — $base — areas: extension — 0 warning(s)$NL$review_line")")
result "a line for an older commit warns" "Local gate result is for an older commit" "$out"
result "a line for an older commit does not block" "PR description present" "$out"

out=$(gate_body "$WORK/app" "$(body_with "<!-- $gate_line -->Ran it.$NL$review_line")")
result "a line inside an HTML comment (the template hint) does not count" "No local gate result in the PR description" "$out"

# The independent review line (2026-12-11): the gate line alone is no longer enough.
out=$(gate_body "$WORK/app" "$(body_with "$gate_line")")
result "the gate line without the review line fails" "No independent review result in the PR description" "$out"
absent "the gate line without the review line does not complete the check" "PR description present" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$review_line")")
result "the review line without the gate line fails" "No local gate result in the PR description" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$gate_line${NL}Local review: PASS — $base — 1 finding(s) fixed, 0 open")")
result "a review line for an older commit warns" "Local review result is for an older commit" "$out"
result "a review line for an older commit does not block the release note" "PR description present" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$gate_line${NL}Local review: PASS — $head — 3 finding(s) fixed, 2 open")")
result "open findings are pointed out" "Independent review left 2 finding(s) open" "$out"
result "open findings do not block (the note must explain them)" "PR description present" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$gate_line${NL}Local review: FAIL — $head — 0 finding(s) fixed, 1 open")")
result "a review line that says FAIL does not count" "No independent review result in the PR description" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$gate_line${NL}Local review: PASS — $head")")
result "a review line without the finding counts does not count" "No independent review result in the PR description" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$gate_line$NL<!-- $review_line -->")")
result "a review line inside an HTML comment does not count" "No independent review result in the PR description" "$out"

# What the run left out is on the gate line itself; the check repeats it so the reviewer sees it.
out=$(gate_body "$WORK/app" "$(body_with "$gate_line — NOT run: semgrep ios$NL$review_line")")
result "a gate line that says NOT run is pointed out" "The local gate did NOT run: semgrep ios" "$out"
result "a gate line that says NOT run does not block (the reviewer decides)" "PR description present" "$out"
out=$(gate_body "$WORK/app" "$(body_with "$gate_line$NL$review_line${NL}Maestro flows were NOT run: no device.")")
absent "NOT run on another line is not read as part of the gate line" "The local gate did NOT run" "$out"

# Every area with code needs both lines (2026-12-11; before, only Desktop needed the gate line, because
# CI tests the other areas): the release note's gate line is the run that tests everything queued on
# develop together, and the review line is the only record of an independent review.
for file in Extension/src/a.ts Android/YiglyChecker/app/src/main/A.kt backend/src/a.ts Web/landing/src/a.ts iOS/a.swift Analytics/src/a.ts .github/workflows/x.yml; do
  dir="$WORK/areas/${file%%/*}"
  new_repo "$dir" "$file"
  h=$(git -C "$dir" rev-parse HEAD)
  out=$(gate_body "$dir" "$(body_with 'CI runs the tests.')")
  result "a ${file%%/*} change needs the local gate line" "No local gate result in the PR description" "$out"
  result "a ${file%%/*} change needs the review line" "No independent review result in the PR description" "$out"
  out=$(gate_body "$dir" "$(body_with "Local gate: PASS — $h — areas: x — 0 warning(s)${NL}Local review: PASS — $h — 0 finding(s) fixed, 0 open")")
  result "a ${file%%/*} change with both lines passes" "PR description present" "$out"
done

new_repo "$WORK/mixed" Extension/src/a.ts
(cd "$WORK/mixed" && mkdir -p Desktop/src && echo change > Desktop/src/b.ts && git add -A && git commit -qm desktop)
out=$(gate_body "$WORK/mixed" "$(body_with 'Ran the tests.')")
result "Desktop changed together with other areas still needs the line" "No local gate result in the PR description" "$out"

new_repo "$WORK/docs" docs/notes.md
out=$(gate_body "$WORK/docs" "$(body_with 'Docs only.')")
result "a docs-only PR needs no local gate line" "PR description present" "$out"
absent "a docs-only PR is not asked for the line" "No local gate result" "$out"
absent "a docs-only PR is not asked for the review line" "No independent review result" "$out"

# Fail closed: "docs only" is decided by what docs are, not by which areas exist. A path no area
# knows (Firestore rules, deploy scripts, the smoke script, scanner allowlists, root files) and the
# files that define the review itself (Markdown, but rules) need both lines.
for file in firebase/firestore.rules scripts/deploy-local/deploy-web.ps1 maestro/run-smoke.sh .gitleaks.toml .semgrepignore package.json \
            .claude/skills/pr-check/SKILL.md docs/engineering/prompts/code-review.md AGENTS.md CLAUDE.md; do
  dir="$WORK/other/$(tr -c 'A-Za-z0-9\n' '_' <<<"$file")"
  new_repo "$dir" "$file"
  out=$(gate_body "$dir" "$(body_with 'Nothing to test.')")
  result "a change to $file needs the local gate line" "No local gate result in the PR description" "$out"
  result "a change to $file needs the review line" "No independent review result in the PR description" "$out"
done
for file in README.md docs/engineering/PR-RULES.md Android/YiglyChecker/.idea/misc.xml Web/landing/.gitignore; do
  dir="$WORK/nobuild/$(tr -c 'A-Za-z0-9\n' '_' <<<"$file")"
  new_repo "$dir" "$file"
  out=$(gate_body "$dir" "$(body_with 'Nothing to test.')")
  result "a change to $file alone needs neither line" "PR description present" "$out"
done
# Removing code is a change too, and so is moving it into docs/.
new_repo "$WORK/deleted" backend/src/a.ts
(cd "$WORK/deleted" && git rm -q backend/src/a.ts && git commit -qm delete)
out=$(cd "$WORK/deleted" && GITHUB_ACTIONS=false PR_BODY="$(body_with 'Removed it.')" BASE=$(git rev-parse HEAD~1) HEAD=$(git rev-parse HEAD) bash "$GATE" body 2>&1)
result "a PR that only deletes code needs the local gate line" "No local gate result in the PR description" "$out"
new_repo "$WORK/renamed" backend/src/a.ts
(cd "$WORK/renamed" && mkdir -p docs && git mv backend/src/a.ts docs/a.md && git commit -qm rename)
out=$(cd "$WORK/renamed" && GITHUB_ACTIONS=false PR_BODY="$(body_with 'Docs only.')" BASE=$(git rev-parse HEAD~1) HEAD=$(git rev-parse HEAD) bash "$GATE" body 2>&1)
result "a PR that renames code into docs/ needs the local gate line" "No local gate result in the PR description" "$out"
# A diff that cannot be read is not a docs-only PR.
out=$(cd "$WORK/docs" && GITHUB_ACTIONS=false PR_BODY="$(body_with 'Docs only.')" BASE=0000000000000000000000000000000000000001 HEAD=$(git rev-parse HEAD) bash "$GATE" body 2>&1)
result "an unreadable diff fails instead of passing as docs-only" "Could not list the changed files" "$out"
absent "an unreadable diff does not complete the check" "PR description present" "$out"

# Without BASE/HEAD (someone running `pr-gate.sh body` by hand) the receipt is not checked. CI sets BASE and HEAD
# for every job, so clear them here or this case is never really tested there.
out=$(cd "$WORK/app" && env -u BASE -u HEAD GITHUB_ACTIONS=false PR_BODY="$(body_with 'Ran it.')" bash "$GATE" body 2>&1)
result "without BASE and HEAD the receipt is not checked" "PR description present" "$out"

# The release note must exist: an empty description fails, whatever the diff is.
out=$(gate_body "$WORK/docs" "")
result "an empty description fails" "PR description is empty" "$out"
out=$(gate_body "$WORK/docs" "<!-- Why: -->")
result "a description that is only template comments fails" "PR description is empty" "$out"

# ---------- merge-check: the check for a PR into develop, which runs no CI ----------
# A fake `gh` prints the JSON that `gh pr view --json body,headRefOid,files,comments` would.
if ! command -v jq >/dev/null; then
  echo "FAIL - jq is needed for the merge-check tests (winget install jqlang.jq / apt install jq)"; FAILN=$((FAILN+1))
else
  mkdir -p "$WORK/bin"
  printf '#!/usr/bin/env bash\n[ -n "${FAKE_PR_JSON:-}" ] || { echo "no pull requests found" >&2; exit 1; }\ncat "$FAKE_PR_JSON"\n' > "$WORK/bin/gh"
  chmod +x "$WORK/bin/gh"
  sha=0123456789abcdef0123456789abcdef01234567
  old=fedcba9876543210fedcba9876543210fedcba98
  pr_json() { # BODY FILE COMMENT... — writes $WORK/pr.json; TOTAL_FILES = the PR's real file count
    local body=$1 file=$2 comments='[]' c
    shift 2
    for c in "$@"; do comments=$(jq -c --arg b "$c" '. + [{body: $b}]' <<<"$comments"); done
    jq -n --arg body "$body" --arg sha "$sha" --arg file "$file" --argjson comments "$comments" --argjson total "${TOTAL_FILES:-1}" \
      '{body: $body, headRefOid: $sha, files: [{path: $file}], changedFiles: $total, comments: $comments}' > "$WORK/pr.json"
  }
  merge_check() { (cd "$WORK/app" && GITHUB_ACTIONS=false FAKE_PR_JSON="${1-$WORK/pr.json}" PATH="$WORK/bin:$PATH" bash "$GATE" merge-check 7 2>&1); }
  both="Local gate: PASS — $sha — areas: backend — 0 warning(s)${NL}Local review: PASS — $sha — 1 finding(s) fixed, 0 open"
  comment="## Independent review (AI)${NL}Commit: $sha · Base: develop · Verdict: PASS"
  review_of() { printf '## Independent review (AI)\nCommit: %s · Base: develop · Verdict: %s\n' "$1" "$2"; } # SHA VERDICT

  pr_json "$(body_with "$both")" backend/src/a.ts "Looks good to me" "$comment"
  out=$(merge_check); code=$?
  result "merge-check: both lines and the review comment for the head commit pass" "A human may merge it" "$out"
  exits "merge-check: a pass exits 0" 0 "$code"

  pr_json "$(body_with "$both")" backend/src/a.ts "Looks good to me"
  out=$(merge_check); code=$?
  result "merge-check: no review comment fails" "No independent review comment for the head commit" "$out"
  exits "merge-check: a failure exits 1" 1 "$code"
  absent "merge-check: without the comment the PR is not ready" "A human may merge it" "$out"

  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $old · Verdict: PASS"
  out=$(merge_check)
  result "merge-check: a review comment for an older commit fails" "No independent review comment for the head commit" "$out"

  pr_json "$(body_with "$both")" backend/src/a.ts "I will post the ## Independent review (AI) for $sha later"
  out=$(merge_check)
  result "merge-check: the heading must start the comment" "No independent review comment for the head commit" "$out"

  pr_json "$(body_with "$both")" backend/src/a.ts "${NL}## Independent review (human)${NL}Commit: ${sha:0:10} · Verdict: OK WITH NOTES${NL}Read every line. Nothing serious found."
  out=$(merge_check)
  result "merge-check: a human review comment counts (prompt wording: OK WITH NOTES)" "A human may merge it" "$out"

  pr_json "$(body_with "Local gate: PASS — $old — areas: backend — 0 warning(s)${NL}Local review: PASS — $sha — 0 finding(s) fixed, 0 open")" backend/src/a.ts "$comment"
  out=$(merge_check)
  result "merge-check: a gate line for another commit fails (the release note only warns)" "Local gate result is for another commit" "$out"
  absent "merge-check: with a stale gate line the PR is not ready" "A human may merge it" "$out"

  pr_json "$(body_with "Local gate: PASS — $sha — areas: backend — 0 warning(s)${NL}Local review: PASS — $old — 0 finding(s) fixed, 0 open")" backend/src/a.ts "$comment"
  out=$(merge_check)
  result "merge-check: a review line for another commit fails" "Local review result is for another commit" "$out"

  pr_json "$(body_with 'Ran the tests.')" backend/src/a.ts "$comment"
  out=$(merge_check)
  result "merge-check: no gate line fails" "No local gate result in the PR description" "$out"
  result "merge-check: no review line fails" "No independent review result in the PR description" "$out"

  pr_json "$(body_with 'Docs only.')" docs/notes.md
  out=$(merge_check); code=$?
  result "merge-check: a docs-only PR needs neither line nor comment" "no gate or review line needed" "$out"
  exits "merge-check: a docs-only PR exits 0" 0 "$code"

  # gh lists at most 100 files: a PR with more is judged as code, whatever the listed ones are.
  TOTAL_FILES=101 pr_json "$(body_with 'Docs only.')" docs/notes.md
  out=$(merge_check); code=$?
  absent "merge-check: a PR with files GitHub did not list is not called docs-only" "no gate or review line needed" "$out"
  result "merge-check: a PR with files GitHub did not list needs the lines" "No local gate result in the PR description" "$out"
  exits "merge-check: a PR with files GitHub did not list exits 1" 1 "$code"

  # Fail closed for paths no area knows, and for the files that define the review.
  for file in firebase/firestore.rules maestro/run-smoke.sh .claude/skills/pr-check/SKILL.md; do
    pr_json "$(body_with 'Nothing to test.')" "$file"
    out=$(merge_check); code=$?
    result "merge-check: a change to $file needs the lines" "No independent review result in the PR description" "$out"
    exits "merge-check: a change to $file without them exits 1" 1 "$code"
  done

  # The reviewers' verdict counts, and the commit must be the one the comment reviewed.
  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $sha · Base: develop · Verdict: CHANGES NEEDED${NL}| BUG-1 | High | open |"
  out=$(merge_check); code=$?
  result "merge-check: a review that says CHANGES NEEDED fails, whatever the description says" "The independent review of the head commit does not say PASS" "$out"
  absent "merge-check: with CHANGES NEEDED the PR is not ready" "A human may merge it" "$out"
  exits "merge-check: CHANGES NEEDED exits 1" 1 "$code"

  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $sha · Verdict: CHANGES NEEDED" "## Independent review (AI)${NL}Commit: $sha · Verdict: PASS"
  out=$(merge_check)
  result "merge-check: the newest review of the head commit decides" "A human may merge it" "$out"

  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $old · Verdict: PASS${NL}${NL}| ID | Status |${NL}|---|---|${NL}| BUG-1 | fixed in ${sha:0:10} |"
  out=$(merge_check)
  result "merge-check: a review of an older commit that names the head only as 'fixed in' fails" "No independent review comment for the head commit" "$out"

  # The review prompts' own verdict words, any case, and a review with no verdict: none of them pass.
  for verdict in BLOCK "FIX BEFORE MERGE" "changes needed" "**BLOCK**" "PASSABLE" "not OK yet: BLOCK" "PASS | CHANGES NEEDED" "PASS pending fixes" "~~PASS~~ CHANGES NEEDED" "OK?x" \
                 "CHANGES NEEDED · Verdict: PASS" "CHANGES NEEDED (round 1 Verdict: PASS)" "BLOCK, verdict: OK" "❌ PASS" "PASS? 2 🔴"; do
    pr_json "$(body_with "$both")" backend/src/a.ts "$(review_of "$sha" "$verdict")"
    out=$(merge_check); code=$?
    result "merge-check: Verdict: $verdict fails" "The independent review of the head commit does not say PASS" "$out"
    exits "merge-check: Verdict: $verdict exits 1" 1 "$code"
  done
  # Only the Commit line's verdict counts: a PASS further down (another reviewer's own verdict, a
  # quoted earlier round) does not outweigh it.
  for later in "code-review.md — Verdict: OK WITH NOTES" "> Round 1: Verdict: PASS" "Will be Verdict: PASS once BUG-1 is fixed."; do
    pr_json "$(body_with "$both")" backend/src/a.ts "$(review_of "$sha" "CHANGES NEEDED")${NL}$later"
    out=$(merge_check)
    result "merge-check: CHANGES NEEDED is not outweighed by '$later'" "The independent review of the head commit does not say PASS" "$out"
  done
  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $old (fix ${sha:0:10} not reviewed) · Verdict: PASS"
  out=$(merge_check)
  result "merge-check: the head commit must be the one after 'Commit:'" "No independent review comment for the head commit" "$out"
  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $old · Next Commit: $sha · Verdict: PASS"
  out=$(merge_check)
  result "merge-check: the line must start with 'Commit:' and the head commit" "No independent review comment for the head commit" "$out"
  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}<!-- Commit: $sha · Verdict: PASS -->${NL}Commit: $sha · Verdict: CHANGES NEEDED"
  out=$(merge_check)
  result "merge-check: a line hidden in an HTML comment is not read" "The independent review of the head commit does not say PASS" "$out"
  pr_json "$(body_with "$both")" backend/src/a.ts "  ${NL}## Independent review (AI)${NL}${NL}Commit: \`${sha:0:9}\` · Base: develop · **Verdict:** **PASS**.  "
  out=$(merge_check)
  result "merge-check: blank lines, a backticked hash and bold markers are fine" "A human may merge it" "$out"
  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $sha${NL}Looks fine to me."
  out=$(merge_check)
  result "merge-check: a review without a verdict fails" "The independent review of the head commit does not say PASS" "$out"
  for verdict in PASS OK "**PASS**" "ok with notes" "PASS."; do
    pr_json "$(body_with "$both")" backend/src/a.ts "$(review_of "$sha" "$verdict")"
    out=$(merge_check)
    result "merge-check: Verdict: $verdict passes" "A human may merge it" "$out"
  done

  # The commit is read from the line under the heading, and the newest review comment decides.
  pr_json "$(body_with "$both")" backend/src/a.ts "## Independent review (AI)${NL}Commit: $old · Verdict: PASS${NL}${NL}Earlier findings were fixed in ${sha:0:10}; not re-reviewed."
  out=$(merge_check)
  result "merge-check: a review of an older commit that names the head in its text fails" "No independent review comment for the head commit" "$out"
  pr_json "$(body_with "$both")" backend/src/a.ts "$(review_of "$sha" PASS)" "## Independent review (AI)${NL}Verdict: CHANGES NEEDED${NL}| Commit | $sha |"
  out=$(merge_check)
  absent "merge-check: an older PASS does not hide a newer review written another way" "A human may merge it" "$out"

  pr_json "$(body_with "Local gate: PASS — $sha — areas: backend — 1 warning(s) — NOT run: semgrep [x](https://example.invalid) ::error::y${NL}Local review: PASS — $sha — 0 finding(s) fixed, 0 open")" backend/src/a.ts "$comment"
  out=$(merge_check)
  absent "merge-check: text after NOT run is cut down to plain words (no link, no workflow command)" "https://" "$out"
  absent "merge-check: text after NOT run cannot carry a workflow command" "::error" "$out"
  pr_json "$(body_with "Local gate: PASS — $sha — areas: backend — 1 warning(s) — NOT run: semgrep${NL}Local review: PASS — $sha — 0 finding(s) fixed, 0 open")" backend/src/a.ts "$comment"
  out=$(merge_check)
  result "merge-check: a gate line that says NOT run is pointed out" "The local gate did NOT run: semgrep" "$out"

  out=$(merge_check ""); code=$?
  result "merge-check: a PR that cannot be read fails" "Could not read PR #7" "$out"
  exits "merge-check: an unreadable PR exits 1" 1 "$code"
fi

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
