# Maestro live tests

Live testing by a tool instead of by hand: [Maestro](https://docs.maestro.dev/) drives the real
Android app, the Yigly keyboard and the website, on this computer only. The CLI is open source
(Apache-2.0, <https://github.com/mobile-dev-inc/maestro>) and is installed on the PC, never committed.

```bash
bash maestro/run-smoke.sh            # Android app + keyboard, then the website
bash maestro/run-smoke.sh android
bash maestro/run-smoke.sh web
bash maestro/run-smoke.sh --tags full     # smoke plus the slower flows
```

It ends with one line to paste under **Testing** in the pull request:

```
Maestro smoke: PASS — 3f9c0a1b2c3d — android:9 web:9
```

`PASS` only when every part that was asked for ran and every flow passed. `FAIL` lists the flows
that failed (or a group where Maestro ran fewer flows than the folder holds) and the folder with
screenshots and logs. When a part could not run (no emulator, no APK, no `node_modules`, airplane
mode did not switch on) the line says `NOT run (reason)` for that part and starts with `PARTIAL`
(the other part passed) or `NOT RUN` (nothing ran) instead of `PASS`. Only a `PASS` line goes under
**Testing** as proof; `MAESTRO_SMOKE_STRICT=1` makes `PARTIAL` and `NOT RUN` exit with 3.

## What it never does

- **No production.** The emulator is put in airplane mode for the run (and put back after); if
  the switch does not take, the Android part does not run. The
  website is a local `next start` built with fake Firebase keys and
  `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:9`, an address nobody listens on. Without that last
  setting a local build calls the production API: keep it.
- **No accounts.** No flow signs in. Android debug builds open any screen signed out through the
  `debug_route` launch argument (`MainActivity.kt`, debug builds only).
- **No Maestro Cloud, no AI assertions, no `maestro login`.** They send screenshots and flows to
  Maestro's servers. Do not use `maestro cloud`, `assertWithAI`, `assertNoDefectsWithAI`,
  `extractTextWithAI` or `maestro test --analyze` in this repo.

## Install (once per computer)

Needs Java 17 or newer. About 350 MB download, 380 MB on disk.

```bash
curl -L -o maestro.zip https://github.com/mobile-dev-inc/maestro/releases/latest/download/maestro.zip
sha256sum maestro.zip        # note it in the PR when you upgrade
unzip maestro.zip -d "$HOME" # gives ~/maestro/bin/maestro
```

The runner looks in `$MAESTRO_HOME/bin`, then `~/maestro/bin`, then `PATH`. Nothing is added to the
system `PATH`. Tested with **Maestro 2.13.0** on Windows 11 (Git Bash). To upgrade, replace the
`~/maestro` folder and run the smoke set three times before trusting it.

Also needed: for Android, a running emulator (`emulator -avd Medium_Phone_API_37.0 -no-snapshot-save`)
and a debug APK (`cd Android/YiglyChecker && ./gradlew :app:assembleDebug`); for the website,
`cd Web/landing && npm ci` and Google Chrome.

## What Maestro sends out, and how it is switched off

Read from the 2.13.0 CLI itself (`maestro-cli-2.13.0.jar`), not from a promise in the docs:

| What | Where it goes | Switched off by |
|---|---|---|
| Usage events (command run, flow counts, machine id in `~/.maestro/analytics.json`) | PostHog, `us.i.posthog.com` | `MAESTRO_CLI_NO_ANALYTICS=1` (any value). The first run without it prints "Anonymous analytics enabled" and turns it on. |
| Check for a newer version | `github.com/mobile-dev-inc/maestro/releases/latest` | `MAESTRO_DISABLE_UPDATE_CHECK=1` |
| "Try AI analysis" notice | none (local state file) | `MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true` |
| Web flows: Selenium Manager usage statistics (browser, OS, Selenium version) | `plausible.io` | `SE_AVOID_STATS=true` |
| Web flows: download of a `chromedriver` that matches the installed Chrome, into `~/.cache/selenium` | Google's Chrome for Testing servers | cannot be switched off; happens once per Chrome version |

`run-smoke.sh` sets all four variables. **If you call `maestro` by hand, set them yourself** (or put
them in your shell profile). Cloud features (`maestro cloud`, `maestro login`, `--analyze`, the MCP
tools `run_on_cloud` / `list_cloud_devices`) talk to `api.copilot.mobile.dev` and are not used here.

On the device, a test run installs two helper apps, `dev.mobile.maestro` and
`dev.mobile.maestro.test` (Maestro's driver: it reads the screen through Android's UI Automation
and injects taps), and removes them when the run ends. Every run also saves the flow's commands,
screenshots and the **device log (logcat)** under `maestro/.out/` and a copy under
`~/.maestro/tests/`. Those can hold whatever was on the screen: they stay on this PC, are
git-ignored, and must not be attached to a PR when the emulator holds a real account.

## Layout

```
maestro/
  run-smoke.sh     the runner (finds Maestro, checks the emulator and the APK, starts and stops the web server)
  tests/           tests of the runner with a fake maestro and adb: bash maestro/tests/run-smoke.test.sh
  config.yaml      which folders hold flows
  android/         app flows (tag android) and keyboard flows (tag keyboard)
  web/             website flows (tag web)
  shared/          sub-flows used with runFlow
  scripts/         JavaScript used with runScript (link checker)
  .out/            reports, logs, screenshots of each run (git-ignored)
```

Every flow has one platform tag and one or more of:

| Tag | Meaning |
|---|---|
| `smoke` | Fast, needs no sign-in, no backend, no network. Run before every PR that touches the app or the website. |
| `full` | Slower or stricter flows that are still local and offline (`--tags full` runs smoke too). |
| `needs-backend` | Needs the local backend of TESTING-PLAYBOOK §3.1. None yet: see "Not covered". |
| `after-<PR>` | Waits for that pull request (pages that are not on `develop` yet). Written from the PR's diff and never run. When the PR merges: `bash maestro/run-smoke.sh web --tags after-<PR>`, fix it, change the tag to `smoke`. None today. |

## Flows

| Flow | Tag | What it proves |
|---|---|---|
| `android/01-sign-in-screen` | smoke | First start shows the sign-in screen; its EN / བོད་ switch turns it Tibetan. |
| `android/02-home` | smoke | Home: greeting, write box, the four AI tool cards, empty drafts; the write box opens the editor. |
| `android/03-editor-english-rules` | smoke | On-device English rules: "This is a apple." gets a suggestion, Accept writes "an". |
| `android/04-editor-tibetan-rules` | smoke | On-device Tibetan rules: གི after a final ད gets a suggestion, Accept writes ཀྱི. |
| `android/05-language-tibetan` | smoke | Settings › Language › Tibetan restarts the app; sign-in and Home are in Tibetan. |
| `android/06-ai-tool-entry-points` | smoke | The editor's tools open the assistant sheet with its tabs. |
| `android/20-keyboard-english` | smoke | Yigly keyboard: keys tapped one by one type "Hello ok", suggestion bar, delete. |
| `android/21-keyboard-tibetan` | smoke | Yigly keyboard: switch to Tibetan, type བོད་ key by key. |
| `android/22-keyboard-wylie` | smoke | Yigly keyboard: holding 🌐 opens the Wylie layout, which turns `bkra shis` into བཀྲ་ཤིས་. |
| `web/01-home` | smoke | Home page heading, call to action, navigation; the call to action opens sign-in. |
| `web/02-links-and-seo-files` | smoke | No broken same-site link on the home page or in the sitemap; robots.txt, sitemap.xml, llms.txt; a missing page answers 404; the footer shows its columns and a footer link and a navigation link open. |
| `web/03-tool-page` | smoke | Tibetan grammar checker page with its try box; "Insert example" fills it. |
| `web/04-translate` | smoke | Translator hub: languages grouped by region, the filter box finds Swahili, its pair page opens with the try box. |
| `web/05-language-tibetan` | smoke | The language switch turns the page Tibetan and back. |
| `web/06-sign-in` | smoke | The sign-in form renders for a signed-out visitor. |
| `web/20-try-box-without-backend` | full | Check with no server ends in a readable message, not a spinner. |
| `web/07-keyboard-and-download` | smoke | Keyboard, Wylie and download pages answer 200; the Wylie converter turns `bkra shis bde legs/` into Tibetan in the browser; /download and /tibetan-keyboard render. |
| `web/08-translate-93-languages` | smoke | Sample pair pages answer 200; the hub says Beta; a left-to-right and a right-to-left pair page open with their try box. |
| `web/09-home-and-nav` | smoke | New home page: heading, both calls to action, navigation bar, Tools menu; the Keyboard link opens the keyboard page. |

## Write a flow

1. Copy the nearest flow. Keep the header: `appId:` (Android) or `url: ${BASE_URL}…` (web), then `tags:`.
2. Look at the screen the way Maestro sees it:
   `maestro hierarchy --compact` (Android, prints every text and content description), or run the
   flow with a `takeScreenshot` and look in `maestro/.out/`.
3. Run only your flow while you work on it:
   `maestro test maestro/android/03-editor-english-rules.yaml` (telemetry variables set, emulator in
   airplane mode), or for the website start the server yourself and pass
   `-p web --headless -e BASE_URL=http://127.0.0.1:<port>`.
4. Run it **three times** before you tag it `smoke`. A flow that fails once in three is not a smoke flow.
5. `maestro check-syntax maestro/android maestro/web` catches YAML mistakes without a device.

### Selectors

- **Text first.** Compose text and content descriptions are visible to Maestro as they are, in
  English and in Tibetan; the flows use the same words a person reads. A selector is a regular
  expression that must match the whole text: escape `?` `(` `)` `+` and end with `.*` for "starts with".
- **Android ids only when text cannot work** (two elements with the same words, an icon with no
  description). Compose `testTag`s reach Maestro only where the screen sets
  `Modifier.semantics { testTagsAsResourceId = true }`; no screen does today and none was needed.
  Prefer adding a `contentDescription` (it helps TalkBack users too) to adding a test tag.
- **Never by coordinates** (`point: 50%,50%`) for something that has a label.
- **Website:** `assertVisible` means "inside the window right now". For anything below the fold use
  `scrollUntilVisible` first. Scrolling a long page is slow (the whole home page takes about a
  minute), so check footers on a short page.
- **Keyboard:** each key carries its own label as content description (`h`, `བ`, `◌ོ`, `་`, `space`,
  `⌫`, `ABC`, `བོད`, `wylie`, `return`). `Yigly assistant` (first button of the top row) exists only
  on the Yigly keyboard: wait for it to prove that ours is the one showing. (`Keyboard settings` is
  replaced by word suggestions once the field has text, so it is not a reliable marker.)

### Things that will bite you

- **`launchApp` and the keyboard.** `launchApp` force-stops the app (and `clearState` clears it), and
  Android then drops the Yigly keyboard as the selected keyboard, because the keyboard is part of
  the app. Keyboard flows therefore have no `launchApp`: the runner clears the app, selects the
  keyboard with `adb shell ime set` and opens the debug-only test field (`DemoFieldActivity`), and
  the flows only tap. To run one keyboard flow by hand:
  `bash maestro/run-smoke.sh prep-keyboard && maestro test maestro/android/20-keyboard-english.yaml`
  (with the telemetry variables above set in your shell; `prep-keyboard` leaves the network on).
- **`inputText` is not our keyboard.** For Tibetan (any non-ASCII text) Maestro switches to its own
  input method; for ASCII it injects key events. Use it to put text in a field (app flows), never to
  test the keyboard: keyboard flows tap keys.
- **A freshly started emulator is too busy to test on** for a few minutes (it shows "System UI isn't
  responding"). The runner waits for it to settle and taps Wait on that dialog.
- **Windows:** Maestro prints `?` for Tibetan unless Java is told to use UTF-8; the runner sets
  `MAESTRO_OPTS`. Flow files themselves are read as UTF-8 either way.
- **`--flatten-debug-output` together with `--test-output-dir`** writes the run's files into your
  home folder (seen on 2.13.0). The runner does not use it.

## Screenshots

`takeScreenshot` in a flow saves a picture under `maestro/.out/<time>/…/takeScreenshot/` on every
run: open them when a flow fails, or to see a screen in English and Tibetan without doing it by hand.
Picture comparison (`assertScreenshot`) is not part of smoke: see the verdict in
[EVALUATION.md](EVALUATION.md).

## Maestro for Claude Code (MCP)

`maestro mcp` is a local MCP server (stdio) with the tools `list_devices`, `inspect_screen`,
`take_screenshot`, `run`, `cheat_sheet`, `open_maestro_viewer`, and the cloud tools
`run_on_cloud`, `list_cloud_devices`, `get_cloud_run_status`, `describe_cloud_run` (do not use the
cloud ones). It also opens a local viewer on `http://127.0.0.1:9999`. To register it:

```bash
claude mcp add maestro -e MAESTRO_CLI_NO_ANALYTICS=1 -e MAESTRO_DISABLE_UPDATE_CHECK=1 \
  -e MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true -e SE_AVOID_STATS=true -- "$HOME/maestro/bin/maestro" mcp
```

(on Windows outside Git Bash: `C:\Users\<you>\maestro\bin\maestro.bat`).

## Not covered

- **iOS:** Maestro drives iOS only on a Mac with a simulator. Nothing here runs for iOS.
- **Desktop (Tauri) and the browser extension:** not supported by Maestro. The extension has its own
  Playwright suite (`Extension/`, `npm run e2e`); Desktop has the card harness (TESTING-PLAYBOOK §3.5).
- **Anything that needs an account or the AI:** sign-in, the AI check, Rewrite, Translate, Humanize,
  Reply, saving drafts, plans. They need the local backend plus a fake AI server (TESTING-PLAYBOOK
  §3.1); there is no one-command recipe for that yet, so there is no `needs-backend` flow yet.
- **The floating pill in other apps** (needs the accessibility service switched on in Settings).
- **Website in Firefox or Safari, and at phone width:** Maestro's web support is beta and Chromium
  only.
- **Sound, haptics, how a key feels.**
