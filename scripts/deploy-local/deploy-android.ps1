# Build a signed Android release bundle (.aab) from this PC, ready to upload in Play Console.
# Use when GitHub Actions cannot run (billing block) or a release must go out now.
# Full rules and pitfalls: docs/engineering/LOCAL-DEPLOY.md
#
# Needs, once per PC (never in the repo, never pasted into chat):
#   %USERPROFILE%\.yigly-keys\yigly_checker.jks        the Play UPLOAD key (from the team that holds it)
#   %USERPROFILE%\.yigly-keys\keystore.properties      storeFile=..., storePassword=..., keyAlias=key0
#   amplitudeApiKey=... in %USERPROFILE%\.gradle\gradle.properties (or $env:AMPLITUDE_API_KEY)
#   JDK 17 (Gradle 8.14 cannot run on Android Studio's bundled Java 25) and the Android SDK.
#
#   .\scripts\deploy-local\deploy-android.ps1                     # origin/main, next version code
#   .\scripts\deploy-local\deploy-android.ps1 -VersionCode 80     # a code you choose (must be higher than Play's)
#   .\scripts\deploy-local\deploy-android.ps1 -Ref <sha>          # a specific commit that is on origin/main
#   -NoAmplitude   build without the analytics key on purpose (Amplitude is then off in that release)
#
# The upload itself is done by a person in Play Console (Test and release > Testing > Internal testing >
# Create new release): the Play service-account key lives only in GitHub secrets.
param(
    [string]$Ref = 'origin/main',
    [int]$VersionCode = 0,
    [string]$VersionName = '',
    [string]$KeystoreProperties = (Join-Path $env:USERPROFILE '.yigly-keys\keystore.properties'),
    [switch]$NoAmplitude
)

. "$PSScriptRoot\common.ps1"
$sha = Resolve-DeploySha $Ref
$short = $sha.Substring(0, 8)
$keysDir = Split-Path $KeystoreProperties -Parent
$lastFile = Join-Path $keysDir 'android-last-version-code.txt'

# ---- Signing: read the properties file into this process's environment only (build.gradle.kts reads
# ANDROID_KEYSTORE_*). Values are never printed.
if (-not (Test-Path $KeystoreProperties -PathType Leaf)) {
    throw "No $KeystoreProperties. Create it with storeFile=, storePassword=, keyAlias= (see docs/engineering/LOCAL-DEPLOY.md, Android)."
}
$props = @{}
foreach ($line in Get-Content $KeystoreProperties) {
    if ($line -match '^\s*([A-Za-z]+)\s*=\s*(.*?)\s*$') { $props[$Matches[1]] = $Matches[2] }
}
foreach ($k in 'storeFile', 'storePassword', 'keyAlias') {
    if (-not $props[$k]) { throw "$KeystoreProperties has no $k." }
}
if (-not (Test-Path $props.storeFile -PathType Leaf)) { throw "Keystore not found: $($props.storeFile)" }
$env:ANDROID_KEYSTORE_PATH = $props.storeFile
$env:ANDROID_KEYSTORE_PASSWORD = $props.storePassword
$env:ANDROID_KEY_ALIAS = $props.keyAlias
if ($props.keyPassword) { $env:ANDROID_KEY_PASSWORD = $props.keyPassword } else { Remove-Item env:ANDROID_KEY_PASSWORD -ErrorAction SilentlyContinue }

# ---- Amplitude: CI bakes it from a secret; a release without it silently loses analytics.
$gradleProps = Join-Path $env:USERPROFILE '.gradle\gradle.properties'
$hasAmplitude = [bool]$env:AMPLITUDE_API_KEY -or ((Test-Path $gradleProps) -and (Select-String -Path $gradleProps -Pattern '^\s*amplitudeApiKey\s*=\s*\S' -Quiet))
if (-not $hasAmplitude -and -not $NoAmplitude) {
    throw "No Amplitude key: add amplitudeApiKey=<key> to $gradleProps (Amplitude > project settings), or pass -NoAmplitude to ship without analytics."
}
if ($NoAmplitude) { Write-Host 'WARNING: building without the Amplitude key; analytics are off in this release.' }

# ---- JDK 17 and Android SDK.
function Get-JavaMajor([string]$javaHome) {
    $rel = Join-Path $javaHome 'release'
    if (-not (Test-Path $rel)) { return 0 }
    $m = Select-String -Path $rel -Pattern 'JAVA_VERSION="(\d+)' | Select-Object -First 1
    if ($m) { return [int]$m.Matches[0].Groups[1].Value } else { return 0 }
}
if (-not $env:JAVA_HOME -or (Get-JavaMajor $env:JAVA_HOME) -ne 17) {
    $jdk = Get-ChildItem 'C:\Program Files\*\jdk-17*', 'C:\Program Files\Java\*17*' -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $jdk) { throw 'JDK 17 not found. Install Microsoft OpenJDK 17 (Gradle 8.14 cannot use Java 25).' }
    $env:JAVA_HOME = $jdk.FullName
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path $env:ANDROID_HOME)) { throw "Android SDK not found at $($env:ANDROID_HOME). Set ANDROID_HOME." }

# ---- Version code: higher than both the last CI upload and the last local build.
if ($VersionCode -le 0) {
    $ci = 0
    # CI uploads happen in the Release workflow (a web-only release has no Android line, so look back a
    # few runs); deploy-android.yml is the workflow it replaced on 2026-12-09.
    foreach ($workflowFile in 'release.yml', 'deploy-android.yml') {
        $runs = gh run list -R $script:RepoSlug --workflow $workflowFile --status success --limit 10 --json databaseId 2>$null | ConvertFrom-Json
        if ($LASTEXITCODE -ne 0 -or -not $runs) { continue }
        foreach ($run in $runs) {
            $log = gh run view $run.databaseId -R $script:RepoSlug --log 2>$null | Select-String -Pattern 'versionCode=(\d+)' | Select-Object -First 1
            if ($log) { $ci = [Math]::Max($ci, [int]$log.Matches[0].Groups[1].Value); break }
        }
    }
    $local = if (Test-Path $lastFile) { [int](Get-Content $lastFile -Raw).Trim() } else { 0 }
    if ($ci -eq 0 -and $local -eq 0) { throw 'Cannot tell the last version code. Look in Play Console > App bundle explorer and pass -VersionCode <highest + 1>.' }
    $VersionCode = [Math]::Max($ci, $local) + 1
    Write-Host "Last version code: CI $ci, this PC $local. Using $VersionCode (Play rejects it if someone uploaded a higher one; then pass -VersionCode)."
}
if (-not $VersionName) { $VersionName = "1.$VersionCode" }   # same convention as _android.yml
if ($VersionName -notmatch '^[0-9A-Za-z.\-]+$') { throw "Bad version name: $VersionName" }

# ---- Build from a clean export of the commit, with the same Gradle command as CI.
$work = Join-Path $env:TEMP 'yigly-deploy-android'
Write-Host "Building Android $VersionName ($VersionCode) from $short with JDK $($env:JAVA_HOME)"
Export-Commit $sha $work
$android = Join-Path $work 'Android\YiglyChecker'
Push-Location $android
try {
    $global:LASTEXITCODE = 1
    & .\gradlew.bat '-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g' "-PversionCode=$VersionCode" "-PversionName=$VersionName" :app:testReleaseUnitTest :app:bundleRelease --console=plain
    if ($LASTEXITCODE -ne 0) { throw 'Gradle failed (tests or build). Nothing was produced; fix main first.' }
}
finally {
    Pop-Location
    # Signing is done: do not leave the keystore password in this PowerShell window's environment.
    Remove-Item env:ANDROID_KEYSTORE_PASSWORD, env:ANDROID_KEY_PASSWORD -ErrorAction SilentlyContinue
}

# ---- The bundle must be signed by Play's upload key, never the debug fallback.
$aab = Join-Path $android 'app\build\outputs\bundle\release\app-release.aab'
if (-not (Test-Path $aab)) { throw "No bundle at $aab." }
$expected = ((Get-RepoVariables) | Where-Object { $_.name -eq 'PLAY_UPLOAD_KEY_SHA1' }).value
if (-not $expected) { throw 'Repository variable PLAY_UPLOAD_KEY_SHA1 is missing.' }
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$cert = & $keytool -printcert -jarfile $aab | Select-String -Pattern 'SHA1:\s*(\S+)' | Select-Object -First 1
$actual = if ($cert) { $cert.Matches[0].Groups[1].Value } else { '' }
if ($actual.ToUpperInvariant() -ne $expected.ToUpperInvariant()) {
    throw "Bundle is signed with '$actual', Play expects '$expected'. Wrong keystore; do not upload."
}

# ---- Hand over: bundle + R8 mapping in Downloads, and remember the code.
$out = Join-Path $env:USERPROFILE "Downloads\yigly-$VersionName"
New-Item -ItemType Directory -Path $out -Force | Out-Null
Copy-Item $aab (Join-Path $out "yigly-$VersionName-release.aab") -Force
$mapping = Join-Path $android 'app\build\outputs\mapping\release\mapping.txt'
if (Test-Path $mapping) { Copy-Item $mapping $out -Force }
[IO.File]::WriteAllText($lastFile, "$VersionCode`n")

Write-Host ''
Write-Host "OK: $VersionName ($VersionCode) from $short, signed with the upload key ($actual)."
Write-Host "Bundle: $out\yigly-$VersionName-release.aab"
Write-Host 'Upload: Play Console > Test and release > Testing > Internal testing > Create new release > add the .aab > Next > Save and publish.'
Write-Host 'Then App bundle explorer > this version > upload mapping.txt (readable crash reports).'
Write-Host 'Roll back: Play cannot un-ship a version code; promote the previous release again, or fix forward with a higher code.'
