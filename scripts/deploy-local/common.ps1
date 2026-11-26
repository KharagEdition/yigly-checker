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
