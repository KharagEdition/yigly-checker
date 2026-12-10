# iOS release (GitHub Actions)

iOS ships from the **Release** workflow, like Android: `.github/workflows/_ios.yml`, called by
`release.yml`. Xcode Cloud is retired (its workflow can be deleted in App Store Connect → the app →
Xcode Cloud). One-time setup (API key, certificate, profiles, Firebase plist, TestFlight group):
[`STORE-RELEASE-SETUP.md`](STORE-RELEASE-SETUP.md).

Status: **written, not yet run live.** The scripts are unit-tested (`.github/scripts/tests/`:
`appstore.test.mjs`, `ios-profile.test.mjs`, `ios-prepare.test.sh`); the archive and export run for
the first time on GitHub's macOS runner (see "First run").

## When it runs

| Run | What happens |
|---|---|
| Push to `main` that changes `iOS/**` or `shared/**` | a new signed build → **TestFlight** (internal testers). Never App Store review |
| Release by hand, `ios` = `testflight` | the same, even if nothing changed |
| Release by hand, `ios` = `submit` | **no rebuild**: the newest processed TestFlight build (or `ios_build`) goes on the App Store version and is submitted for review; Apple releases it automatically once approved |

It runs after the backend (and not after a failed one), only from `main`, after the deploy guard, and
only in `KharagEdition/yigly-checker`. The repository is public, so its standard macOS runner
(`xcode-27`) costs no Actions minutes; never a `-large`/`-xlarge` runner, which is always billed.

## Version numbers (nothing to bump)

| | How |
|---|---|
| Build number (`CURRENT_PROJECT_VERSION`) | the highest build of the app on App Store Connect + 1 (`appstore.mjs next-build`) |
| Version (`MARKETING_VERSION`) | `1.<build>`, the same convention as Android (`1.<versionCode>`) |
| `submit` | sets the App Store version's number to the submitted build's version |

`.github/scripts/ios-prepare.sh` writes them into the CI checkout's `iOS/project.yml` before XcodeGen
generates the project. Both targets' `info` properties in `project.yml` set `CFBundleShortVersionString`
and `CFBundleVersion` from these settings: without them XcodeGen writes a fixed `1.0` / `1` into the
Info.plists (checked by `ios-prepare.test.sh`). Nothing is committed, so `project.yml` keeps `0.1.0` / `1` for local builds. A
successful TestFlight run tags the commit `ios/v1.<build>`; a submit tags nothing (it built nothing).

## What a TestFlight run does

1. **Check iOS setup** (Linux, seconds): every secret and variable is set. On a push, anything missing
   skips iOS with a warning (no tag, so the next push retries); on a manual run it fails.
2. **Build & upload** (`xcode-27`, Xcode 27.2):
   - installs XcodeGen 2.46.0 (pinned, SHA-256 checked) and asks App Store Connect for the next build number
   - `ios-prepare.sh`: writes `Config/Secrets.xcconfig` (Team ID, reversed client ID) and
     `App/GoogleService-Info.plist` from secrets, sets the version, runs `xcodegen generate`
   - puts the Apple Distribution certificate in a throwaway keychain and checks both App Store profiles
     (`ios-profile.mjs`: expiry, App Store type, team, bundle ID, every entitlement the target needs)
   - archives `YiglyChecker` with manual signing, one profile per target, with the package versions of
     the committed `Package.resolved`; checks the app and keyboard carry the same version and build
   - exports the IPA, uploads it with `altool` (API key), and waits until App Store Connect lists the build
   - always deletes the keychain, the profiles, the key file and the secrets files. The IPA is never kept
     as a run artifact (anyone signed in to GitHub could download it from a public repository)
3. **TestFlight → testers** (Linux): waits until Apple has processed the build (up to 90 minutes), then
   makes sure the internal group (`Internal Test`, or `IOS_TESTFLIGHT_GROUP`) has it: nothing to do when
   the group has automatic distribution, otherwise the build is added to it.

Export compliance is answered in `Info.plist` (`ITSAppUsesNonExemptEncryption = NO`), so builds do not
wait on "Missing Compliance".

## Submitting to the App Store

Actions → **Release** → **Run workflow** on `main` → `ios` = `submit`. Optional: `ios_build` (a build
number; empty = the newest processed, unexpired TestFlight build) and `ios_whats_new` (What's New for every
language; empty = "Bug fixes and improvements." where a language has none).

`appstore.mjs submit` then: refuses if a submission is already waiting for or in review; creates or
updates the editable App Store version (number = the build's version, released automatically after
approval); attaches the build; fills What's New; creates (or reuses) the review submission and submits
it. The **first** submission needs the listing filled in by hand once
([STORE-RELEASE-SETUP.md §B5](STORE-RELEASE-SETUP.md#b5-the-first-app-store-submission)); Apple's refusal
is printed with that hint.

## First run: what to check

- *Check iOS setup* passes. If it names a secret, finish that step of the setup doc.
- *Build & upload* prints the highest build on App Store Connect and `YiglyChecker: 1.<n> (<n>)` and
  `YiglyKeyboard: 1.<n> (<n>)`.
- A profile error names the profile and what is wrong (expired, wrong bundle ID, missing App Group):
  make a new profile (setup B2) and set its secret again.
- The build reaches TestFlight, installs on a device, and the keyboard shows under Settings → General →
  Keyboard → Keyboards.

## Rollback

Builds cannot be deleted. Ship a newer build (fix on `develop`, release PR), or in App Store Connect
remove the version from review / from sale. TestFlight builds expire after 90 days.

## Not done here

- No tests in the release: YiglyCore's `swift test` ran in the PR Gate on the release PR (and in
  `pr-gate.sh local`).
- No fastlane and no cloud signing (the API key is App Manager; cloud signing needs Admin).
