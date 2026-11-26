# Plan: the instant check on iOS

The instant check (grammar rules on the device, shown before the AI check answers) exists in the
extension (#256/#265), web editor (#268), Windows app (#273, #280) and Android app + keyboard (#274).
This plan brings it to iOS. The owner approved it on 2026-11-26, including the optional step 5.

## What iOS has today

- **The check runs only in the keyboard's ✨ panel** (`iOS/Keyboard/AssistantModel.swift`). The
  panel opens on Review and sends `POST grammar/check-v2` straight away. The app has no check screen;
  its Home "try it" field uses the keyboard, so it gets whatever the keyboard gets.
- The iOS keyboard has **no "check while typing"**: nothing runs until the panel opens.
- The panel's Review state (`checkPhase`, `ReviewFixes`, `checkedText`) lives in the keyboard target
  (UIKit). It can't be tested on Linux. Android's equivalent, `CheckSession`, is plain Kotlin with
  519 lines of instant-check tests.
- CI tests iOS only on Linux (`swift:6.0` container). **JavaScriptCore doesn't exist there.**

## Decisions this plan makes (from the spike, #269)

| Question | Answer |
|---|---|
| Engine | The same `shared/rules-bundle/yigly-rules.min.js` Android runs (from #274), in **JavaScriptCore**. This is a system framework, so there's nothing to ship or license. No Swift port of the rules. |
| Where the bundle lives | One copy. XcodeGen adds `../shared/rules-bundle/yigly-rules.min.js` as a keyboard resource, and tests read it through `#filePath` (as `SharedFixtures.swift` does). No third copy for `build.mjs --check` to keep in sync. |
| Bridge | `YiglyRules.tibetanQuickCheck` called with `invokeMethod(_:withArguments:)`, so the text goes in as a value and is never pasted into code. JSC strings are UTF-16 on both sides, so the JNI emoji-offset problem Android had can't happen. A fixture case still proves it. |
| Thread | One `JSContext` on one serial background queue (JSC isn't thread-safe across queues). Every call is serialised. Text over 5,000 characters or without Tibetan never reaches it. |
| Memory (keyboard, killed at ~48–70 MB) | The context is created lazily, on the first panel opening whose text has Tibetan. It's dropped on `didReceiveMemoryWarning` and when the keyboard disappears. Expected cost: low single-digit MB (QuickJS measured 1.3 MB of heap). **This must be measured with Instruments on a device before release** (dirty memory before and after the context, plus one 1,000-character check). That needs your Mac and an iPhone. |
| Time limit | JSC has no public execution time limit on iOS (the API is private). The input cap and the rules' bounded passes take its place, as on Android. |
| English | **Stays on the server's AI check**, as today. Harper needs 160–290 MB, so it can never run in the keyboard. A Harper XCFramework only makes sense if the app gets its own check screen, which is a product decision (see the questions). |
| App vs keyboard | Keyboard first, because that's where the check is. The shared code goes in YiglyCore, so a future app check screen reuses it. |

## How Android's `CheckSession` states map to iOS

| Android (`CheckSession`, #274) | iOS |
|---|---|
| `setInstant`: rule fixes are shown while the AI check runs and replaced by its answer. They're shown only for this exact text, and only while the AI hasn't checked it. | When the panel opens, the rules run first (20–100 ms). Review shows their Tibetan fixes, marked as instant, above a "Checking with AI…" line. The AI answer replaces them. An instant fix that overlaps a kept fix is dropped, and dismissed fixes stay dismissed. |
| `ReviewIssue.instant` / `serverRules` | `ReviewItem.source = .ai / .deviceRules / .serverRules` |
| AI check fails: `ERROR`, but the instant fixes stay | `.failed` keeps the instant fixes, with the error and "Try again" above them. Offline, the keyboard still gives Tibetan fixes. |
| `aiUnavailable`: the server answered `fallback: "rules"`. It shows as finished with Retry, never "Checking…", and is never retried automatically. | Send `allowRulesFallback: true` on panel checks (needs #271). Decode `fallback`. The new state is `.aiUnavailable`, with the rule fixes and a Retry. The text isn't marked as checked, nothing is recorded to History as an AI check, and nothing is charged. |
| Accepting an instant fix during a check does **not** cancel it (the server charges a dropped request). Its answer is for the old text, so it's thrown away, and **one** check of the new text follows, however many fixes were accepted. | The same, in the extracted Swift session (below). This only becomes possible now: today you can't accept anything while the check is loading. |
| Accepting or dismissing the last instant fix with nothing running starts one check (no endless "Checking…"). | The same rule. |
| Instant fixes stay out of the check report and feedback. "Wrong suggestion?" on one is reported as `model: "rules"` with no request id. | `checkReport` lists only AI fixes. `suggestionFeedback` for an instant fix sends no `AICall`, and its model is `rules`. |
| `onTrimMemory` frees the QuickJS context | `didReceiveMemoryWarning` and `viewDidDisappear` free the `JSContext` |
| `instantRules` follows "Check while typing" in the IME | iOS has no such setting. Inside the panel the rules always run (local, free, no text leaves the device). Running them while typing, outside the panel, is optional step 5. |

## Tests

- **Linux and CI (`swift test` in docker):**
  - The Swift half against `shared/rule-fixtures/tibetan-quick-check.json`. All 156 cases decode, and
    every expected fix lands on its text through `CorrectionLocator` at the right UTF-16 offsets
    (emoji, mixed-script and over-length cases included).
  - The session state machine with a fake rules engine and a fake API, covering every row of the
    table above: a port of the relevant cases from Android's `InstantCheckSessionTest`.
- **Linux, by hand:** the bundle in JavaScriptCore's own shell (`jsc` from WebKitGTK, with JIT on and
  off) against both fixtures. This is the same engine, but not the iOS build of it.
- **macOS only (`#if canImport(JavaScriptCore)`):** the real bundle in a real `JSContext` must give
  byte-identical JSON on all 156 cases of `tibetan-quick-check.json` and all 21 of `script-split.json`.
  On Linux these tests compile out. **CI won't run them.** They run with `swift test` on a Mac (yours)
  unless we add a macOS job (macOS runner minutes cost 10×, and Actions is billing-blocked).
- `node build.mjs --check` (already in CI from #274) catches a rule change that wasn't rebuilt. The
  gate already treats `shared/*` as an iOS change.

## PRs (one concern each, stacked, all drafts, never merged by me)

1. **refactor(ios): move the Review state out of the keyboard into YiglyCore** (`ReviewSession`, pure
   Swift, tests). The behaviour stays the same; `AssistantModel` delegates to it. Base: `main`.
2. **feat(ios): Tibetan rules in JavaScriptCore** (`TibetanRules` in YiglyCore, the bundle as a
   keyboard resource, fixture tests on Linux and macOS, lazy load, memory release). It isn't shown in
   the UI yet. Base: `feat/android-tibetan-rules` (#274, which has the bundle) merged with PR 1.
3. **feat(ios): instant fixes in the keyboard's Review** (show first, keep on failure, accept without
   cancelling, one follow-up check, feedback rules, "Rules" label in bo/en strings). Base: PR 2.
4. **feat(ios): "AI is down" rules answer** (`allowRulesFallback`, `fallback`, `.aiUnavailable` +
   Retry). Base: #271 merged with PR 3.
5. **feat(ios): the rules while typing.** The rules run on a typing pause, outside the panel. A small
   count on ✨ when they find Tibetan fixes, behind a new "Check while typing" setting (default off,
   like Android).

Status: PR 1 is #287. Android's missing opt-in (end of this file) is #285. PRs 2–5 are stacked on
#274 (see each PR).

Each PR gets `bash .github/scripts/pr-gate.sh local`, `/pr-check`, and a security review of its diff.
Privacy: the text checked by the rules never leaves the device and is never stored. PR 4 adds one
request flag and no new data.

## Not possible without you

- iOS builds, the macOS JSC tests and the device memory measurement need a Mac and an iPhone. I'll
  write a short checklist for them in each PR.

## Found in passing (Android, not iOS)

Android #274 handled `fallback: "rules"` but never sent `allowRulesFallback`. Since #271 answers
with rules only on opt-in, Android's `aiUnavailable` path would never have run once #271 was live.
#280 added the opt-in for the extension, desktop and web, but not Android. Fixed in #285.
