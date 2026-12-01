#!/usr/bin/env bash
# Static rules for .github/workflows and the Dockerfiles (security audit 2026-11-04):
#   CI-2  every job that holds production secrets runs only on main and only after the deploy guard
#         (a Deploy Web draft is the one job allowed to run elsewhere, with the guard skipped)
#   CI-6  no ${{ }} expression inside a run: script (inputs and step outputs go through env)
#   CI-7  every action is pinned to a full commit SHA with a version comment; netlify-cli is exact
#   CI-9  every Docker base image is pinned by digest
# Plain bash + awk, no YAML parser, so it runs the same locally and on any runner.
# Run: bash .github/scripts/tests/workflows.test.sh [REPO_ROOT]
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=${1:-$(cd "$HERE/../../.." && pwd)}
WF="$ROOT/.github/workflows"

PASS=0 FAILN=0
result() { # NAME PROBLEMS
  if [ -z "$2" ]; then PASS=$((PASS+1)); echo "ok   - $1"
  else FAILN=$((FAILN+1)); echo "FAIL - $1"; printf '%s\n' "$2" | sed 's/^/       /'; fi
}

# CI-7: `uses: owner/repo[/path]@<40 hex> # vX.Y.Z`; local actions (./) are exempt.
problems=$(grep -nE '^\s*(- )?uses:' "$WF"/*.yml | grep -vE 'uses: \./' \
  | grep -vE 'uses: [A-Za-z0-9_.-]+/[A-Za-z0-9_./-]+@[0-9a-f]{40} # v[0-9]+(\.[0-9]+)*$' || true)
result "every action is pinned to a commit SHA with a version comment" "$problems"

problems=$(grep -nE 'netlify-cli@' "$WF"/*.yml | grep -vE 'netlify-cli@[0-9]+\.[0-9]+\.[0-9]+([^.0-9]|$)' || true)
result "netlify-cli is pinned to an exact version" "$problems"

# CI-6: an expression inside a script is pasted into the shell before it runs, so text from an input
# (or a step output built from one) becomes code. Scripts read values from env instead.
problems=$(awk '
  FNR == 1 { inrun = 0 }
  {
    line = $0; indent = match(line, /[^ ]/) - 1
    if (inrun && line !~ /^ *$/ && indent <= runindent) inrun = 0
    if (match(line, /^ *(- )?run: */)) {
      rest = substr(line, RLENGTH + 1)
      runindent = indent; if (line ~ /^ *- /) runindent = indent + 2
      if (rest ~ /^[|>][-+]?[ ]*$/) { inrun = 1; next }
      if (rest ~ /\$\{\{/) print FILENAME ":" FNR ": " line
      next
    }
    if (inrun && line ~ /\$\{\{/) print FILENAME ":" FNR ": " line
  }' "$WF"/*.yml | sed "s|$WF/||")
result "no \${{ }} expression inside a run: script" "$problems"

# CI-2: per job, a job that reads secrets.* in a deploy workflow must need the guard and be limited
# to main by its own if:. Deploy Web's deploy job may also run as a draft with the guard skipped.
problems=$(for f in "$WF"/deploy-*.yml "$WF"/sync-heroku-config.yml; do
  awk -v file="$(basename "$f")" '
    function check() {
      if (job == "" || job == "guard" || !secrets) return
      if (needs !~ /guard/) print file ": job " job " uses secrets but does not need the guard job"
      if (cond !~ /github\.ref == .refs\/heads\/main./) print file ": job " job " uses secrets but its if: does not require refs/heads/main"
    }
    /^jobs:/ { injobs = 1; next }
    injobs && /^  [A-Za-z0-9_-]+:/ { check(); job = $1; sub(/:$/, "", job); secrets = 0; needs = ""; cond = ""; incond = 0; next }
    injobs && /^    needs:/ { needs = $0 }
    injobs && /^    if:/ { cond = $0; incond = 1; next }
    incond && /^      / { cond = cond " " $0; next }
    { incond = 0 }
    injobs && /secrets\./ { secrets = 1 }
    END { check() }' "$f"
  grep -q 'bash .github/scripts/deploy-guard.sh' "$f" || echo "$(basename "$f"): has no deploy guard job"
done)
result "production jobs need the deploy guard and run only on main" "$problems"

prod_default=$(awk '/^      prod:/{p=1} p && /default:/{print $2; exit}' "$WF/deploy-web.yml")
result "a manual Deploy Web run defaults to a draft, not production" "$([ "$prod_default" = false ] || echo "deploy-web.yml: inputs.prod defaults to '$prod_default'")"

# The website bundles the instant check's shared code and the backend's Tibetan engine
# (Web/landing/src/lib/basic-check): a change there must redeploy the site, not only the backend.
web_paths=$(awk '/^    paths:/ { p = 1; next } p && /^      - / { print $2; next } p && !/^ *#/ { exit }' "$WF/deploy-web.yml")
problems=$(for p in '"Web/landing/**"' '"shared/basic-check/**"' '"shared/rule-fixtures/**"' '"backend/src/utils/tibetan/**"' '"backend/src/utils/grammar-diff.ts"' '"backend/src/utils/language.detector.ts"' '"backend/src/utils/basic-check/**"'; do
  grep -qxF "$p" <<<"$web_paths" || echo "deploy-web.yml: push paths miss $p"
done)
result "Deploy Web runs when code the site bundles changes" "$problems"

# A Netlify deploy replaces the whole site, so a deploy without the Windows installer deletes the live
# download (/downloads/Yigly-Setup-x64.exe). Deploy Web must add it, wait for it, check it, and run on
# Desktop changes so the site always ships the current installer.
w="$WF/deploy-web.yml"
problems=$(
  grep -qxF '      - "Desktop/**"' <<<"$(awk '/^    paths:/{p=1;next} p&&/^      - /{print;next} p&&!/^ *#/{exit}' "$w")" || echo "deploy-web.yml: push paths miss \"Desktop/**\""
  grep -qE '^    needs: \[.*installer-find.*installer-build.*\]' "$w" || echo "deploy-web.yml: deploy job does not need installer-find and installer-build"
  grep -qE 'needs\.installer-build\.result == .success.' "$w" || echo "deploy-web.yml: deploy job does not check the installer build result"
  grep -qF 'public/downloads' "$w" || echo "deploy-web.yml: installer is not copied into Web/landing/public/downloads"
  grep -qF 'NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL=/downloads/' "$w" || echo "deploy-web.yml: NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL is not set"
  grep -qF '/downloads/Yigly-Setup-x64.exe' "$w" || echo "deploy-web.yml: smoke test does not check the installer URL"
)
result "Deploy Web ships the Windows installer" "$problems"

# CI-9: FROM image@sha256:... (a FROM that names an earlier build stage is exempt).
problems=$(find "$ROOT" -name Dockerfile -not -path '*/node_modules/*' -print0 | while IFS= read -r -d '' f; do
  awk -v file="${f#"$ROOT"/}" '
    toupper($1) == "FROM" {
      img = $2; for (i = 2; i <= NF; i++) if ($i !~ /^--/) { img = $i; break }
      if (img in stage) next
      if (img !~ /@sha256:[0-9a-f]{64}$/) print file ":" FNR ": " $0
      for (i = 1; i <= NF; i++) if (toupper($i) == "AS") stage[$(i + 1)] = 1
    }' "$f"
done)
result "every Docker base image is pinned by digest" "$problems"

# Actions minutes (2026-11-10): the PR Gate runs nothing on drafts, and its app jobs still run when
# the scan job reports a problem (so one run lists everything), but not after a cancel.
gate="$WF/pr-gate.yml"
problems=$(
  grep -qF 'if: ${{ !github.event.pull_request.draft }}' "$gate" || echo "pr-gate.yml: the changes (scan) job must skip drafts"
  grep -qF 'if: ${{ always() && !github.event.pull_request.draft }}' "$gate" || echo "pr-gate.yml: the PR Gate job must skip drafts"
  awk '/^    needs: changes$/ { n = FNR; next }
       n && FNR == n + 1 { if (index($0, "    if: ${{ !cancelled() && (") != 1) print "pr-gate.yml:" FNR ": a job that needs changes must use if: ${{ !cancelled() && (...) }}"; n = 0 }' "$gate"
)
result "PR Gate skips drafts; app jobs run after a failed scan but not after a cancel" "$problems"

# Actions minutes (2026-11-17): the AI review skips Dependabot PRs (no access to the Claude secret,
# so the job could only print "skipped"), and still skips drafts and fork PRs.
review_if=$(awk '/^  ai-review:$/ { inj = 1 } inj && /^    if:/ { on = 1 } on { print } on && /^    runs-on:/ { exit }' "$gate")
problems=$(
  grep -qF "github.event.pull_request.user.login != 'dependabot[bot]'" <<<"$review_if" || echo "pr-gate.yml: the ai-review job must skip Dependabot PRs"
  grep -qF '!github.event.pull_request.draft' <<<"$review_if" || echo "pr-gate.yml: the ai-review job must skip drafts"
  grep -qF 'github.event.pull_request.head.repo.full_name == github.repository' <<<"$review_if" || echo "pr-gate.yml: the ai-review job must skip fork PRs"
)
result "AI review skips drafts, fork PRs and Dependabot PRs" "$problems"

# Local gate on Windows (2026-11-27): Git Bash rewrites container paths such as `-w /src/...` into
# Windows paths, so every `docker run` in the gate must turn that off.
problems=$(grep -n 'docker run' "$ROOT/.github/scripts/pr-gate.sh" | grep -vF 'env MSYS_NO_PATHCONV=1 docker run' || true)
result "pr-gate.sh runs docker with MSYS_NO_PATHCONV=1 (Git Bash path rewriting)" "$problems"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
