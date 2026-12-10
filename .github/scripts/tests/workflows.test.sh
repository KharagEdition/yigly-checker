#!/usr/bin/env bash
# Static rules for .github/workflows and the Dockerfiles (security audit 2026-11-04):
#   CI-2  every job that holds production secrets (or can write tags) runs only on main and only after
#         the deploy guard (a web preview in release.yml is the one job allowed to run elsewhere, with
#         the guard skipped); the reusable _*.yml workflows can only be called, never run alone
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

# CI-2, release.yml: every job except changes and guard passes secrets on (secrets: inherit) or writes
# tags, so each needs the guard (or a guarded deploy job) and must be limited to main by its own if:.
# The web job may also run as a draft preview with the guard skipped; its if: still names main.
rel="$WF/release.yml"
problems=$(awk '
  function check() {
    if (job == "" || job == "changes" || job == "guard") return
    if (needs !~ /(guard|backend|web|android)/) print "release.yml: job " job " does not need the guard or a guarded deploy job"
    if (cond !~ /github\.ref == .refs\/heads\/main./) print "release.yml: job " job " does not require refs/heads/main in its if:"
  }
  /^jobs:/ { injobs = 1; next }
  injobs && /^  [A-Za-z0-9_-]+:/ { check(); job = $1; sub(/:$/, "", job); needs = ""; cond = ""; incond = 0; next }
  injobs && /^    needs:/ { needs = $0 }
  injobs && /^    if:/ { cond = $0; incond = 1; next }
  incond && /^      / { cond = cond " " $0; next }
  { incond = 0 }
  END { check() }' "$rel")
grep -q 'bash .github/scripts/deploy-guard.sh' "$rel" || problems="$problems${problems:+
}release.yml: has no deploy guard job"
result "release.yml: every deploy and tag job needs the guard and runs only on main" "$problems"

# CI-2, sync-heroku-config.yml keeps its own guard job.
f="$WF/sync-heroku-config.yml"
problems=$(awk -v file=sync-heroku-config.yml '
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
  END { check() }' "$f")
grep -q 'bash .github/scripts/deploy-guard.sh' "$f" || problems="$problems${problems:+
}sync-heroku-config.yml: has no deploy guard job"
result "sync-heroku-config.yml: its production job needs the guard and runs only on main" "$problems"

# CI-2, reusable workflows (_backend, _web, _android): they hold the production secrets, so they must be
# callable only (no push, pull_request or manual trigger of their own), and every job must name main.
problems=$(for f in "$WF"/_*.yml; do
  b=$(basename "$f")
  on_block=$(awk '/^on:/{p=1;next} p&&/^[a-z]/{exit} p{print}' "$f")
  grep -qE '^  workflow_call:' <<<"$on_block" || echo "$b: is not a workflow_call workflow"
  grep -qE '^  (push|pull_request|pull_request_target|workflow_dispatch|schedule|workflow_run):' <<<"$on_block" && echo "$b: has a trigger of its own (it must only be called by release.yml)"
  awk -v file="$b" '
    function check() { if (job != "" && cond !~ /github\.ref == .refs\/heads\/main./) print file ": job " job " does not require refs/heads/main in its if:" }
    /^jobs:/ { injobs = 1; next }
    injobs && /^  [A-Za-z0-9_-]+:/ { check(); job = $1; sub(/:$/, "", job); cond = ""; incond = 0; next }
    injobs && /^    if:/ { cond = $0; incond = 1; next }
    incond && /^      / { cond = cond " " $0; next }
    { incond = 0 }
    END { check() }' "$f"
done)
result "the reusable _*.yml workflows run only when called, and only on main" "$problems"

# The two triggers that hand secrets to code from a fork, or to a run another workflow started.
problems=$(grep -nE '^\s*(pull_request_target|workflow_run):' "$WF"/*.yml || true)
result "no workflow uses pull_request_target or workflow_run" "$problems"

# Actions minutes: the free plan bills a Windows minute double and a macOS minute ten times. Only the
# manual Build Desktop workflow may use a Windows runner; nothing runs on macOS (iOS builds in Xcode Cloud).
problems=$(grep -nE 'runs-on:.*(windows|macos)' "$WF"/*.yml | grep -v 'build-desktop.yml' || true)
result "no CI workflow but the manual Build Desktop uses a Windows or macOS runner" "$problems"

# A manual release is a draft preview unless `prod` is ticked.
prod_default=$(awk '/^      prod:/{p=1} p && /default:/{print $2; exit}' "$rel")
result "a manual website release defaults to a draft, not production" "$([ "$prod_default" = false ] || echo "release.yml: inputs.prod defaults to '$prod_default'")"

# Release triggers: every push to main (areas are detected from release tags, not from a paths: filter,
# which would forget a release that failed), plus a manual run with one box per area.
on_block=$(awk '/^on:/{p=1;next} p&&/^[a-z]/{exit} p{print}' "$rel")
problems=$(
  grep -qE '^  push:' <<<"$on_block" || echo "release.yml: no push trigger"
  grep -qE '^      - main$' <<<"$on_block" || echo "release.yml: the push trigger is not limited to main"
  grep -qE '^    paths:' <<<"$on_block" && echo "release.yml: has a paths: filter (it forgets a release that failed; areas come from release-areas.sh)"
  grep -qE '^  workflow_dispatch:' <<<"$on_block" || echo "release.yml: no manual trigger"
  for box in backend web android; do
    grep -qE "^      $box:" <<<"$on_block" || echo "release.yml: no manual box for $box"
  done
  grep -qE '^  pull_request' <<<"$on_block" && echo "release.yml: runs on pull requests"
)
result "Release runs on push to main and by hand, with a box per area" "$problems"

# Order: the backend ships before the website and Android (new clients rely on server changes), and
# neither continues after a failed backend.
problems=$(
  for j in web android; do
    n=$(awk -v j="  $j:" '$0 == j { inj = 1; next } inj && /^    needs:/ { print; exit }' "$rel")
    grep -qF 'backend' <<<"$n" || echo "release.yml: the $j job does not wait for the backend"
    c=$(awk -v j="  $j:" '$0 == j { inj = 1; next } inj && /^    if:/ { p = 1 } p { print } p && /^    uses:/ { exit }' "$rel")
    grep -qF "needs.backend.result == 'success' || needs.backend.result == 'skipped'" <<<"$c" || echo "release.yml: the $j job does not stop after a failed backend"
  done
)
result "Release: web and Android wait for the backend and stop when it fails" "$problems"

# Tests ran once, in the PR Gate on the develop -> main pull request: a deploy builds and ships.
problems=$(
  grep -nE 'npm (run )?(test|lint)|testReleaseUnitTest|testDebugUnitTest' "$WF"/_backend.yml "$WF"/_web.yml "$WF"/_android.yml | grep -v '^[^:]*:[0-9]*:\s*#' || true
)
result "the release workflows do not run the tests again (the PR Gate ran them on the same tree)" "$problems"

# Public-repository hygiene: run artifacts of a public repository are downloadable by any signed-in
# GitHub user. The signed bundle is kept only while the repository is private, and the Docker build
# records (48 piled up) are not created at all.
problems=$(
  grep -q 'DOCKER_BUILD_RECORD_UPLOAD: "false"' "$WF/_backend.yml" || echo "_backend.yml: Docker build records are not switched off (DOCKER_BUILD_RECORD_UPLOAD)"
  awk '/uses: actions\/upload-artifact/ { if (prev !~ /github\.event\.repository\.private/) print "_android.yml:" FNR ": the bundle artifact is not limited to a private repository" } { if ($0 !~ /^ *uses:/) prev = $0 }' "$WF/_android.yml"
  grep -l 'upload-artifact' "$WF"/release.yml "$WF"/_backend.yml "$WF"/_web.yml "$WF"/pr-gate.yml "$WF"/pr-rules.yml 2>/dev/null | sed 's|.*/|&: uploads a run artifact (public on a public repository)|'
)
result "run artifacts: the signed bundle only while private, no Docker build records" "$problems"

# A manual Android run can promote an existing build; it must not rebuild for production.
problems=$(
  grep -q 'play.sh" promote' "$WF/_android.yml" || echo "_android.yml: no promote mode"
  grep -qE 'track: internal' "$WF/_android.yml" || echo "_android.yml: a build does not go to the internal track"
  grep -qE 'track: \$\{\{' "$WF/_android.yml" && echo "_android.yml: a build chooses its own track (only promote may reach alpha, beta or production)"
)
result "Android: a build goes to internal, only promote reaches other tracks (no rebuild for production)" "$problems"

# A Netlify deploy replaces the whole site, so a deploy without the Windows installer deletes the live
# download (/downloads/Yigly-Setup-x64.exe). CI builds none (Windows minutes): the web release carries
# the live installer forward, checked against its published SHA-256, and the smoke test checks it is
# still there. New installers come from deploy-web.ps1 -WindowsInstaller.
w="$WF/_web.yml"
problems=$(
  grep -qF 'windows-latest' "$w" && echo "_web.yml: builds on a Windows runner (carry the live installer forward instead)"
  grep -qF 'name: Carry the live Windows installer forward' "$w" || echo "_web.yml: no step carries the live installer forward"
  grep -qF '[ "$hash" = "$want" ]' "$w" || echo "_web.yml: the carried installer is not checked against its published SHA-256"
  grep -qF 'public/downloads' "$w" || echo "_web.yml: installer is not copied into Web/landing/public/downloads"
  grep -qF 'NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL=/downloads/' "$w" || echo "_web.yml: NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL is not set"
  grep -qF '/downloads/Yigly-Setup-x64.exe' "$w" || echo "_web.yml: smoke test does not check the installer URL"
)
result "the web release carries the live Windows installer forward without a Windows build" "$problems"

# Build Desktop is manual only (2026-12-02): the installer is published from a maintainer's PC.
on_block=$(awk '/^on:/{p=1;next} p&&/^[a-z]/{exit} p{print}' "$WF/build-desktop.yml")
result "Build Desktop runs only by hand" "$(grep -qE '^  (push|pull_request)' <<<"$on_block" && echo "build-desktop.yml: has a push or pull_request trigger")"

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

# The PR Gate runs nothing on drafts (the promotion PR stays a draft while develop collects work), and its
# app jobs still run when the scan job reports a problem (so one run lists everything), but not after a cancel.
gate="$WF/pr-gate.yml"
problems=$(
  grep -qF 'if: ${{ !github.event.pull_request.draft }}' "$gate" || echo "pr-gate.yml: the changes (scan) job must skip drafts"
  grep -qF 'if: ${{ always() && !github.event.pull_request.draft }}' "$gate" || echo "pr-gate.yml: the PR Gate job must skip drafts"
  awk '/^    needs: changes$/ { n = FNR; next }
       n && FNR == n + 1 { if (index($0, "    if: ${{ !cancelled() && ") != 1) print "pr-gate.yml:" FNR ": a job that needs changes must use if: ${{ !cancelled() && ... }}"; n = 0 }' "$gate"
)
result "PR Gate skips drafts; app jobs run after a failed scan but not after a cancel" "$problems"

# Release model (2026-12-09): only the develop -> main promotion PR (or a hotfix/* PR) runs CI. Feature,
# fix and Dependabot PRs go into develop and run no workflow at all.
problems=$(for f in pr-gate.yml pr-rules.yml; do
  on_block=$(awk '/^on:/{p=1;next} p&&/^[a-z]/{exit} p{print}' "$WF/$f")
  grep -qE '^    branches:' <<<"$on_block" && grep -qE '^      - main$' <<<"$on_block" || echo "$f: pull_request must be limited to branches: [main]"
  grep -qE '^  (push|schedule|workflow_dispatch):' <<<"$on_block" && echo "$f: has a trigger other than pull_request into main"
done)
result "the PR workflows run only for pull requests into main" "$problems"

problems=$(
  grep -qF 'HEAD_REF: ${{ github.head_ref }}' "$gate" || echo "pr-gate.yml: the source-branch step must read the branch name through env"
  grep -qF 'develop|hotfix/*)' "$gate" || echo "pr-gate.yml: the source-branch step must allow only develop and hotfix/*"
  grep -qF 'SOURCE: ${{ steps.source.outcome }}' "$gate" || echo "pr-gate.yml: the Result step must fail on a wrong source branch"
)
result "PR Gate fails a PR into main that does not come from develop or hotfix/*" "$problems"

# Security review 2026-12-09: a fork can name its branch develop or hotfix/x, so the repository must match;
# a web preview has its own queue (it must not replace a waiting production deploy); the installer
# version written to GITHUB_ENV is anchored (no second line); a version_code override is bounded.
problems=$(
  grep -qF 'HEAD_REPO: ${{ github.event.pull_request.head.repo.full_name }}' "$gate" || echo "pr-gate.yml: the source step must read the head repository (a fork can call its branch develop)"
  grep -qF '[ "$HEAD_REPO" != "$THIS_REPO" ]' "$gate" || echo "pr-gate.yml: the source step must refuse a PR from another repository"
  grep -qF "group: \${{ inputs.prod && 'web-deploy' || format('web-preview-{0}', github.ref) }}" "$WF/_web.yml" || echo "_web.yml: a draft preview must not share the production web-deploy queue"
  grep -qE 'version =~ \^\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$ ' "$WF/_web.yml" || echo "_web.yml: the installer version check must end in \$ (a newline would reach GITHUB_ENV)"
  grep -qF 'check-version "$code" "$name" "$((next + 100))"' "$WF/_android.yml" || echo "_android.yml: a versionCode override must be bounded by Play's next code"
)
result "a fork cannot pass the source check, previews have their own queue, version inputs are bounded" "$problems"

# Actions minutes (2026-11-17): the AI review skips Dependabot PRs (no access to the Claude secret,
# so the job could only print "skipped"), and still skips drafts and fork PRs.
review_if=$(awk '/^  ai-review:$/ { inj = 1 } inj && /^    if:/ { on = 1 } on { print } on && /^    runs-on:/ { exit }' "$gate")
problems=$(
  grep -qF "github.event.pull_request.user.login != 'dependabot[bot]'" <<<"$review_if" || echo "pr-gate.yml: the ai-review job must skip Dependabot PRs"
  grep -qF '!github.event.pull_request.draft' <<<"$review_if" || echo "pr-gate.yml: the ai-review job must skip drafts"
  grep -qF 'github.event.pull_request.head.repo.full_name == github.repository' <<<"$review_if" || echo "pr-gate.yml: the ai-review job must skip fork PRs"
)
result "AI review skips drafts, fork PRs and Dependabot PRs" "$problems"

# The promotion PR runs the tests of every area it changes, once, on Linux. Desktop (a Windows runner)
# is tested in the author's local gate and, when it changed, proven by the receipt line PR Rules asks for.
problems=$(
  for job in backend web android ios extension analytics; do
    cond=$(awk -v j="  $job:" '$0 == j { inj = 1; next } inj && /^    if:/ { print; exit }' "$gate")
    grep -qF "needs.changes.outputs.$job == 'true'" <<<"$cond" || echo "pr-gate.yml: the $job job must run when its area changes"
    grep -qF 'dependabot' <<<"$cond" && echo "pr-gate.yml: the $job job must not be limited to Dependabot PRs"
  done
  grep -qE '^  desktop:' "$gate" && echo "pr-gate.yml: has a desktop job (a Windows runner bills double; Desktop is tested in the local gate)"
  grep -qF 'HEAD: ${{ github.event.pull_request.head.sha }}' "$WF/pr-rules.yml" || echo "pr-rules.yml: the description check needs HEAD to check the local gate line"
)
result "PR Gate: every changed area is tested on Linux; Desktop is covered by the local gate line" "$problems"

# Actions minutes (2026-12-09): `playwright install --with-deps` ran apt-get on every run and once spent
# 12 minutes on a slow Ubuntu mirror. Only the browser is downloaded, and a stall fails fast.
extension_job=$(awk '$0 == "  extension:" { inj = 1; print; next } inj && /^  [a-z_-]+:$/ { exit } inj' "$gate")
problems=$(
  grep -v '^ *#' <<<"$extension_job" | grep -qF -- '--with-deps' && echo "pr-gate.yml: the extension job must not install system packages on every run"
  [ "$(grep -cE '^        timeout-minutes: [0-9]+$' <<<"$extension_job")" -ge 2 ] || echo "pr-gate.yml: the browser install and the e2e steps each need timeout-minutes"
)
result "Extension e2e: no apt-get on every run, and a stalled step fails fast" "$problems"

# Actions minutes (2026-12-09): compiling harper-core from scratch was about 6 of the Android job's 9
# minutes. The release build on main saves the cache that the next release PR restores.
problems=$(
  for f in "$gate" "$WF/_android.yml"; do
    grep -qF 'uses: actions/cache@' "$f" && grep -qF 'Android/harper-native/target' "$f" || echo "$(basename "$f"): does not cache the Rust build (Android/harper-native/target)"
  done
)
result "Android builds reuse the compiled Rust code" "$problems"

# Dependabot PRs go into develop, which runs no workflow, so they cost no Actions minutes.
dep=.github/dependabot.yml
updates=$(grep -c '^  - package-ecosystem:' "$dep")
targets=$(grep -c '^    target-branch: develop$' "$dep")
result "every Dependabot update targets develop" "$([ "$updates" = "$targets" ] || echo "dependabot.yml: $targets of $updates updates have target-branch: develop")"

# The AI review failed silently for weeks (7 Nov – 2 Dec 2026): a run without a verdict must say so
# on the PR.
problems=$(grep -qF 'gh pr comment "$PR" --body "$body"' "$gate" || echo "pr-gate.yml: the AI review does not comment on the PR when it gets no verdict")
# The reason is Claude Code's own error text: strip @ so it can never mention (notify) anyone.
grep -qF 'gsub("[\r\n`@]"; " ")' "$gate" || problems="$problems${problems:+
}pr-gate.yml: the AI review failure reason does not strip @ (an @name in it would notify someone)"
result "AI review reports a failed run on the PR" "$problems"

# Local gate on Windows (2026-11-27): Git Bash rewrites container paths such as `-w /src/...` into
# Windows paths, so every `docker run` in the gate must turn that off.
problems=$(grep -n 'docker run' "$ROOT/.github/scripts/pr-gate.sh" | grep -vF 'env MSYS_NO_PATHCONV=1 docker run' || true)
result "pr-gate.sh runs docker with MSYS_NO_PATHCONV=1 (Git Bash path rewriting)" "$problems"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
