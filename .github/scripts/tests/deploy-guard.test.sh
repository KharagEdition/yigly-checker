#!/usr/bin/env bash
# Tests for .github/scripts/deploy-guard.sh. A fake `gh` serves JSON from a per-case directory, so
# nothing talks to GitHub. Run: bash .github/scripts/tests/deploy-guard.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
GUARD="$HERE/../deploy-guard.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
command -v jq >/dev/null || { echo "jq is required"; exit 2; }

# Fake gh: `gh api [-X M] [--paginate] ENDPOINT [-f k=v]... --jq EXPR` → jq EXPR over a fixture.
mkdir -p "$WORK/bin"
cat > "$WORK/bin/gh" <<'GH'
#!/usr/bin/env bash
shift # "api"
endpoint="" expr="." check=""
while [ $# -gt 0 ]; do
  case "$1" in
    -X) shift ;;
    --paginate) ;;
    --jq) shift; expr=$1 ;;
    -f) shift; case "$1" in check_name=*) check=${1#check_name=} ;; esac ;;
    *) [ -z "$endpoint" ] && endpoint=$1 ;;
  esac
  shift
done
case "$endpoint" in
  */git/ref/heads/main) file=mainref.json kind=mainref; [ -f "$CASE_DIR/mainref.json" ] || printf '{"object":{"sha":"%s"}}' "$SHA" > "$CASE_DIR/mainref.json" ;;
  */commits/*/pulls) file=pulls.json kind=pulls ;;
  */pulls) file=closed.json kind=closed; [ -f "$CASE_DIR/closed.json" ] || echo '[]' > "$CASE_DIR/closed.json" ;;
  */check-runs) file="checks-${check// /_}.json" kind=checks ;;
  */files) file=files.json kind=files ;;
  *) echo "fake gh: unknown endpoint $endpoint" >&2; exit 1 ;;
esac
# Flaky GitHub: a file flaky-<kind> holding "N MODE" makes the first N calls of that kind fail.
# MODE: truncated (half a JSON document, exit 0), empty (no output, exit 0), error (exit 1),
# nolink (a valid empty list, as GitHub answers before it has linked a fresh merge to its PR).
echo x >> "$CASE_DIR/calls-$kind"
if [ -f "$CASE_DIR/flaky-$kind" ]; then
  read -r n mode < "$CASE_DIR/flaky-$kind"
  if [ "$(wc -l < "$CASE_DIR/calls-$kind")" -le "$n" ]; then
    case "$mode" in
      truncated) head -c 20 "$CASE_DIR/$file"; exit 0 ;;
      empty) exit 0 ;;
      nolink) echo '[]'; exit 0 ;;
      *) echo "HTTP 502: Bad Gateway" >&2; exit 1 ;;
    esac
  fi
fi
[ -f "$CASE_DIR/$file" ] || { echo "fake gh: no fixture $file" >&2; exit 1; }
jq -r "$expr" "$CASE_DIR/$file"
GH
chmod +x "$WORK/bin/gh"

SHA=1111111111111111111111111111111111111111
HEAD=2222222222222222222222222222222222222222
# pr LABELS [HEAD_REF]: a merged PR into main; its source branch defaults to develop (the promotion PR).
pr()     { printf '[{"number":7,"merged_at":"2026-11-04T00:00:00Z","base":{"ref":"main"},"merge_commit_sha":"%s","head":{"sha":"%s","ref":"%s","repo":{"full_name":"o/r"}},"labels":[%s]}]' "$SHA" "$HEAD" "${2:-develop}" "$1"; }
label()  { printf '{"name":"%s"}' "$1"; }
checks() { # conclusion[@app][@time] ...
  local out="" c
  for c in "$@"; do
    IFS=@ read -r concl app at <<<"$c"
    out+="${out:+,}{\"conclusion\":\"$concl\",\"completed_at\":\"${at:-2026-11-04T00:00:00Z}\",\"app\":{\"slug\":\"${app:-github-actions}\"}}"
  done
  printf '{"check_runs":[%s]}' "$out"
}
files()  { local out="" f; for f in "$@"; do out+="${out:+,}{\"filename\":\"$f\"}"; done; printf '[%s]' "$out"; }

PASS=0 FAILN=0
# run NAME EXPECT(allowed|blocked) REF ; fixtures are written into $CASE_DIR before calling
run() {
  local name=$1 expect=$2 ref=$3 out code got
  out=$(PATH="$WORK/bin:$PATH" CASE_DIR="$CASE_DIR" GH_TOKEN=x REPO=o/r SHA=$SHA REF=$ref \
        GITHUB_ACTIONS=false GITHUB_STEP_SUMMARY='' GH_RETRY_DELAYS="0 0" PR_LINK_DELAYS="0 0 0" bash "$GUARD" 2>&1); code=$?
  got=$([ $code = 0 ] && echo allowed || echo blocked); [ -n "${VERBOSE:-}" ] && echo "$out" | grep -E "^(BLOCKED|ALLOWED)" | sed "s/^/       /"
  if [ "$got" = "$expect" ]; then PASS=$((PASS+1)); echo "ok   - $name"
  else FAILN=$((FAILN+1)); echo "FAIL - $name (expected $expect, got $got)"; echo "$out" | sed 's/^/       /'; fi
}
new_case() { CASE_DIR="$WORK/$1"; mkdir -p "$CASE_DIR"; }
green() { checks success > "$CASE_DIR/checks-PR_Gate.json"; checks success > "$CASE_DIR/checks-PR_Rules.json"; }

new_case branch;      run "a branch other than main is refused" blocked refs/heads/feature
new_case direct;      echo '[]' > "$CASE_DIR/pulls.json"; run "a direct push with no merged PR is refused" blocked refs/heads/main
new_case unmerged;    pr "" | jq '.[0].merged_at=null' > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "an open (unmerged) PR does not count" blocked refs/heads/main
new_case othersha;    pr "" | jq '.[0].merge_commit_sha="3333"' > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a commit pushed on top of a merge is refused" blocked refs/heads/main
new_case good;        pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a merged PR with green checks deploys" allowed refs/heads/main
new_case rulesred;    pr "" > "$CASE_DIR/pulls.json"; checks success > "$CASE_DIR/checks-PR_Gate.json"; checks failure > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a merged PR with a failed PR Rules check is refused" blocked refs/heads/main
new_case missing;     pr "" > "$CASE_DIR/pulls.json"; checks success > "$CASE_DIR/checks-PR_Gate.json"; echo '{"check_runs":[]}' > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a missing check is refused" blocked refs/heads/main
new_case fakeapp;     pr "" > "$CASE_DIR/pulls.json"; checks success@some-other-app > "$CASE_DIR/checks-PR_Gate.json"; checks success > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a check of the same name from another app does not count" blocked refs/heads/main
new_case rerunred;    pr "" > "$CASE_DIR/pulls.json"; checks success@@2026-11-04T01:00:00Z failure@@2026-11-04T02:00:00Z > "$CASE_DIR/checks-PR_Gate.json"; checks success > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "the latest run of a check decides" blocked refs/heads/main
new_case skipafterok; pr "" > "$CASE_DIR/pulls.json"; checks success > "$CASE_DIR/checks-PR_Gate.json"; checks success@@2026-11-04T01:00:00Z skipped@@2026-11-04T02:00:00Z > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a skipped PR Rules run (title edit) after a pass still deploys" allowed refs/heads/main
new_case skipafterred; pr "" > "$CASE_DIR/pulls.json"; checks success > "$CASE_DIR/checks-PR_Gate.json"; checks failure@@2026-11-04T01:00:00Z skipped@@2026-11-04T02:00:00Z > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a skipped run does not hide an earlier failure" blocked refs/heads/main
new_case onlyskipped; pr "" > "$CASE_DIR/pulls.json"; checks skipped > "$CASE_DIR/checks-PR_Gate.json"; checks success > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a check that only ever skipped (draft) is refused" blocked refs/heads/main
new_case gatenolabel; pr "" > "$CASE_DIR/pulls.json"; green; files .github/workflows/deploy-backend.yml > "$CASE_DIR/files.json"
                      run "a CI change without the gate-change label is refused" blocked refs/heads/main
new_case gitleaks;    pr "" > "$CASE_DIR/pulls.json"; green; files .gitleaks.toml > "$CASE_DIR/files.json"
                      run "a secret-scan allowlist change needs the gate-change label" blocked refs/heads/main
new_case skill;       pr "" > "$CASE_DIR/pulls.json"; green; files .claude/skills/pr-check/SKILL.md > "$CASE_DIR/files.json"
                      run "a change to the review skill (.claude/) needs the gate-change label" blocked refs/heads/main
new_case gatelabel;   pr "$(label gate-change)" > "$CASE_DIR/pulls.json"; green; files .github/workflows/deploy-backend.yml > "$CASE_DIR/files.json"
                      run "a CI change with the gate-change label deploys" allowed refs/heads/main
new_case hotfix;      pr "$(label hotfix)" hotfix/auth > "$CASE_DIR/pulls.json"; checks failure > "$CASE_DIR/checks-PR_Gate.json"; files a > "$CASE_DIR/files.json"
                      run "an emergency hotfix from a hotfix/* branch deploys with a warning" allowed refs/heads/main

# Source branch (2026-12-09): main takes code only from develop (promotion PR) or hotfix/* branches.
new_case feature;     pr "" feat/login > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a feature branch merged straight into main is refused" blocked refs/heads/main
new_case developpr;   pr "" develop > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "the promotion PR (head develop) deploys" allowed refs/heads/main
new_case hotfixplain; pr "" hotfix/auth > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a hotfix/* PR with green checks deploys" allowed refs/heads/main
new_case hotfixred;   pr "" hotfix/auth > "$CASE_DIR/pulls.json"; checks failure > "$CASE_DIR/checks-PR_Gate.json"; checks success > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "a hotfix/* PR without the hotfix label still needs green checks" blocked refs/heads/main
new_case labelfeature; pr "$(label hotfix)" feat/login > "$CASE_DIR/pulls.json"; checks failure > "$CASE_DIR/checks-PR_Gate.json"; files a > "$CASE_DIR/files.json"
                      run "the hotfix label does not rescue a feature branch" blocked refs/heads/main
new_case labeldevelop; pr "$(label hotfix)" develop > "$CASE_DIR/pulls.json"; checks failure > "$CASE_DIR/checks-PR_Gate.json"; checks success > "$CASE_DIR/checks-PR_Rules.json"; files a > "$CASE_DIR/files.json"
                      run "the hotfix label on a promotion PR cannot waive its failed checks" blocked refs/heads/main
new_case labeldevgood; pr "$(label hotfix)" develop > "$CASE_DIR/pulls.json"; green; files a > "$CASE_DIR/files.json"
                      run "the hotfix label on a promotion PR with green checks still deploys" allowed refs/heads/main
new_case noheadref;   pr "" | jq 'del(.[0].head.ref)' > "$CASE_DIR/pulls.json"; green; files a > "$CASE_DIR/files.json"
                      run "a PR with no source branch in the reply fails closed" blocked refs/heads/main

# Flaky GitHub API (deploy run 42060941269: one "unexpected end of JSON input" blocked a release).
# attempts NAME KIND EXPECTED — how many times the guard called that kind of endpoint
attempts() {
  local got; got=$(wc -l < "$CASE_DIR/calls-$2" 2>/dev/null | tr -d ' '); got=${got:-0}
  if [ "$got" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1 (expected $3 calls to $2, got $got)"; fi
}
flaky() { echo "$2 $3" > "$CASE_DIR/flaky-$1"; } # KIND N MODE
mergedok() { pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"; }

new_case retrytrunc;  mergedok; flaky checks 1 truncated
                      run "a truncated check-runs reply is retried and the deploy goes ahead" allowed refs/heads/main
                      attempts "  ...after one retry (2 checks + 1)" checks 3
new_case retrytwice;  mergedok; flaky checks 2 truncated
                      run "two bad replies in a row still succeed on the third attempt" allowed refs/heads/main
new_case retryempty;  mergedok; flaky pulls 1 empty
                      run "an empty pull-request reply is retried" allowed refs/heads/main
                      attempts "  ...after one retry" pulls 2
new_case retryerror;  pr "$(label gate-change)" > "$CASE_DIR/pulls.json"; green; files .github/x.yml > "$CASE_DIR/files.json"; flaky files 1 error
                      run "a failed PR-files call is retried and the gate-change rule still applies" allowed refs/heads/main
new_case retrynolabel; mergedok; files .github/x.yml > "$CASE_DIR/files.json"; flaky files 1 error
                      run "after a retry, a CI change without gate-change is still refused" blocked refs/heads/main
new_case giveupchk;   mergedok; flaky checks 99 truncated
                      run "check-runs that never return valid JSON fail closed" blocked refs/heads/main
                      attempts "  ...after exactly 3 attempts" checks 3
new_case giveuppulls; mergedok; flaky pulls 99 error
                      run "a pull-request lookup that keeps failing fails closed" blocked refs/heads/main
                      attempts "  ...after exactly 3 attempts" pulls 3
new_case giveupfiles; mergedok; flaky files 99 empty
                      run "a PR-files call that keeps returning nothing fails closed" blocked refs/heads/main
new_case validempty;  echo '[]' > "$CASE_DIR/pulls.json"
                      run "a valid empty reply (direct push) is refused after waiting for GitHub to link it" blocked refs/heads/main
                      attempts "  ...asking 4 times (1 + 3 waits), not the API-error retries" pulls 4
                      attempts "  ...and searching closed PRs each time" closed 4

# GitHub links a fresh merge commit to its PR a few seconds late (deploy runs 46926732120 and
# 46930235433: merges of #368/#369 refused as "direct pushes" 14 s after merging).
new_case linklate;    mergedok; flaky pulls 2 nolink
                      run "a merge GitHub links to its PR late still deploys" allowed refs/heads/main
                      attempts "  ...on the third ask" pulls 3
new_case closedlist;  pr "" > "$CASE_DIR/closed.json"; echo '[]' > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "an unlinked merge is found among closed PRs by its exact merge commit" allowed refs/heads/main
                      attempts "  ...without waiting" pulls 1
new_case closedother; pr "" | jq '.[0].merge_commit_sha="3333"' > "$CASE_DIR/closed.json"; echo '[]' > "$CASE_DIR/pulls.json"; green; files a > "$CASE_DIR/files.json"
                      run "a closed PR with a different merge commit does not count" blocked refs/heads/main
new_case closedopen;  pr "" | jq '.[0].merged_at=null' > "$CASE_DIR/closed.json"; echo '[]' > "$CASE_DIR/pulls.json"; green; files a > "$CASE_DIR/files.json"
                      run "a closed but unmerged PR does not count" blocked refs/heads/main
new_case closedbase;  pr "" | jq '.[0].base.ref="release"' > "$CASE_DIR/closed.json"; echo '[]' > "$CASE_DIR/pulls.json"; green; files a > "$CASE_DIR/files.json"
                      run "a PR merged into another branch does not count" blocked refs/heads/main
new_case closedlabel; pr "" > "$CASE_DIR/closed.json"; echo '[]' > "$CASE_DIR/pulls.json"; green; files .github/x.yml > "$CASE_DIR/files.json"
                      run "the gate-change rule still applies to a PR found among closed PRs" blocked refs/heads/main
new_case closederr;   echo '[]' > "$CASE_DIR/pulls.json"; flaky closed 99 error
                      run "a closed-PR search that keeps failing fails closed" blocked refs/heads/main

# A fork can name its branch develop or hotfix/x (SEC-1, review 2026-12-09): the repository must match too.
new_case forkdev;     pr "" develop | jq '.[0].head.repo.full_name="someone/fork"' > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a PR from a fork's branch named develop is refused" blocked refs/heads/main
new_case forkhotfix;  pr "$(label hotfix)" hotfix/x | jq '.[0].head.repo.full_name="someone/fork"' > "$CASE_DIR/pulls.json"; checks failure > "$CASE_DIR/checks-PR_Gate.json"; files a > "$CASE_DIR/files.json"
                      run "the hotfix label does not rescue a fork's hotfix/x branch" blocked refs/heads/main
new_case deletedfork; pr "" develop | jq '.[0].head.repo=null' > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a PR whose head repository is gone (deleted fork) is refused" blocked refs/heads/main
new_case norepo;      pr "" develop | jq 'del(.[0].head.repo)' > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"
                      run "a PR reply with no head repository fails closed" blocked refs/heads/main

# Only the newest commit on main deploys (SEC-3): a re-run of an older run must not ship older code.
new_case oldrun;      pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"; echo '{"object":{"sha":"9999999999999999999999999999999999999999"}}' > "$CASE_DIR/mainref.json"
                      run "a run for a commit that is no longer the tip of main is refused" blocked refs/heads/main
new_case tipok;       pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"; printf '{"object":{"sha":"%s"}}' "$SHA" > "$CASE_DIR/mainref.json"
                      run "a run for the tip of main deploys" allowed refs/heads/main
new_case tipempty;    pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"; echo '{}' > "$CASE_DIR/mainref.json"
                      run "a main ref reply with no sha fails closed" blocked refs/heads/main
new_case tiperr;      pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"; flaky mainref 99 error
                      run "a main ref lookup that keeps failing fails closed" blocked refs/heads/main
new_case tipflaky;    pr "" > "$CASE_DIR/pulls.json"; green; files backend/a.ts > "$CASE_DIR/files.json"; flaky mainref 1 truncated
                      run "a main ref lookup that fails once is retried" allowed refs/heads/main

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
