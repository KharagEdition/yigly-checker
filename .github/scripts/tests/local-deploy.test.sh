#!/usr/bin/env bash
# Guards scripts/deploy-local/*.ps1 (local deploys that skip the CI deploy guard).
# Static checks only: nothing here talks to Heroku, Netlify or Docker.
# Run: bash .github/scripts/tests/local-deploy.test.sh
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
D="$ROOT/scripts/deploy-local"
fail=0
ok()  { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; fail=1; }
has() { grep -qE -- "$2" "$1" && ok "$3" || bad "$3"; }
lacks() { grep -qE -- "$2" "$1" && bad "$3" || ok "$3"; }

for f in common deploy-web deploy-backend; do
  [ -f "$D/$f.ps1" ] && ok "$f.ps1 exists" || bad "$f.ps1 exists"
done
[ -f "$ROOT/docs/engineering/LOCAL-DEPLOY.md" ] && ok "runbook exists" || bad "runbook exists"

# The CI deploy guard does not run locally, so the scripts must refuse anything not on origin/main.
has "$D/common.ps1" 'merge-base --is-ancestor' "refuses commits that are not on origin/main"
has "$D/deploy-web.ps1" 'Resolve-DeploySha' "web script uses the origin/main check"
has "$D/deploy-backend.ps1" 'Resolve-DeploySha' "backend script uses the origin/main check"

# Pitfalls we hit once; keep them fixed.
has "$D/deploy-backend.ps1" 'container:login' "backend logs in with heroku container:login (raw token gives 401)"
has "$D/deploy-backend.ps1" 'oci-mediatypes=false' "backend image uses Docker v2 manifests"
has "$D/deploy-backend.ps1" '/health' "backend checks /health after release"
has "$D/deploy-web.ps1" 'listSites' "web looks up the Netlify site ID (the name is not accepted)"
has "$D/common.ps1" 'archive --format=zip' "export uses zip, not a binary pipe"
# Windows PowerShell 5.1 pitfalls hit on 2026-11-25 (see LOCAL-DEPLOY.md "Pitfalls").
has "$D/deploy-web.ps1" 'npx\.cmd --yes \$script:NetlifyCli deploy' "web deploys through npx.cmd (npx.ps1 cannot read script-scope variables)"
lacks "$D/deploy-web.ps1" '^[[:space:]]*npx --yes \$script:' "no bare npx with a script-scope variable argument"
has "$D/deploy-web.ps1" 'LASTEXITCODE = 1' "deploy step resets the exit code so a failed deploy cannot report OK"
has "$D/deploy-web.ps1" 'cmd /c .*listSites' "site lookup runs through cmd with redirects and shows the real error"
lacks "$D/deploy-web.ps1" '\$home\b' "web script does not use reserved \$home"

# No secrets or tokens in the scripts or the runbook.
for f in "$D"/*.ps1 "$ROOT/docs/engineering/LOCAL-DEPLOY.md"; do
  lacks "$f" '(nfp_|HRKU-|AIza|sk-[A-Za-z0-9]{20}|NETLIFY_AUTH_TOKEN *=|HEROKU_API_KEY *=)' "no token in $(basename "$f")"
done

# Same Netlify CLI version as the workflow.
wf=$(grep -oE 'netlify-cli@[0-9.]+' "$ROOT/.github/workflows/deploy-web.yml" | head -1)
sc=$(grep -oE "netlify-cli@[0-9.]+" "$D/common.ps1" | head -1)
[ -n "$wf" ] && [ "$wf" = "$sc" ] && ok "netlify-cli version matches deploy-web.yml ($wf)" || bad "netlify-cli version matches deploy-web.yml ($wf vs $sc)"

# PowerShell parses them (skipped when no PowerShell is installed).
ps=$(command -v pwsh || command -v powershell.exe || true)
if [ -n "$ps" ]; then
  for f in common deploy-web deploy-backend; do
    p=$(cd "$D" && pwd -W 2>/dev/null || pwd)/$f.ps1
    n=$("$ps" -NoProfile -Command "\$e=\$null;[void][System.Management.Automation.Language.Parser]::ParseFile('$p',[ref]\$null,[ref]\$e);\$e.Count" 2>/dev/null | tr -d '\r')
    [ "$n" = "0" ] && ok "$f.ps1 parses" || bad "$f.ps1 parses (errors: ${n:-?})"
  done
else
  echo "skip - no PowerShell to parse the scripts"
fi

exit $fail
