#!/usr/bin/env bash
# Deploy guard — production deploys ship only commits that reached main through a merged pull
# request whose required checks passed, that came from `develop` (the promotion PR) or from a
# `hotfix/*` branch of THIS repository, and that is still the newest commit on main.
#
# Why: KharagEdition is a free-plan organisation, so GitHub cannot protect `main` on this private
# repository (that needs GitHub Team). Without this guard a direct push to main deploys straight to
# production. Security audit 2026-11-04, finding CI-1; rules in docs/engineering/PR-RULES.md §1.
#
# Limit: this guard is a script that workflows run, so it stops accidents and merges that skipped
# review, not someone who can push a branch. A person with write access can dispatch a workflow
# from their own branch that no longer calls the guard, with no pull request at all, and
# `workflow_dispatch` runs the workflow files of the chosen ref with the repository's secrets.
# PRs touching CI need the `gate-change` label (a human's line-by-line review) for the merge path.
# Only branch protection, and environment secrets limited to main, close the rest; both need a paid
# plan on a private repository, or a public one (docs/engineering/PR-RULES.md §1, .github/README.md).
#
# Env: GH_TOKEN, REPO (owner/name), SHA (commit to deploy), REF (e.g. refs/heads/main)
#      REQUIRED_CHECKS (optional, comma-separated; default "PR Gate,PR Rules")
#      GH_RETRY_DELAYS (optional, seconds between GitHub API attempts; default "5 15" = 3 attempts)
#      PR_LINK_DELAYS (optional, seconds to wait for GitHub to link a merge to its PR; default "10 20 30")
# Exit 0 = deploy may continue.

set -uo pipefail

REQUIRED_CHECKS=${REQUIRED_CHECKS:-PR Gate,PR Rules}
GATE_PATHS='^(\.github/|\.claude/|\.gitleaks\.toml$|AGENTS\.md$|CLAUDE\.md$|CONTRIBUTING\.md$|docs/engineering/)'
IN_CI=${GITHUB_ACTIONS:-false}

summary() { [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$@" >> "$GITHUB_STEP_SUMMARY"; return 0; }
block() { # title what why how
  [ "$IN_CI" = true ] && echo "::error title=Deploy blocked: $1::$2 — How to fix: $4"
  printf 'BLOCKED: %s\n  What: %s\n  Why:  %s\n  Fix:  %s\n' "$1" "$2" "$3" "$4"
  summary "### ❌ Deploy blocked: $1" "- **What:** $2" "- **Why:** $3" "- **How to fix:** $4"
  exit 1
}
pass() {
  echo "ALLOWED: $1"
  summary "### ✅ Deploy guard: $1"
  exit 0
}

# gh_json ARGS... — `gh api ARGS` with retries; prints the raw JSON reply. A failed call, an empty
# reply or invalid JSON (GitHub once answered "unexpected end of JSON input" and a plain re-run
# deployed fine) is retried after each delay in GH_RETRY_DELAYS; after the last attempt it returns 1
# and the caller fails closed. Callers filter the reply with jq themselves, because a filtered reply
# can be legitimately empty (no merged PR) and must not be confused with a broken one.
GH_RETRY_DELAYS=${GH_RETRY_DELAYS:-5 15}
gh_json() {
  local out delay attempt=1
  for delay in $GH_RETRY_DELAYS last; do
    if out=$(gh api "$@") && [ -n "$out" ] && jq -e . >/dev/null 2>&1 <<<"$out"; then
      printf '%s\n' "$out"
      return 0
    fi
    [ "$delay" = last ] && break
    echo "GitHub API call failed or returned invalid JSON (attempt $attempt); retrying in ${delay}s" >&2
    [ "$IN_CI" = true ] && echo "::warning title=Deploy guard retry::GitHub API call failed or returned invalid JSON (attempt $attempt); retrying in ${delay}s" >&2
    sleep "$delay"
    attempt=$((attempt + 1))
  done
  echo "GitHub API call failed after $attempt attempts" >&2
  return 1
}

for v in GH_TOKEN REPO SHA REF; do
  [ -n "${!v:-}" ] || block "missing $v" "The guard was called without \$$v." "It cannot tell where this commit came from." "Pass $v in the workflow step's env."
done

[ "$REF" = refs/heads/main ] || block "not main" \
  "This run is for $REF, not main." \
  "Production must only run code that was reviewed and merged into main." \
  "Merge the branch into main through a pull request. For a test deploy use the workflow's preview option where it has one."

# Only the newest commit on main may deploy. A re-run of an older run (the messages below tell you to
# "re-run this job") rebuilds that run's tree and would ship it over newer production code. The newest
# run ships everything since each area's last release tag, so refusing the older one loses nothing.
main_ref=$(gh_json "repos/$REPO/git/ref/heads/main") \
  || block "GitHub API error" "Could not read where main points." "The guard fails closed." "Re-run the job; if it keeps failing check the job has 'contents: read'."
tip=$(jq -r '.object.sha // ""' <<<"$main_ref")
[ "$tip" = "$SHA" ] || block "not the newest commit on main" \
  "This run is for ${SHA:0:7}, but main is now at ${tip:0:7}." \
  "Re-running an older run would rebuild older code and ship it over newer production code." \
  "Do not re-run this one. Start Release from main (Actions → Release → Run workflow, tick the areas): it ships everything since each area's last release."

# The merged PR whose merge (or squash) commit is exactly this commit. A direct push on top of a
# merge has no such PR and is refused.
#
# GitHub links a merge commit to its PR a little after the push event fires: deploy runs
# 46926732120 and 46930235433 (2 Dec 2026) asked 14 s after merging #368/#369, got an empty list and
# were blocked as "direct pushes"; the same call answered correctly minutes later. So when nothing
# matches, the guard also searches recently closed PRs into main for one whose merge_commit_sha is
# exactly this commit (same strength of proof), and waits and asks again after each delay in
# PR_LINK_DELAYS (default "10 20 30" = about a minute) before refusing.
PR_LINK_DELAYS=${PR_LINK_DELAYS:-10 20 30}
MATCH='[.[] | select(.merged_at != null and .base.ref == "main" and .merge_commit_sha == $sha)] | first // empty'
find_pr() { # prints the matching PR JSON (or nothing); returns 1 on an API error
  local reply found
  reply=$(gh_json "repos/$REPO/commits/$SHA/pulls") || return 1
  found=$(jq -c --arg sha "$SHA" "$MATCH" <<<"$reply")
  if [ -z "$found" ]; then
    reply=$(gh_json -X GET "repos/$REPO/pulls" -f state=closed -f base=main -f sort=updated -f direction=desc -f per_page=50) || return 1
    found=$(jq -c --arg sha "$SHA" "$MATCH" <<<"$reply")
  fi
  printf '%s' "$found"
}
pr=""
for delay in $PR_LINK_DELAYS last; do
  pr=$(find_pr)     || block "GitHub API error" "Could not list the pull requests for $SHA." "The guard fails closed." "Re-run the job; if it keeps failing check the job has 'pull-requests: read'."
  [ -n "$pr" ] && break
  [ "$delay" = last ] && break
  echo "No merged pull request linked to ${SHA:0:7} yet; GitHub can take a moment after a merge. Asking again in ${delay}s"
  sleep "$delay"
done
[ -n "$pr" ] || block "no merged pull request"   "Commit ${SHA:0:7} was pushed to main directly, not merged from a pull request."   "Direct pushes skip the PR Gate, the AI review and human review (PR-RULES rule 1)."   "Revert the direct push, then open a pull request with the change and merge it once its checks pass. If it really was merged from a PR, re-run this job: GitHub may have been slow to link the merge."

number=$(jq -r .number <<<"$pr")
head=$(jq -r .head.sha <<<"$pr")
head_ref=$(jq -r '.head.ref // ""' <<<"$pr")
head_repo=$(jq -r '.head.repo.full_name // ""' <<<"$pr")
labels=$(jq -r '[.labels[].name] | join(",")' <<<"$pr")
echo "Commit ${SHA:0:7} is the merge of PR #$number (from ${head_ref:-unknown}, head ${head:0:7}, labels: ${labels:-none})"

# A fork can name its branch `develop` or `hotfix/x`, so the branch name alone proves nothing: the
# branch must live in this repository (anyone can open a PR from a fork while the repository is public).
[ "$head_repo" = "$REPO" ] || block "PR did not come from this repository" \
  "PR #$number was merged into main from '${head_repo:-a deleted fork}', not from $REPO." \
  "A fork can call its branch develop or hotfix/x, so the branch name cannot prove the code was integrated and gated here." \
  "Revert the merge. Bring the change in as a branch of this repository (develop, or hotfix/<name> for an emergency)."

# Source branch (release model, 2026-12-09): feature and fix PRs merge into `develop`, which runs no CI;
# only the promotion PR develop -> main, or a hotfix/* PR, is judged by the PR Gate. GitHub cannot
# restrict a PR's source branch on a free private repository, so the guard does: a feature branch
# merged straight into main skipped the integration branch and the release review.
case "$head_ref" in
  develop|hotfix/*) ;;
  *) block "PR did not come from develop" \
       "PR #$number was merged into main from '${head_ref:-an unknown branch}'." \
       "Code reaches main only through the promotion PR (develop → main) or an emergency hotfix/* branch, so that everything that ships was integrated and gated together." \
       "Revert the merge. Merge the feature PR into develop instead, then open a develop → main pull request. For an emergency, branch from main as hotfix/<name>." ;;
esac

if [[ ",$labels," == *",hotfix,"* ]]; then
  case "$head_ref" in
    hotfix/*)
      [ "$IN_CI" = true ] && echo "::warning title=Emergency deploy::PR #$number has the hotfix label; checks were not enforced. A follow-up PR is due within 24 hours (PR-RULES §9)."
      pass "PR #$number is an emergency hotfix (checks not enforced, follow-up PR due within 24 h)" ;;
    *)
      # The label is a bypass: it works only on a hotfix/* branch. A promotion PR cannot waive its own checks.
      [ "$IN_CI" = true ] && echo "::warning title=hotfix label ignored::PR #$number comes from $head_ref, not hotfix/*, so its checks are enforced."
      echo "The hotfix label is ignored: PR #$number does not come from a hotfix/* branch." ;;
  esac
fi

IFS=',' read -ra checks <<<"$REQUIRED_CHECKS"
for name in "${checks[@]}"; do
  runs=$(gh_json -X GET "repos/$REPO/commits/$head/check-runs" -f check_name="$name" -f filter=latest) \
    || block "GitHub API error" "Could not read the '$name' check of PR #$number." "The guard fails closed." "Re-run the job; if it keeps failing check the job has 'checks: read'."
  # Skipped runs are ignored: PR Rules skips events that cannot change its result (a title edit, an
  # unrelated label) and PR Gate skips drafts. The latest run that actually checked something decides.
  conclusion=$(jq -r '[.check_runs[] | select(.app.slug == "github-actions" and .conclusion != "skipped")] | sort_by(.completed_at // "") | last | .conclusion // "missing"' <<<"$runs")
  [ "$conclusion" = success ] || block "'$name' did not pass" \
    "PR #$number was merged while its '$name' check was '${conclusion}'." \
    "Merging is releasing; the gate is the only thing standing between a change and production." \
    "Fix the PR's failing check in a new pull request (or revert this merge). Emergencies use the hotfix label (PR-RULES §9)."
  echo "check '$name': success"
done

files=$(gh_json --paginate "repos/$REPO/pulls/$number/files") \
  || block "GitHub API error" "Could not list the files of PR #$number." "The guard fails closed." "Re-run the job."
files=$(jq -r '.[].filename' <<<"$files")
if grep -Eq "$GATE_PATHS" <<<"$files" && [[ ",$labels," != *",gate-change,"* ]]; then
  block "CI or rules changed without the gate-change label" \
    "PR #$number edits CI, the gate or the rules, and nobody added the 'gate-change' label." \
    "A PR that edits the pipeline can switch off the checks that judge it, so a human must read it line by line." \
    "Read the PR's CI changes line by line, add the 'gate-change' label to PR #$number, then re-run this deploy."
fi

pass "commit ${SHA:0:7} is PR #$number, merged with ${REQUIRED_CHECKS//,/ and } green"
