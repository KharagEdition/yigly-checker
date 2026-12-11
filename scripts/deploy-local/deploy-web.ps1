# Deploy the website (Web/landing) to Netlify production from this PC.
# Use when GitHub Actions cannot run (billing block) or a deploy must go out now.
# Full rules and pitfalls: docs/engineering/LOCAL-DEPLOY.md
#
# The person deploying must be signed in to Netlify in THIS terminal:  npx netlify-cli@27.16.2 login
# An AI agent usually cannot see that login, so it asks the user to run this script instead.
#
#   .\scripts\deploy-local\deploy-web.ps1              # deploy origin/main
#   .\scripts\deploy-local\deploy-web.ps1 -Ref <sha>   # a specific commit that is on origin/main
#
# Windows installer: every deploy replaces the whole site, so each one must ship the installer again.
# By default the newest Desktop\src-tauri\target\release\bundle\nsis\Yigly_*_x64-setup.exe of this
# checkout is copied to /downloads/Yigly-Setup-x64.exe (never committed to git).
#   -WindowsInstaller <path>   ship this installer instead
#   -NoWindowsInstaller        ship none (the home page then says the Windows download is coming soon)
param([string]$Ref = 'origin/main', [string]$WindowsInstaller = '', [switch]$NoWindowsInstaller)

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

# After the repository variables, so the shipped installer wins over any NEXT_PUBLIC_WINDOWS_* there.
$installer = $null
if (-not $NoWindowsInstaller) {
    if (-not $WindowsInstaller) {
        $found = Find-WindowsInstaller
        if (-not $found) {
            throw 'No Windows installer found in Desktop\src-tauri\target\release\bundle\nsis. Build it (cd Desktop; npm run tauri build), pass -WindowsInstaller <path>, or pass -NoWindowsInstaller to deploy without one (the live download then disappears).'
        }
        $WindowsInstaller = $found.FullName
    }
    $installer = Copy-WindowsInstaller $WindowsInstaller $landing
    Write-Host "Windows installer $($installer.Version), $($installer.Size) bytes, SHA-256 $($installer.Sha256)"
    Write-Host "  from $($installer.Source)"
} else {
    Write-Host 'No Windows installer in this deploy: the home page will say the Windows download is coming soon.'
    foreach ($n in 'NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL', 'NEXT_PUBLIC_WINDOWS_INSTALLER_VERSION', 'NEXT_PUBLIC_WINDOWS_INSTALLER_SIZE', 'NEXT_PUBLIC_WINDOWS_INSTALLER_SHA256') {
        Remove-Item "env:$n" -ErrorAction SilentlyContinue
    }
}

Push-Location $landing
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
}
finally { Pop-Location }

# Netlify site ID by domain (the project name "yiglychecker" is NOT accepted as an ID).
# Run through cmd with file redirects: Windows PowerShell 5.1 mangles or throws on native stderr.
$sites = $null
$outFile = Join-Path $env:TEMP 'yigly-netlify-sites.json'
$errFile = Join-Path $env:TEMP 'yigly-netlify-sites.err'
cmd /c "npx --yes $($script:NetlifyCli) api listSites > `"$outFile`" 2> `"$errFile`""
$code = $LASTEXITCODE
$raw = if (Test-Path $outFile) { Get-Content $outFile -Raw } else { '' }
$err = if (Test-Path $errFile) { Get-Content $errFile -Raw } else { '' }
Remove-Item $outFile, $errFile -Force -ErrorAction SilentlyContinue
try {
    $start = if ($raw) { $raw.IndexOf('[') } else { -1 }
    if ($start -ge 0) { $sites = $raw.Substring($start) | ConvertFrom-Json }
} catch { Write-Host "Could not parse the site list: $($_.Exception.Message)" }
if (-not $sites) {
    Write-Host "netlify api listSites exit code: $code"
    Write-Host "stderr: $err"
    if ($raw) { Write-Host "stdout (start): $($raw.Substring(0, [Math]::Min(300, $raw.Length)))" }
    throw 'Could not read your Netlify sites (details above). If it says Unauthorized or not logged in, run: npx netlify-cli@27.16.2 login'
}
# The site answers on yigly.app and the old yiglychecker.kharagedition.com (a domain alias once
# yigly.app is the primary domain), so look for either as the primary domain or an alias.
$yiglyHosts = @('yigly.app', 'www.yigly.app', 'yiglychecker.kharagedition.com')
$site = $sites | Where-Object {
    ($yiglyHosts -contains $_.custom_domain) -or (@($_.domain_aliases) | Where-Object { $yiglyHosts -contains $_ })
} | Select-Object -First 1
if (-not $site) { $site = $sites | Where-Object { $_.name -eq 'yiglychecker' } | Select-Object -First 1 }
if (-not $site) { $sites | Select-Object name, id, url | Format-Table; throw 'Could not find the yiglychecker site in your Netlify account.' }
$env:NETLIFY_SITE_ID = $site.id

# Same command CI runs: build + upload in ONE `netlify deploy`, from the repo root so netlify.toml applies.
Push-Location $work
try {
    # npx.cmd, not npx: npm's npx.ps1 re-evaluates "$script:..." arguments in its own scope and fails.
    $global:LASTEXITCODE = 1
    npx.cmd --yes $script:NetlifyCli deploy --prod --context production --message "local deploy $short"
    if ($LASTEXITCODE -ne 0) { throw 'netlify deploy failed. The live site is unchanged.' }
}
finally { Pop-Location }

# Verify like CI: the page and one of its scripts must load. On the site's primary domain as Netlify
# reports it: the old host before yigly.app is connected, yigly.app after (the old host then
# redirects pages, so checking it would test the redirect, not the deploy).
$liveHost = if ($site.custom_domain) { $site.custom_domain } else { 'yiglychecker.kharagedition.com' }
$live = "https://$liveHost"
$page = Invoke-WebRequest "$live/" -UseBasicParsing -TimeoutSec 30
$asset = [regex]::Match($page.Content, '/_next/static/[^"]+\.js').Value
if (-not $asset) { throw 'Live page references no /_next/static script.' }
$js = Invoke-WebRequest "$live$asset" -UseBasicParsing -TimeoutSec 30
if ($installer) {
    $exe = Invoke-WebRequest "$live/downloads/$($script:InstallerName)" -Method Head -UseBasicParsing -TimeoutSec 60
    $len = [int64]"$($exe.Headers['Content-Length'])"
    if ($exe.StatusCode -ne 200) { throw "Installer URL returned $($exe.StatusCode)." }
    if ($len -and $len -ne $installer.Size) { throw "Installer on the site is $len bytes, expected $($installer.Size)." }
    Write-Host "OK: installer $($installer.Version) live at /downloads/$($script:InstallerName)."
}
Write-Host "OK: $live $($page.StatusCode), script $($js.StatusCode). Deployed $short at $(Get-DeployStamp)."
Write-Host 'Roll back: Netlify dashboard > Deploys > pick the previous deploy > Publish deploy.'
