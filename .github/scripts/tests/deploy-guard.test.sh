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
  */pulls) file=pulls.json ;;
  */check-runs) file="checks-${check// /_}.json" ;;
  */files) file=files.json ;;
  *) echo "fake gh: unknown endpoint $endpoint" >&2; exit 1 ;;
esac
[ -f "$CASE_DIR/$file" ] || { echo "fake gh: no fixture $file" >&2; exit 1; }
jq -r "$expr" "$CASE_DIR/$file"
GH
chmod +x "$WORK/bin/gh"

SHA=1111111111111111111111111111111111111111
HEAD=2222222222222222222222222222222222222222
pr()     { printf '[{"number":7,"merged_at":"2026-11-04T00:00:00Z","base":{"ref":"main"},"merge_commit_sha":"%s","head":{"sha":"%s"},"labels":[%s]}]' "$SHA" "$HEAD" "$1"; }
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
        GITHUB_ACTIONS=false GITHUB_STEP_SUMMARY='' bash "$GUARD" 2>&1); code=$?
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
new_case gatenolabel; pr "" > "$CASE_DIR/pulls.json"; green; files .github/workflows/deploy-backend.yml > "$CASE_DIR/files.json"
                      run "a CI change without the gate-change label is refused" blocked refs/heads/main
new_case gitleaks;    pr "" > "$CASE_DIR/pulls.json"; green; files .gitleaks.toml > "$CASE_DIR/files.json"
                      run "a secret-scan allowlist change needs the gate-change label" blocked refs/heads/main
new_case gatelabel;   pr "$(label gate-change)" > "$CASE_DIR/pulls.json"; green; files .github/workflows/deploy-backend.yml > "$CASE_DIR/files.json"
                      run "a CI change with the gate-change label deploys" allowed refs/heads/main
new_case hotfix;      pr "$(label hotfix)" > "$CASE_DIR/pulls.json"; checks failure > "$CASE_DIR/checks-PR_Gate.json"; files a > "$CASE_DIR/files.json"
                      run "an emergency hotfix deploys with a warning" allowed refs/heads/main

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
