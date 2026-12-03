# Shared helpers for the local deploy scripts. See docs/engineering/LOCAL-DEPLOY.md.
# Dot-sourced by deploy-web.ps1 and deploy-backend.ps1. Windows PowerShell 5.1 compatible.

# Native-command stderr (npm, heroku warnings) must not abort in PowerShell 5.1, so exit codes are checked by hand.
$ErrorActionPreference = 'Continue'
$script:RepoSlug = 'KharagEdition/yigly-checker'
$script:NetlifyCli = 'netlify-cli@27.16.2'   # keep in step with NETLIFY_CLI in .github/workflows/deploy-web.yml

function Get-RepoRoot {
    $root = git -C $PSScriptRoot rev-parse --show-toplevel
    if ($LASTEXITCODE -ne 0 -or -not $root) { throw 'Run this from inside the yigly-checker repository.' }
    return $root
}

# Resolve $Ref to a commit and refuse anything that is not already on origin/main.
# Local deploys skip the CI deploy guard, so this is the guard: only merged code ships.
function Resolve-DeploySha([string]$Ref) {
    $root = Get-RepoRoot
    git -C $root fetch origin main --quiet
    $sha = git -C $root rev-parse --verify "$Ref^{commit}" 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $sha) { throw "Cannot resolve '$Ref'." }
    git -C $root merge-base --is-ancestor $sha origin/main
    if ($LASTEXITCODE -ne 0) {
        throw "Refusing to deploy ${sha}: it is not on origin/main. Merge the pull request first (AGENTS.md: never ship unmerged code)."
    }
    return $sha
}

# Export a clean copy of the commit (no .git, no .env.local, no node_modules) into a folder outside the
# repo. Needed because the Netlify CLI finds the git root and, inside a worktree, builds the MAIN
# checkout instead. Zip + Expand-Archive because a PowerShell pipe corrupts binary tar output.
function Export-Commit([string]$Sha, [string]$Dest) {
    $root = Get-RepoRoot
    if (Test-Path $Dest) {
        if ($Dest -notlike "$env:TEMP*") { throw "Refusing to delete $Dest (not under TEMP)." }
        Remove-Item $Dest -Recurse -Force
    }
    New-Item -ItemType Directory -Path $Dest | Out-Null
    $zip = Join-Path $env:TEMP "yigly-$($Sha.Substring(0,8)).zip"
    git -C $root archive --format=zip -o $zip $Sha
    if ($LASTEXITCODE -ne 0) { throw 'git archive failed.' }
    Expand-Archive -Path $zip -DestinationPath $Dest -Force
    Remove-Item $zip -Force
}

# Public build-time values (not secrets) live in GitHub repository variables.
function Get-RepoVariables {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'GitHub CLI (gh) is needed to read repository variables.' }
    $json = gh variable list -R $script:RepoSlug --json name,value
    if ($LASTEXITCODE -ne 0) { throw "gh could not list variables. Run: gh auth status (active account must be 'uchihatashi')." }
    return ($json | ConvertFrom-Json)
}

function Get-DeployStamp { return (Get-Date -Format 'yyyy-MM-dd HH:mm') }

# ---- Windows installer on the website (Web/landing/public/downloads) ----
# The .exe is never committed: the web deploy copies a locally built installer into the exported
# site at deploy time and tells the build its version, size and SHA-256 (shown on the home page).
$script:InstallerName = 'Yigly-Setup-x64.exe'   # stable URL: /downloads/Yigly-Setup-x64.exe

# Newest Tauri NSIS build in this checkout, or $null.
function Find-WindowsInstaller {
    $root = Get-RepoRoot
    $dir = Join-Path $root 'Desktop\src-tauri\target\release\bundle\nsis'
    if (-not (Test-Path $dir)) { return $null }
    return Get-ChildItem $dir -Filter 'Yigly_*_x64-setup.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
}

# Copy $Installer to <landing>\public\downloads\Yigly-Setup-x64.exe (+ .sha256) and set the
# NEXT_PUBLIC_WINDOWS_* variables the build reads. Returns version, size and hash.
function Copy-WindowsInstaller([string]$Installer, [string]$Landing) {
    if (-not (Test-Path $Installer -PathType Leaf)) { throw "Installer not found: $Installer" }
    $file = Get-Item $Installer
    if ($file.Extension -ne '.exe') { throw "Not an .exe: $Installer" }
    $m = [regex]::Match($file.Name, '_(\d+\.\d+\.\d+)_')
    $version = if ($m.Success) { $m.Groups[1].Value } else { "$($file.VersionInfo.ProductVersion)".Trim() }
    if ($version -notmatch '^\d+\.\d+\.\d+') { throw "Cannot tell the installer's version from $($file.Name). Name it like Yigly_0.1.0_x64-setup.exe." }
    $hash = (Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()

    $downloads = Join-Path $Landing 'public\downloads'
    New-Item -ItemType Directory -Path $downloads -Force | Out-Null
    $dest = Join-Path $downloads $script:InstallerName
    Copy-Item $file.FullName $dest -Force
    # sha256sum format, so "certutil -hashfile" or "sha256sum -c" can check a download.
    [IO.File]::WriteAllText("$dest.sha256", "$hash  $($script:InstallerName)`n")
    # Version, size and hash for the next CI web deploy, which carries this installer forward
    # instead of building one (.github/workflows/deploy-web.yml).
    $meta = [ordered]@{ version = $version; size = $file.Length; sha256 = $hash } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText((Join-Path $downloads 'Yigly-Setup-x64.json'), "$meta`n")

    $env:NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL = "/downloads/$($script:InstallerName)"
    $env:NEXT_PUBLIC_WINDOWS_INSTALLER_VERSION = $version
    $env:NEXT_PUBLIC_WINDOWS_INSTALLER_SIZE = "$($file.Length)"
    $env:NEXT_PUBLIC_WINDOWS_INSTALLER_SHA256 = $hash
    return [pscustomobject]@{ Version = $version; Size = $file.Length; Sha256 = $hash; Source = $file.FullName }
}
