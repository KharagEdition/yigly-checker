# Maestro for Yigly: what it can and cannot do

Measured on 2026-12-11 with Maestro 2.13.0 on Windows 11, emulator `Medium_Phone_API_37.0`
(Android 17 preview image, 1080 x 2400), debug build of `develop` at `1829d4ab`, website built from
the same commit. How to run: [README.md](README.md).

## Results: three runs in a row of the whole smoke set

`bash maestro/run-smoke.sh`, three times. **45 of 45 flow runs passed.** Whole run (install the APK,
9 Android flows, start the web server, 6 web flows): 422 s, 499 s, 356 s. (The web set is 9 flows
since the update below.)

| Flow | Tag | Passed | Seconds (run 1 / 2 / 3) |
|---|---|---|---|
| android/01-sign-in-screen | smoke | 3/3 | 22 / 33 / 14 |
| android/02-home | smoke | 3/3 | 15 / 30 / 14 |
| android/03-editor-english-rules | smoke | 3/3 | 30 / 49 / 24 |
| android/04-editor-tibetan-rules | smoke | 3/3 | 23 / 44 / 23 |
| android/05-language-tibetan | smoke | 3/3 | 22 / 54 / 45 |
| android/06-ai-tool-entry-points | smoke | 3/3 | 27 / 36 / 28 |
| android/20-keyboard-english | smoke | 3/3 | 38 / 38 / 36 |
| android/21-keyboard-tibetan | smoke | 3/3 | 29 / 29 / 28 |
| android/22-keyboard-wylie | smoke | 3/3 | 57 / 43 / 44 |
| web/01-home | smoke | 3/3 | 11 / 10 / 10 |
| web/02-links-and-seo-files | smoke | 3/3 | 29 / 37 / 27 |
| web/03-tool-page | smoke | 3/3 | 18 / 14 / 9 |
| web/04-translate | smoke | 3/3 | 12 / 13 / 8 |
| web/05-language-tibetan | smoke | 3/3 | 15 / 15 / 13 |
| web/06-sign-in | smoke | 3/3 | 2 / 3 / 2 |
| web/20-try-box-without-backend | full | 1/1 | 10 |
| web/07, 08, 09 (then `after-557`, `after-554`, `after-551`) | after-… | never run here | pages were not on `develop` then; now smoke, see the update below |

Before these three runs the flows were corrected several times against what the screens really
show; those earlier failures were wrong expectations in the flows, except finding 1 below.

The time is mostly waiting: Maestro's Java start (about 11 s per call), the driver install on the
emulator, and its "wait until the screen settles" after every step. On a machine that is busy with
other builds a freshly started emulator was unusable for several minutes ("System UI isn't
responding"); the runner now waits for it.

## Update 2026-12-11: web flows after the site redesign (#551, #554, #557)

On `develop` at `25d721df` the web set gave `web:4/6`: 02 looked for the old footer heading
"Free tools" and 04 for the old hub's "Tibetan to Hindi Translation" card. The site was right, the
flows were stale. 02 now checks the new footer columns, 04 the regrouped hub and its filter box.
The three drafts written before those PRs (then `50-after-557`, `51-after-554`, `52-after-551`)
passed on their first run and became smoke flows 07, 08 and 09 (09 now also follows the Keyboard
link). Then `bash maestro/run-smoke.sh web`, three times on commit `a74ecf4c` (the flows have not
changed since): **27 of 27 flow runs passed**, `web:9` each time.

| Flow | Passed | Seconds (run 1 / 2 / 3) |
|---|---|---|
| web/01-home | 3/3 | 7 / 8 / 7 |
| web/02-links-and-seo-files | 3/3 | 29 / 28 / 28 |
| web/03-tool-page | 3/3 | 9 / 9 / 9 |
| web/04-translate | 3/3 | 15 / 14 / 14 |
| web/05-language-tibetan | 3/3 | 11 / 11 / 11 |
| web/06-sign-in | 3/3 | 2 / 2 / 2 |
| web/07-keyboard-and-download | 3/3 | 8 / 8 / 8 |
| web/08-translate-93-languages | 3/3 | 3 / 3 / 4 |
| web/09-home-and-nav | 3/3 | 7 / 7 / 15 |

Learned on the way: Maestro web's `pressKey: Escape` fails (so 09 does not use it), and text that is
both an input's placeholder and a screen-reader-only label matches the 1-pixel label first, so
tapping it misses the box (04 uses `index: 1`).

## What the flows found

1. **Editor (Android): the first letter can be typed twice.** Seen once in six runs of
   `03-editor-english-rules`: `inputText "This is a apple."` into a new draft left
   "TThis is a apple." in the field. Likely cause, from reading the code (not proven):
   `DocumentScreen.kt` keeps a local `TextFieldValue` and resets it whenever its text differs from
   `doc.content` (`if (field.text != doc.content) field = TextFieldValue(doc.content, …)`). The view
   model state arrives one frame after `onValueChange`, so a recomposition in between puts the old
   text back and drops the keyboard's composing state; the keyboard then commits the letter again.
   The same reset moves the cursor to the end. A person typing fast, or a keyboard that sends text
   in bursts, can hit it. Worth a regression test and a fix in its own PR. The flow accepts both
   texts so that it stays a check of the rules.
   In the independent review run (2026-12-11) the same step left "ThiThis is an apple.": more than
   the first letter can be repeated. The flow's leading `.*` (marked TODO) accepts that too, so the
   smoke set does not catch this bug until it is fixed and the `.*` removed.
   **Fixed in PR #565** (the editor takes text from the view model only when it was set from
   outside the editor); the flow now asserts the exact text "This is an apple.".
2. **Website: a local build talks to production unless told not to.** `Web/landing/src/lib/config.ts`
   falls back to the production API when `NEXT_PUBLIC_API_BASE_URL` is not set, so the try boxes of
   any local `next build` send what is typed to the live server. Not a bug for visitors; a trap for
   tests and for anyone trying the site locally. The runner sets it to `http://127.0.0.1:9`.
3. **Two support addresses.** The website and the browser extension say `support@kharagedition.com`
   (`Web/landing/src/lib/site.ts`, `Extension/src/ui/Options.tsx`); the Android app says
   `support@yiglychecker.com` (`AppConstant.kt` and five strings). One of them is probably stale.
   **Fixed in PR #566**: every app and the API docs now use `support@kharagedition.com`.
4. **Assistant sheet hides the editor from screen readers** while it is open (the text behind the
   sheet is not in the accessibility tree). Normal for a modal sheet; noted because a flow must
   close the sheet to read the corrected text, and a TalkBack user cannot hear the result of Accept
   until then either.
5. Not a bug, to know: with no network the sheet shows "Couldn't check your text" above the
   on-device suggestions, and the on-device English check lists spelling (for example "teh") as a
   possible issue, not as a counted suggestion.

No broken link: 58 sitemap addresses and every same-site link of the home page answer 200 locally,
and a missing page answers 404.

## Keyboard (the Yigly input method)

**It works, by key label, with no coordinates.**

- Maestro's screen reading includes the keyboard window. Every key carries its label as content
  description, so `tapOn: "h"`, `tapOn: "བ"`, `tapOn: "◌ོ"`, `tapOn: "་"`, `tapOn: "space"`,
  `tapOn: "⌫"`, `tapOn: "ABC"`, `tapOn: "བོད"`, `tapOn: "wylie"` all work. The top row is readable
  too: `Yigly assistant`, `Review`, `Rewrite`, `Translate`, the word suggestions, `Clipboard`,
  `Emoji`, `Voice typing`, `Keyboard settings`.
- What was typed is checked in the app's field with `assertVisible` (English "Hello ok", Tibetan
  `བོད་`, Wylie `bkra shis` giving `བཀྲ་ཤིས་`), and the Wylie preview in the top row is readable.
- All three layouts were driven 3 times out of 3, about 30 to 45 s per flow (each key tap costs
  about 2 s, so this is for smoke checks, not for typing paragraphs).

What does not work, or needs care:

- **`launchApp` un-selects the keyboard.** Force-stopping or clearing the app makes Android fall
  back to Gboard. Keyboard flows cannot start the app; the runner does it with adb
  (`pm clear`, `ime enable`, `ime set`, `am start …/.DemoFieldActivity`).
- **Maestro's own `inputText` bypasses the keyboard** (key events for ASCII, its own input method
  for Tibetan). It can never test our keyboard.
- **State carries over between flows** (which layout was last used), so each flow first brings the
  keyboard to the layout it needs. A `q` key together with a `wylie` key means Wylie.
- Not tried: long-press popups, swipe/glide typing, the emoji and clipboard panels, voice typing,
  the number pad, landscape, key sound and haptics, the keyboard inside other apps (banking fields,
  chat apps), the AI buttons (they need the backend). Long press and swipe exist in Maestro
  (`longPressOn`, `swipe`) and should work the same way; sound and haptics cannot be tested.
- Flows rely on the debug-only test field, so they need a debug build.

## Website (Maestro web, beta)

Usable for a small smoke set, not a replacement for Playwright.

- **Stable here:** 18 of 18 smoke flow runs passed, 6 flows in about 75 s plus server start.
- **Chromium only**, desktop window only; no Firefox/WebKit, no phone emulation.
- **`assertVisible` means "inside the window now"**, and scrolling is slow (3 to 4 s a step; the
  whole home page took about a minute). Flows must be written around that.
- **No network view.** Maestro cannot see or block requests, read the console, or fake a server
  answer. The link check is a script (`runScript` with `http.get`) beside the browser, and "no call
  to production" is guaranteed by how the site is built, not checked by the tool.
- **Selectors are text only in practice** (text or CSS id); no roles, no "the button inside this
  card", so two elements with the same words need workarounds.
- **No tracing, no video of a web run, no parallel runs**; one browser, one flow at a time.
- It downloads a chromedriver for the installed Chrome on first use, and its Selenium part sends
  usage statistics unless `SE_AVOID_STATS=true` (the runner sets it).

Playwright (already used in `Extension/`) does all of the above: three browser engines, device
emulation, network interception and assertions, console capture, traces, parallel runs, role
selectors, and built-in picture comparison with committed references. **Advice:** keep these six
Maestro flows as the quick local check because they share one runner and one line with the Android
flows; when the website needs deeper tests (sign-in with a fake backend, the editor, payments
pages), write them in Playwright.

## Picture comparison (`assertScreenshot`)

**The screens are stable; Maestro 2.13.0's command is not usable with pictures kept in the repo.**

- Stability, measured by comparing the `takeScreenshot` pictures of the three runs pixel by pixel:
  Android sign-in, Home in English and Home in Tibetan differ only in the status bar clock (about
  600 pixels, 0.02 %); below the status bar 0 pixels differ. The Tibetan keyboard picture is
  identical. Website home and sign-in: 0 pixels. Website home in Tibetan: about 0.08 % (font
  smoothing). Tool page: 0.6 to 0.8 % in one of two comparisons.
- The blocker: `assertScreenshot` only looks for the reference picture inside the run's own output
  folder (`<output>/<time of this run>/<flow>/takeScreenshot/`), which is new and empty on every
  run. A path outside it is refused, for `takeScreenshot` ("resolves outside this run's
  takeScreenshot output folder") and for `assertScreenshot` (not found, empty search list).
  `--flatten-debug-output` removes the time from the path but then writes into the user's home
  folder. So a reference committed under `maestro/` cannot be found without copying files around
  before every run.
- Decision: no reference pictures are committed and smoke has no picture comparison. Every run still
  saves the pictures, which is what a person needs to look at a screen in both languages. Try again
  after a Maestro upgrade; when it works, crop below the status bar (`cropOn`) and use 99 %.

## `maestro mcp`

Starts and answers over stdio; tools listed in the README. It also opens a local viewer port
(127.0.0.1:9999) and includes cloud tools that must not be used. Not registered by this PR.

## Proposed text for TESTING-PLAYBOOK.md (not added by this PR)

> ### Maestro live smoke (Android app, keyboard, website)
> When a PR changes `Android/YiglyChecker/` or `Web/landing/`, run
> `bash maestro/run-smoke.sh` (or `android` / `web` for one side) with the emulator running and a
> debug APK built, and paste its last line under **Testing**:
> `Maestro smoke: PASS — <commit> — android:9 web:9`.
> It needs no sign-in and no network: the emulator is in airplane mode for the run and the website
> is a local build that cannot reach the API. About 6 to 8 minutes. A `NOT run (reason)` part is
> allowed when the PR does not touch that side; a `FAIL` is not. Setup, how to write a flow and what
> is not covered: `maestro/README.md`.

Proposed gate hook (for the PR that owns `.github/scripts/pr-gate.sh`): when `maestro/run-smoke.sh`
exists and the diff touches `Android/YiglyChecker/` or `Web/landing/`, call it with the matching
argument; treat exit 1 as a failed check, exit 0 with `NOT RUN` / `NOT run` in the line as a
warning (not every machine has an emulator), and print the line into the receipt. Do not set
`MAESTRO_SMOKE_STRICT=1` until every machine that runs the gate has Maestro and an emulator.
