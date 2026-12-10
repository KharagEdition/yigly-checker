# Deploying from a PC when CI cannot (read this before asking the user for tokens)

Normal path: merge a PR to `main` and the workflows in `.github/workflows/` deploy it
(see [`.github/README.md`](../../.github/README.md)). When GitHub Actions cannot run (billing block:
"recent account payments have failed or your spending limit needs to be increased") or a fix must go
out now, deploy the **backend and website** from a PC with the scripts below, and build a signed
Android bundle to upload in Play Console ([Android](#android-signed-bundle-uploaded-by-hand)).

## Rules

1. **Only code that is already on `origin/main`.** The scripts refuse any other commit. Never deploy
   an unmerged branch or uncommitted files. A local deploy skips the CI deploy guard, so this check
   is the guard.
2. **The user signs in; nobody pastes secrets.** Heroku and Netlify logins are interactive browser
   logins done by the user in their own terminal. Never ask for a Heroku/Netlify token or site ID in
   chat, never put tokens in `backend/.env` or any file, never echo them. (A chat once asked for
   "three things in `backend/.env`". That is wrong; the logins below are all that is needed.)
3. **Backend first, then web.** New clients rely on server changes (for example the offset fix), so a
   new client must not meet an old API. Then check the live result.
4. **Say what you did.** Report the commit deployed, the release version, and the live check results.
   If a step fails, say which and that production is unchanged (or what to roll back).
5. **Skip nothing silently.** The CI boot test with real config vars cannot run locally; say so.

## What the agent does

- Run the script yourself if the logins are visible to you: `heroku auth:whoami` prints an email.
- **Netlify:** an agent session often cannot see the user's Netlify login (`netlify status` says "Not
  logged in" while the user's own terminal is logged in). Do not ask for a token. Ask the user to run
  `deploy-web.ps1` in their terminal, then verify the live site yourself.
- Docker must be running for the backend (see Pitfalls if it will not start).

## Commands (PowerShell, from anywhere in the repo)

```powershell
npx --yes heroku@latest login                       # once; opens a browser
npx --yes netlify-cli@27.16.2 login                 # once; opens a browser
.\scripts\deploy-local\deploy-backend.ps1           # Heroku app yiglychecker-api
.\scripts\deploy-local\deploy-web.ps1               # Netlify site yiglychecker.kharagedition.com
```

Both take `-Ref <sha>` (must be on `origin/main`). Backend script: builds the image from a clean
export of the commit, pushes to `registry.heroku.com`, releases, waits for `/health` = 200, prints the
rollback command. Web script: exports a clean copy, installs, builds with the production public
variables from GitHub repository variables, deploys with `netlify deploy --prod`, then loads the page
and one of its scripts.

Check it worked: `https://yiglychecker-api-db06ea020fe1.herokuapp.com/health` is 200 and
`npx heroku@latest releases -a yiglychecker-api -n 3` shows a new release; the site returns 200 and
serves the new scripts.

**Then check the AI providers** (also after a CI deploy): a 200 from `/health` says nothing about
them. Follow [Check after every backend deploy](AI-PROVIDER-MONITORING.md#check-after-every-backend-deploy):
one new English and one new Tibetan check in the web app, both answered by OpenRouter in New Relic, and
no `refused our account` line in the Heroku logs. After a change to models, hosts, keys or AI
libraries, also [check every chain model](AI-PROVIDER-MONITORING.md#check-every-chain-model).

## Android (signed bundle, uploaded by hand)

`deploy-android.ps1` builds the same signed release bundle the Release workflow builds (unit tests + `bundleRelease`,
`versionName` = `1.<code>`), checks it is signed with Play's upload key (`PLAY_UPLOAD_KEY_SHA1`
repository variable), and puts `yigly-1.<code>-release.aab` + `mapping.txt` in
`%USERPROFILE%\Downloads\yigly-1.<code>\`. A person then uploads it in Play Console: **Test and
release > Testing > Internal testing > Create new release**, add the `.aab`, **Next > Save and
publish**; then **App bundle explorer** > that version > upload `mapping.txt`.

One-time setup on the PC (the user does this; never paste the password or key into chat):

1. Get the upload keystore (`yigly_checker.jks`, alias `key0`) from the team that holds it and put it in
   `%USERPROFILE%\.yigly-keys\` (outside every repo).
2. Create `%USERPROFILE%\.yigly-keys\keystore.properties` in your own terminal, so the password never
   shows on screen or in chat:
   ```powershell
   $s = Read-Host "Keystore password" -AsSecureString; $pw = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); "storeFile=$($env:USERPROFILE.Replace('\','/'))/.yigly-keys/yigly_checker.jks`nstorePassword=$pw`nkeyAlias=key0" | Out-File -Encoding ascii "$env:USERPROFILE\.yigly-keys\keystore.properties"; Remove-Variable pw, s
   ```
3. Add `amplitudeApiKey=<key>` to `%USERPROFILE%\.gradle\gradle.properties` (Amplitude > project
   settings). CI bakes it from a secret; without it the release has no analytics, so the script stops
   unless you pass `-NoAmplitude`.
4. Install JDK 17 (Microsoft OpenJDK 17). Gradle 8.14 fails on Android Studio's bundled Java 25 with
   only "What went wrong: 25.0.3".

```powershell
.\scripts\deploy-local\deploy-android.ps1                    # origin/main, next version code
.\scripts\deploy-local\deploy-android.ps1 -VersionCode 80    # if Play already has a higher code
```

- **Version code:** the script takes the higher of the last CI upload (Release → android log) and the last
  local build (`%USERPROFILE%\.yigly-keysndroid-last-version-code.txt`), plus one. If someone else
  uploaded a higher one, Play rejects the upload; rebuild with `-VersionCode`.
- **Tests are not skippable.** If main has a failing unit test, fix main first.
- **No rollback in Play:** a version code can never be reused. Promote the previous release again, or
  fix forward with a higher code.

## Windows installer on the website

The home page's "Download for Windows" button points at `/downloads/Yigly-Setup-x64.exe` on this site.
The `.exe` is never committed (`Web/landing/.gitignore`): `deploy-web.ps1` copies a locally built
installer into the exported site, writes `Yigly-Setup-x64.exe.sha256` next to it, and passes its
version, size and SHA-256 to the build (`NEXT_PUBLIC_WINDOWS_*`), which shows them under the button.

```powershell
.\scripts\deploy-local\deploy-web.ps1                                   # newest Desktop\src-tauri\target\release\bundle\nsis\Yigly_*_x64-setup.exe of this checkout
.\scripts\deploy-local\deploy-web.ps1 -WindowsInstaller C:\path\to\Yigly_0.1.0_x64-setup.exe
.\scripts\deploy-local\deploy-web.ps1 -NoWindowsInstaller               # no installer: the page says "coming soon"
```

- **Every web deploy replaces the whole site**, so every deploy must ship the installer again. The script
  stops when it finds none, unless you pass `-NoWindowsInstaller`.
- A **CI web deploy** (`_web.yml`, called by Release) builds no installer: it downloads the one that is
  live, checks it against its published SHA-256 and ships it again, so the download survives. It stops
  (and the live site stays as it is) if no installer is live or the checksum differs; publish one from
  this PC, then re-run the job.
- The installer is **unsigned**: Windows SmartScreen warns "Windows protected your PC". The page tells
  people to click "More info" → "Run anyway". Set `NEXT_PUBLIC_WINDOWS_INSTALLER_SIGNED=true` once it is
  code-signed to remove that tip.
- After the deploy the script checks the installer URL returns 200 with the right size. To check a
  download by hand: `certutil -hashfile Yigly-Setup-x64.exe SHA256` and compare with the page.
- The installer comes from whatever commit you built the Desktop app from, not from the deployed web
  commit: build it from `origin/main`.

**Cleaner later:** host the installer outside the website and set `NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL`
(https) instead, so web deploys (local or CI) never have to carry it. A GitHub release of this repository
does not work while the repository is private (its assets need a GitHub login); a public
releases-only repository, or a public bucket (Firebase Storage, Cloudflare R2), does. The page already
accepts an https URL; version, size and SHA-256 then come from `NEXT_PUBLIC_WINDOWS_INSTALLER_VERSION`,
`_SIZE` and `_SHA256` repository variables.

## Rollback

- Backend: `npx --yes heroku@latest releases:rollback -a yiglychecker-api` (previous release).
- Web: Netlify dashboard > Deploys > the previous deploy > Publish deploy.

## What cannot be deployed from here

| Part | Why | Do this |
|---|---|---|
| Android upload | The Play service-account key lives only in GitHub secrets | Build with `deploy-android.ps1` (below), then upload the `.aab` in Play Console by hand |
| iOS | Needs a Mac, Xcode and TestFlight | Build on a Mac |
| Desktop (Windows) | The installer is a file, not a deploy | Build it (`cd Desktop; npx tauri build --ci`); the web deploy publishes it, see [Windows installer on the website](#windows-installer-on-the-website) |
| Browser extension | Store upload is manual | Build with `npm run build` in `Extension/` and upload |

## Pitfalls we already hit (do not rediscover them)

- **The Netlify CLI deploys the wrong folder from a git worktree.** It finds the git root and builds
  the *main checkout* (wrong branch, a stray `.env.local`). The script exports a clean copy under
  `%TEMP%` with no git link for this reason.
- **`--site yiglychecker` fails** ("Failed retrieving site data ... Not Found"). Netlify wants the site
  ID. The script looks it up by domain from your own login.
- **`docker login` with a raw Heroku token returns 401.** Use `heroku container:login`.
- **Heroku only accepts Docker v2 schema 2 manifests:** `--provenance=false --sbom=false` and
  `oci-mediatypes=false`.
- **An identical image is a no-op:** Heroku prints "already running the specified docker image". A
  commit that only touched backend tests/docs produces the same image; that is fine.
- **Docker Desktop will not start** (stale sockets): quit it, rename `%LOCALAPPDATA%\Docker\run` and
  `%LOCALAPPDATA%\docker-secrets-engine`, start it again.
- **PowerShell corrupts binary pipes** (`git archive | tar`): the script uses a zip file instead.
- **`$HOME` is a reserved PowerShell variable;** do not reuse it for results.
- **Build needs the public Firebase/API values.** They are GitHub repository variables
  (`NEXT_PUBLIC_*`), read with `gh variable list` (active `gh` account `uchihatashi`). Without them
  the build stops with "Firebase configuration is missing".
- **Windows PowerShell 5.1 (the default `powershell.exe`) and `npx`.** `npx` there is npm's
  `npx.ps1` wrapper, which re-evaluates its arguments in its own scope: `npx ... $script:NetlifyCli`
  fails with "The variable '$script:NetlifyCli' cannot be retrieved". Call `npx.cmd` for any `npx`
  line that passes `$script:` variables (`deploy-web.ps1` does). The backend script only passes plain
  variables, which work.
- **Never trust a native command's exit code you did not reset.** `$LASTEXITCODE` keeps an old 0 when
  PowerShell never started the command, so a failed `netlify deploy` printed "OK" against the old
  site. The deploy step sets `$global:LASTEXITCODE = 1` first, and "OK" only counts after a real run.
  After any deploy, **check the live site serves the new build** (a changed script, not just HTTP 200).
- **`2>$null` / `2>&1` on native commands in PowerShell 5.1** can turn stderr into errors or hide the
  real one. The Netlify site lookup runs through `cmd /c` with file redirects and prints Netlify's own
  error (for example `JSONHTTPError: Unauthorized` = not signed in) instead of a guess.
- **"Not signed in" can be wrong or right.** `netlify login` saying "Already logged in" is the user's
  own terminal; an agent session can get `Unauthorized` for the same account. Ask the user to run the
  script, never for a token.
- `gh`, Docker and Node must be installed. Heroku and Netlify CLIs run through `npx`; no install.

## Changing these scripts

They are part of `.github/`-level release safety: keep the "only `origin/main`" check, keep
`NetlifyCli` in step with `NETLIFY_CLI` in `.github/workflows/_web.yml`, and update this file in the same PR.
