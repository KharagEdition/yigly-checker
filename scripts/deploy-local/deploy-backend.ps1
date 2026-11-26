# Deploy the backend (backend/) to Heroku production from this PC.
# Use when GitHub Actions cannot run (billing block) or a deploy must go out now.
# Full rules and pitfalls: docs/engineering/LOCAL-DEPLOY.md
#
# Needs: Docker Desktop running, and a Heroku login in this terminal:  npx heroku@latest login
#   .\scripts\deploy-local\deploy-backend.ps1              # deploy origin/main
#   .\scripts\deploy-local\deploy-backend.ps1 -Ref <sha>   # a specific commit that is on origin/main
param([string]$Ref = 'origin/main')

. "$PSScriptRoot\common.ps1"
$app = if ($env:HEROKU_APP_NAME) { $env:HEROKU_APP_NAME } else { 'yiglychecker-api' }
$image = "registry.heroku.com/$app/web"
$sha = Resolve-DeploySha $Ref
$short = $sha.Substring(0, 8)
Write-Host "Deploying backend $short from origin/main to Heroku app $app"

docker version --format '{{.Server.Version}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker is not running. Start Docker Desktop (see LOCAL-DEPLOY.md if it will not start).' }

$who = npx --yes heroku@latest auth:whoami 2>$null
if ($LASTEXITCODE -ne 0) { throw 'Not signed in to Heroku. Run: npx heroku@latest login' }
Write-Host "Heroku account: $who"

# container:login handles the registry login; piping a raw API token into `docker login` is rejected (401).
npx --yes heroku@latest container:login | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'heroku container:login failed.' }

$before = npx --yes heroku@latest releases -a $app -n 1 2>$null | Select-Object -Last 1
Write-Host "Current release: $before"

$work = Join-Path $env:TEMP 'yigly-deploy-backend'
Export-Commit $sha $work

# Heroku's registry only accepts Docker v2 schema 2 manifests: no OCI media types, no attestations.
docker buildx build --platform linux/amd64 --provenance=false --sbom=false `
    --output "type=image,name=$image,push=true,oci-mediatypes=false" (Join-Path $work 'backend')
if ($LASTEXITCODE -ne 0) { throw 'Image build or push failed. The live app is unchanged.' }

# If the image is identical to what runs now (e.g. only tests/docs changed) Heroku says so and does nothing.
npx --yes heroku@latest container:release web -a $app
if ($LASTEXITCODE -ne 0) { throw 'Release failed. Check: npx heroku@latest releases -a ' + $app }

$url = (npx --yes heroku@latest apps:info -a $app --json | ConvertFrom-Json).app.web_url.TrimEnd('/')
$ok = $false
for ($i = 0; $i -lt 12 -and -not $ok; $i++) {
    Start-Sleep 10
    try { $ok = (Invoke-WebRequest "$url/health" -UseBasicParsing -TimeoutSec 20).StatusCode -eq 200 } catch { $ok = $false }
}
npx --yes heroku@latest releases -a $app -n 3
npx --yes heroku@latest ps -a $app
if (-not $ok) {
    throw "Health check failed. Roll back NOW: npx heroku@latest releases:rollback -a $app  (goes to the previous release)"
}
Write-Host "OK: $url/health is 200. Deployed $short at $(Get-DeployStamp)."
Write-Host "Roll back if needed: npx heroku@latest releases:rollback -a $app"
