# Deploy the website (Web/landing) to Netlify production from this PC.
# Use when GitHub Actions cannot run (billing block) or a deploy must go out now.
# Full rules and pitfalls: docs/engineering/LOCAL-DEPLOY.md
#
# The person deploying must be signed in to Netlify in THIS terminal:  npx netlify-cli@27.16.2 login
# An AI agent usually cannot see that login, so it asks the user to run this script instead.
#
#   .\scripts\deploy-local\deploy-web.ps1              # deploy origin/main
#   .\scripts\deploy-local\deploy-web.ps1 -Ref <sha>   # a specific commit that is on origin/main
param([string]$Ref = 'origin/main')

. "$PSScriptRoot\common.ps1"
$sha = Resolve-DeploySha $Ref
$short = $sha.Substring(0, 8)
$work = Join-Path $env:TEMP 'yigly-deploy-web'
Write-Host "Deploying website $short from origin/main to Netlify production"

Export-Commit $sha $work
$landing = Join-Path $work 'Web\landing'

foreach ($v in Get-RepoVariables) {
    if ($v.name -like 'NEXT_PUBLIC_*') { Set-Item "env:$($v.name)" $v.value }
}

Push-Location $landing
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
}
finally { Pop-Location }

# Netlify site ID by domain (the project name "yiglychecker" is NOT accepted as an ID).
$sites = $null
try { $sites = npx --yes $script:NetlifyCli api listSites 2>$null | ConvertFrom-Json } catch { $sites = $null }
if (-not $sites) { throw 'Not signed in to Netlify. Run: npx netlify-cli@27.16.2 login' }
$site = $sites | Where-Object { $_.custom_domain -eq 'yiglychecker.kharagedition.com' } | Select-Object -First 1
if (-not $site) { $site = $sites | Where-Object { $_.name -eq 'yiglychecker' } | Select-Object -First 1 }
if (-not $site) { $sites | Select-Object name, id, url | Format-Table; throw 'Could not find the yiglychecker site in your Netlify account.' }
$env:NETLIFY_SITE_ID = $site.id

# Same command CI runs: build + upload in ONE `netlify deploy`, from the repo root so netlify.toml applies.
Push-Location $work
try {
    npx --yes $script:NetlifyCli deploy --prod --context production --message "local deploy $short"
    if ($LASTEXITCODE -ne 0) { throw 'netlify deploy failed. The live site is unchanged.' }
}
finally { Pop-Location }

# Verify like CI: the page and one of its scripts must load.
$page = Invoke-WebRequest 'https://yiglychecker.kharagedition.com/' -UseBasicParsing -TimeoutSec 30
$asset = [regex]::Match($page.Content, '/_next/static/[^"]+\.js').Value
if (-not $asset) { throw 'Live page references no /_next/static script.' }
$js = Invoke-WebRequest "https://yiglychecker.kharagedition.com$asset" -UseBasicParsing -TimeoutSec 30
Write-Host "OK: site $($page.StatusCode), script $($js.StatusCode). Deployed $short at $(Get-DeployStamp)."
Write-Host 'Roll back: Netlify dashboard > Deploys > pick the previous deploy > Publish deploy.'
