# Mobile apps (MOB): Android app, keyboard and bubble; iOS app and keyboard

Audit of `main` at `3fce69ba`, 2026-11-27. Read-only: nothing was built, run or changed, and no
service was called. Everything below was judged by reading the code path from entry point to effect.
Nothing here was run on a phone; what needs a phone is listed under "Needs device test".

Scope read: `Android/YiglyChecker` (CheckSession, TibetanRules/QuickJS, AssistantController, keyboard
IME, accessibility service and bubble, auth, token storage, R8 rules, manifest), `iOS/` (keyboard
AssistantModel, APIClient, token and history stores, DocumentEditor, purchases wiring),
`shared/rules-bundle`, `tools/rules-bundle`, and the backend files needed to confirm charging and the
rules fallback (`word-quota.middleware.ts`, `grammar-v2.controller.ts`, `auth.service.ts`, `plans.ts`).

Since 17 Nov the only mobile code changes on `main` are Android's Tibetan instant check (4 commits,
25–26 Nov) and the friendly tone. iOS is unchanged apart from the tone. The iOS instant check and the
personal dictionary are still on unmerged branches and were not reviewed.

---

### MOB-1 — Checks whose answer is thrown away are still charged, and several flows throw answers away
- Severity: High
- Status: CONFIRMED (by reading both ends; not measured on a device)
- Where:
  - Server keeps the charge when the client disconnects: `backend/src/middleware/word-quota.middleware.ts:250-255`; a request is charged the words of the whole `text`: same file `:62-93`. Free plan: 5,000 words a day, 500 characters a request (`backend/src/domain/plans.ts:40`).
  - Android cancels the request on every change of text: `Android/.../assistant/CheckSession.kt:144-152` (`setText` → `cancelCheck`), `:174-181` (`reset`), `:459-468`, `:474-495`.
  - Android keyboard: `Android/.../keyboard/ime/KeyboardAssistant.kt:123-133` (check on open), `:143-146` (`panelClosed` → `session.reset()`).
  - iOS: `iOS/Keyboard/AssistantModel.swift:142-158` (`select` → `cancel`), `:161-168`, `:123-128`, `:131-137`, `:343-358` (Improve makes its own `checkGrammar` call).
- What happens:
  1. Android, "Check while typing" on (bubble or in-app editor): the user pauses 1.5 s, the check of the whole field starts and is charged. The AI needs a few seconds. The user types the next word: the request is cancelled, the server keeps the words, nothing is shown. After the next pause the whole text is sent and charged again. A slow typist pays for the full text at every pause and may never see a result.
  2. Android keyboard and iOS keyboard: opening the ✨ panel always starts a grammar check. Closing the panel before the answer (or the keyboard hiding) cancels it: charged, nothing shown. Opening again: charged again.
  3. iOS only: tapping another tab while the check is loading cancels it (`cancel()` cancels the one shared `task`). `checkedText` is not set, so coming back to Review sends the same text again. One text, two charges, one answer. Android does not cancel on a tab switch.
  4. iOS only: Rewrite › Improve sends a second `grammar/check-v2` for the text Review already checked. Android reuses the session's answer and sends nothing.
- Impact: Free users lose their daily words to requests that showed nothing, and the owner pays the model for every one of them. A user who opens the panel to translate pays for a grammar check first. This is invisible: no event records a cancelled-but-charged check.
- Fix:
  - Clients: do not cancel a request that has been sent; let it finish and drop the answer if the text changed (CheckSession already does this for instant fixes, `followUp`). Keep the answer when the text is the same again (panel reopened on the same text): cache the last answer by text in `KeyboardAssistant` / `AssistantModel`.
  - iOS: give Check its own task so a tab switch does not cancel it; make Improve use the finished check for the same text (`sources[.check]`, `checkOutput`), as Android does.
  - Android auto-check: send only after a longer pause, or send only the changed paragraph (the extension's windows), so a pause does not cost the whole field.
  - Server (owner's decision): refund when the client closed before the model was called.
- Test that would catch it: `CheckSessionTest`: "typing during a running check does not cancel the repository call" (count calls and cancellations in `FakeAssistantRepository`). iOS `AssistantTests`: "switching tab and back during a check makes one request"; "Improve after a finished check makes no request". Alert: server log count of `close` without `finish` on `/v1/grammar/check-v2` per platform.

### MOB-2 — Android never asks for the rules answer when the AI is down, so the new "AI unavailable" path cannot run
- Severity: Medium
- Status: CONFIRMED
- Where: `Android/.../data/remote/dto/GrammarCheckRequest.kt:9-15` (only `text`, `language`); `backend/src/modules/grammar/grammar-v2.controller.ts:29-31` (fallback only with `allowRulesFallback: true`); the unused path: `CheckSession.kt:215-223`, `AssistantController.kt:326-328`, `presentation/assistant/ReviewTab.kt` (`AiUnavailable`). Desktop, Extension and Web send the flag (`Desktop/src-tauri/src/api.rs:429`, `Extension/src/bg/worker.ts:86`, `Web/landing/src/components/editor/useReview.ts:501`). iOS does not send it and does not read `fallback` (`iOS/.../API/APIClient.swift:84-91`).
- What happens: the AI fails (the exact case of 5–26 Nov if the fallback provider had also failed). Desktop, extension and web get the rules' fixes with "AI unavailable". Android gets the plain AI error, although the code, strings and tests for `aiUnavailable` were added on 25–26 Nov. The unit tests pass because they feed `fallback = "rules"` straight into the session.
- Impact: lost quality on Android exactly when the AI is down; dead code that looks finished. iOS has the same gap (no rules answer at all).
- Fix: add `@SerializedName("allowRulesFallback") val allowRulesFallback: Boolean = true` to `GrammarCheckRequest` (the client reads `fallback`, so it is safe). iOS: add the field and a `fallback` case when its instant-check branch lands. Second, smaller point for when the path is live: `AssistantController.openTab(REVIEW)` and `refreshRewrite()` call `session.check()`, which runs again while `aiUnavailable` is set, so every tab switch retries; the comment in `CheckSession.kt:300-305` says it never retries by itself. Guard `check()` with `aiUnavailable` unless called from Retry.
- Test that would catch it: a request-shape test like Desktop's (`check_body`): the JSON Android sends for a whole-text check contains `allowRulesFallback: true`. A shared contract fixture for the check request body would catch this on every client.

### MOB-3 — Translate › swap languages changes the session's text without changing the field
- Severity: Medium
- Status: CONFIRMED
- Where: `Android/.../assistant/AssistantController.kt:460-472` (`swapLanguages` calls `session.replaceWholeText(result)` with no write); writers that then compare against the field: `service/GrammarAccessibilityService.kt:387-388`, `keyboard/ime/KeyboardAssistant.kt:179-185`; editor writer that does not compare: `presentation/screens/document/DocumentScreen.kt:262`.
- What happens:
  - Bubble and keyboard: translate A to A′, tap swap. The session now believes the field holds A′; the field still holds A. "Use" (and any Accept in Review) builds its edit from A′, the field check fails, and the user sees "could not write" every time until the text changes or the sheet is reopened.
  - In-app editor: translate, tap swap, go to Review. The check runs on the translation A′. Accept one fix: `updateContent(edit.after)` replaces the whole document with the translation plus that fix. The original document is gone from the editor (Undo history was cleared by the swap); a save makes it permanent.
  - With "Check while typing" on, the swap also sends an unrequested grammar check of the translation (`replaceWholeText` → `maybeScheduleAutoCheck`), which is charged.
- Impact: Translate's swap is broken outside the editor; inside the editor it can replace the user's document with a translation they never chose to use.
- Fix: keep the swap inside `TranslateState` (a `sourceText` used by `runTranslation` and `useTranslation`), and never touch `session` unless the field was written. `useTranslation` after a swap should build its edit from `session.state.value.text` (the real field text).
- Test that would catch it: `AssistantControllerTest`: after `swapLanguages()`, `session.state.value.text` is unchanged and `useTranslation(write)` passes an edit whose `before` is the field's text.

### MOB-4 — The bubble sends the field's text with no sign-in check
- Severity: Medium
- Status: CONFIRMED (that the request leaves the phone); PLAUSIBLE for what the server does with the body before it answers 401 (not checked)
- Where: `Android/.../service/GrammarAccessibilityService.kt:343-360` (`refreshPill`: no sign-in condition), `:274-299` (text into the session), `data/remote/interceptor/AuthInterceptor.kt:18-29` (no token: request sent without the header). The keyboard has the check: `keyboard/ime/KeyboardAssistant.kt:112-117`.
- What happens: the user signs out (or the session ends, MOB-5) and leaves the accessibility service on with "Check while typing". Every pause in any app that is not blocked sends the whole field to `/v1/grammar/check-v2` without a token. The server answers 401; the pill shows nothing useful. The same on a tap of the pill.
- Impact: text typed in other apps leaves the phone for a signed-out user who gets nothing for it. Extra 401 traffic on the server. Keyboard and bubble behave differently for the same state.
- Fix: one `signedIn()` check (the `TokenManager` the service already builds through `RepositoryFactory`) in `PlanLimitedAssistantRepository` or `CheckSession`'s caller: when false, do not call the API, and show "Sign in to Yigly Checker" in the sheet as the keyboard does. The on-device rules can keep running.
- Test that would catch it: a repository test: with no access token, `checkGrammar` returns the sign-in error and the fake API saw zero calls.

### MOB-5 — Every session ends 30 days after sign-in; iOS then signs the user out and wipes local data, Android's keyboard and bubble stop until the app is reopened
- Severity: Medium
- Status: CONFIRMED (old finding API-5 is still open; the mobile effects are new here)
- Where: `backend/src/modules/auth/auth.service.ts:157` (refresh returns only an access token), `backend/src/config/env.ts:46` (`30d`); iOS `iOS/App/SessionModel.swift:60-73`, `:264-268` (`clearLocalSession` deletes history, clipboard history, shared preferences, consent); Android `data/remote/interceptor/TokenAuthenticator.kt:69-73` (tokens cleared), `presentation/screens/login/LoginViewModel.kt:58-70` (silent new login from Firebase, only when the login screen is created).
- What happens: 30 days after signing in, the refresh token is refused.
  - iOS: "You were signed out. Please sign in again." The check history and the pinned clipboard items are deleted, and analytics consent is reset. Firebase is still signed in, but nothing uses it to get new tokens.
  - Android: tokens are cleared. The keyboard panel says "sign in first", the bubble sends unauthenticated requests (MOB-4), and screens already open keep showing cached data with 401 errors. It heals only when the app's activity is created again (the login screen silently logs in with Firebase).
- Impact: every active user is interrupted monthly; iOS users lose local data each time. The two platforms behave differently for the same event.
- Fix: server: slide the refresh token (issue a new one on refresh; both clients already store a rotated token). Clients: when the refresh is refused and a Firebase user exists, exchange a fresh Firebase ID token once (`auth/login`) before ending the session; iOS must not delete local data for the same account.
- Test that would catch it: iOS `AuthRefreshTests`: refresh answered 401 with a Firebase user present → one `auth/login`, no `sessionEnded`. Android `TokenAuthenticatorTest`: the same with a fake re-login hook.

### MOB-6 — Undo and Redo on the pill overwrite the field without checking what it holds now
- Severity: Medium
- Status: CONFIRMED (code); how often it loses text depends on the host app (see device tests)
- Where: `Android/.../service/GrammarAccessibilityService.kt:186-187` (`session.undo()?.let(::writeToField)`), `:378-380` (`writeToField` passes no `expected`), `service/managers/NodeTextHandler.kt:176-209`; `assistant/CheckSession.kt:474-495` (state is changed before the write). Old finding AND-6 covered the wrong-field case (fixed by `fieldChanged`); this part is open.
- What happens: Yigly applies a fix; the Undo chip shows for 5 s. The user types more. The session only learns about typing from accessibility text events (delivered at most every 100 ms, and some apps send none for some edits). If Undo is tapped before the event arrives, the whole field is set back to the old text and the new typing is lost. Also, `undo()` moves the session to the old text first; if the app refuses the write, the session and the field disagree and the Redo offer is for text that was never there.
- Impact: lost typing in other apps; rare but silent. Accept and Use already follow "write first, check the field, then change state"; Undo and Redo do not.
- Fix: give `undo`/`redo` the same `write: (TextEdit) -> Boolean` as `accept`, built with `TextEdit.between(current, previous)`, and call `applyEditToField` (which checks `expected`). Change state only when the write succeeded; otherwise `clearUndo()` and set `writeFailed`.
- Test that would catch it: `WriteFirstTest`: undo when the field's live text differs from the session's text writes nothing and keeps the state.

### MOB-7 — The on-device rules can stop working with no trace, and the release build of this path has never run
- Severity: Medium
- Status: CONFIRMED (silent failure); PLAUSIBLE (that a release phone hits it)
- Where: `Android/.../assistant/rules/TibetanRules.kt:84-100` (any error → context dropped, `null`), `:102-133` (`loadFailures` never reset; after 3 the check is off for the life of the process, and the keyboard's process lives for weeks), `:190` (logging only in debug), `:72` (an answer whose `original` differs from the text is dropped silently). No instrumented test loads the bundle on a device (`app/src/androidTest` has only the keyboard tabs test); the unit tests run the desktop JVM build of QuickJS (`app/build.gradle.kts:283-290`), not the Android `.so`.
- What happens: a missing or broken native library on some ABI, an R8 problem, a bundle that fails to parse on the phone's QuickJS, or three transient failures: the instant check returns nothing for ever. The UI looks the same as "no mistakes found". Nobody is told. This is the same shape as the OpenRouter outage: a silent fallback (here: to nothing).
- Impact: the feature built on 25–26 Nov may be off for some or all release users without anyone knowing.
- Fix: track one event without text when the engine fails or gives up (`instant_check_failed`, props: `stage` = load/call/parse, error class), through the existing `EventSink`; reset `loadFailures` after a time (for example one retry an hour). Add an instrumented test that runs `TibetanRules.shared(context)` on two fixture lines, and run it once against a minified build.
- Test that would catch it: the instrumented test above in CI on the emulator; a dashboard number "instant checks answered / checks requested with Tibetan text" per app version.

### MOB-8 — Token storage can crash the keyboard at start
- Severity: Low
- Status: PLAUSIBLE (needs a device with a damaged Keystore entry to reproduce)
- Where: `Android/.../data/local/TokenManager.kt:26-38` (`MasterKey` built in the constructor, `EncryptedSharedPreferences.create` on first read, no try/catch); constructed on the main thread in `keyboard/ime/KeyboardAssistant.kt:59` (IME `onCreate`) and `service/utils/RepositoryFactory.kt:53`.
- What happens: on phones where the Keystore key or the encrypted file is unreadable (known with this library after some OS updates), the constructor or the first `hasValidToken()` throws. In the keyboard that is a crash in `onCreate` or when the ✨ panel opens: the user cannot type with Yigly at all. Backup is off, which removes the most common cause.
- Impact: a small number of users, but total loss of the keyboard for them.
- Fix: wrap key and prefs creation; on failure delete `encrypted_auth_prefs` and behave as signed out. Build `TokenManager` lazily in the keyboard so typing never depends on it.
- Test that would catch it: a unit test with a store factory that throws: `hasValidToken()` is false and no exception leaves `TokenManager`.

### MOB-9 — Requests in flight at sign-out write the old account back
- Severity: Low
- Status: PLAUSIBLE (timing race, not reproduced)
- Where: `Android/.../data/remote/interceptor/TokenAuthenticator.kt:64-68` (a refresh that finishes after sign-out saves tokens again; only the `Rejected` branch checks that nothing changed); `data/repository/QuotaRefresh.kt` (a quota read that finishes after `AccountData.clear` saves the old plan).
- What happens: sign out while a refresh or a quota read is running. Tokens of the signed-out account are stored again, so the keyboard's `blocker` passes and requests run as the old account; or the next account starts with the last account's plan (for example Premium shown until the next read).
- Impact: small window; wrong account or wrong plan for a short time.
- Fix: in the `Refreshed` branch save only if `tokens.getRefreshToken() == refreshToken`; cancel `QuotaRefresh` in `forgetAccount()`.
- Test that would catch it: `TokenAuthenticatorTest`: tokens cleared during the refresh call → nothing is saved.

### MOB-10 — Smaller items
- Severity: Low
- Status: CONFIRMED by reading unless marked
- Where and what:
  1. `Android/.../data/repository/AuthRepositoryImpl.kt:50-59`: `createAccount` does not sign Firebase out when the backend login fails (the sign-in paths do, `backendOrSignOut`). The user is left with a Firebase account and no session; trying "Create account" again says the email is in use.
  2. `Android/.../keyboard/core/ClipboardHistory.kt:15`: `Item` is written with Gson but has no `@SerializedName` and is outside the kept packages (`proguard-rules.pro:65-76`). If R8 names its fields differently in a later build, stored items read back as empty and are pruned: pinned clips vanish after an update. PLAUSIBLE.
  3. `Android/.../res/xml/accessibility_service_config.xml` declares focus and window events only; `GrammarAccessibilityService.kt:225-235` adds `TYPE_VIEW_TEXT_CHANGED` at run time. The store declaration and the real behaviour should match (Play policy review reads the declaration).
  4. `Android/.../presentation/screens/document/DocumentViewModel.kt:108-111`: the whole unsaved document is kept in `SavedStateHandle` on every keystroke. A very long document can pass the saved-state size limit and crash when the app goes to the background. PLAUSIBLE (no size cap found in the editor).
  5. `DocumentViewModel.kt:60-65`: "Check while typing" is read once when the editor opens; changing it in Settings has no effect on an open document.
  6. Android stores up to 20 copied texts (5,000 characters each, 1 hour, pinned for ever) in plain preferences by default (`KeyValueStore.kt:85-87`, `YiglyInputMethodService.kt:235-243`). iOS keeps the same data in a protected file and deletes it on sign-out; Android keeps it across sign-out. Decide if that difference is wanted.
- Fix: (1) call `backendOrSignOut()`-style cleanup in `createAccount`; (2) add `@SerializedName` to `Item`; (3) add `typeViewTextChanged` to the XML; (4) keep the draft in a file, or cap what goes into saved state; (5) observe `overlayPreferences.changes`; (6) owner's decision.
- Test that would catch it: (1) `AuthRepositoryImplTest`: backend refuses after create → Firebase signed out. (2) a test that the stored JSON has the keys `text`, `time`, `pinned`.

---

## Old findings: status on `main`

| Old ID | Status now |
|---|---|
| AND-1 body logging in release | Fixed (`HttpLogging`: no interceptor in release) |
| AND-2 keyboard in password / no-learning fields | Fixed (`FieldPrivacy`, set in `onStartInput`) |
| AND-3 bubble reads blocked and sensitive fields | Fixed (`FieldPolicy.mayRead`, default block list) |
| AND-4 backup of tokens and caches | Fixed (`allowBackup=false`, both rule files exclude everything) |
| AND-5 token refresh | Fixed, except the sign-out race (MOB-9) |
| AND-6 undo into another field | Wrong-field case fixed; unchecked overwrite still open (MOB-6) |
| AND-7 accessibility scope | Default block list added; service still covers all packages (by design) |
| AND-9 debug builds on production | Fixed (debug builds use a local API) |
| IOS-1, IOS-2, IOS-4, IOS-5, IOS-6 | Fixed (field privacy, protected history file cleared on sign-out, ThisDeviceOnly Keychain, checked write-back, cleaned model text) |
| IOS-9 package pins | `Package.resolved` is committed |
| AND-IOS-4, -7, KBD-1, KBD-2, KBD-4/5, AND-IOS-18 | Fixed |
| AND-IOS-3 / API-2 purchases | Mitigated: `PurchaseManager` is never started and no purchase button is shown; `billing/apple/verify` still has no server route (the client method remains, unused) |
| AND-IOS-1 iOS has no editor | Still open |
| API-5 refresh token fixed 30 days, no rotation | Still open (MOB-5) |
| EXT-5 / DSK-A-17 possible issues not shown on mobile | Still open: Android drops `possibleIssues` from the device rules and the server (`TibetanRules.kt:59-61`) |
| Parity: instant Tibetan check | Android has it; iOS does not on `main` (branches unmerged) |

## All findings by severity

| ID | Severity | Status | Title |
|---|---|---|---|
| MOB-1 | High | CONFIRMED | Thrown-away checks are charged; auto-check, panel close, iOS tab switch and iOS Improve cause them |
| MOB-2 | Medium | CONFIRMED | Android (and iOS) never opt in to the rules answer when the AI is down |
| MOB-3 | Medium | CONFIRMED | Translate swap desyncs session and field; in the editor a later Accept replaces the document |
| MOB-4 | Medium | CONFIRMED | Bubble sends text with no sign-in check |
| MOB-5 | Medium | CONFIRMED | 30-day session end: iOS signs out and wipes local data, Android keyboard/bubble stop |
| MOB-6 | Medium | CONFIRMED | Pill Undo/Redo overwrites the field unchecked |
| MOB-7 | Medium | CONFIRMED / PLAUSIBLE | On-device rules fail silently; release path never run on a device |
| MOB-8 | Low | PLAUSIBLE | Token storage failure crashes the keyboard |
| MOB-9 | Low | PLAUSIBLE | In-flight refresh or quota read at sign-out writes the old account back |
| MOB-10 | Low | mixed | Create-account half sign-in, clipboard item names under R8, accessibility declaration, saved-state size, setting read once, clipboard storage difference |

## Needs device test (exact steps)

1. **Release build, Tibetan instant check (never run):** build the minified release, install on a real arm64 phone. Turn on "Check while typing". In the app editor type a Tibetan sentence with a known rule error from `shared/rule-fixtures/tibetan-quick-check.json`. Expect a fix within about half a second with flight mode on. Repeat in the keyboard panel and with the bubble in another app. Then repeat on an Android 15 phone or emulator image with 16 KB pages.
2. **QuickJS after memory trim:** with a fix showing, send the app to the background for a minute, come back, edit the text. Expect the instant fix again (the context is freed on background and must reload).
3. **Emoji and offsets:** type `🙏 ` before the Tibetan sentence; accept the instant fix; the right syllable must change. Same with a stacked letter and with U+0F73 in the text before the fix.
4. **MOB-1 charging:** on a Free test account against a local backend, note `words.used`. With "Check while typing" on, type three words, pause 2 s, type one more word while the pill says "Checking". Read the quota: the cancelled check should not be there twice. On iOS: open the panel on a sentence, tap Rewrite while Review is loading, tap Review again; count the `/grammar/check-v2` requests in the backend log (expected today: 2).
5. **MOB-3:** bubble: translate, tap swap, tap Use: expect the "could not write" note today. Editor: translate, swap, open Review, accept one fix: check whether the document became the translation.
6. **MOB-6:** in a chat app accept a fix from the pill, type two letters quickly, tap Undo within the 5 s: check whether the two letters survive. Repeat in a browser text area and in a Compose-based app.
7. **MOB-4:** sign out in the app, keep the accessibility service on with "Check while typing", type in another app, and watch the local backend log for unauthenticated `/grammar/check-v2` requests.
8. **Keyboard write-back in real apps:** accept one fix and Accept all from the keyboard panel in WhatsApp, Gmail compose, Chrome text area, Google Docs. Confirm the right span changes and the cursor stays (`replaceSpan` relies on `getExtractedText`; apps that return a partial text or none use the key-by-key path).
9. **iOS keyboard memory:** open the panel on a 3,000-character field, run Check, Accept all, then Translate and Use; watch for the extension being killed (jetsam) and for the time the key-by-key replace takes.
10. **Sheet with unchanged setting:** with "Check while typing" off, open the bubble sheet, then change the field's text with a hardware keyboard or voice input while the sheet is open. The Review tab may show "Checking…" with nothing running (session is IDLE with no check scheduled); I could not confirm that text can change under the full-screen sheet.

## Checked and found fine

- **CheckSession state machine** for the instant-fix cases: accept or accept-all of instant fixes during a running check leaves the check running and starts one follow-up (`followUp`); a stale answer for changed text is never shown (`runCheck` compares the text); `setInstant` cannot overwrite a finished AI check; accepting or dismissing the last instant fix starts a check, so the keyboard panel does not rest on "Checking…"; no double request from `check()` (it refuses while CHECKING or READY for the same text). The only resting "Checking…" I could construct is device test 10.
- **QuickJS use:** calls are serialised by a mutex; heap (32 MB) and stack (512 KB) caps are set; a failed call drops the context and the next call reloads; text crosses the bridge as ASCII escapes both ways, so emoji do not shift offsets; the committed bundle has no character outside the BMP and no NUL (checked by script), so loading it through JNI is safe today. There is no time limit on a script (documented in the code; input is capped at 5,000 characters).
- **R8 rules for QuickJS and Gson:** the library's own consumer rules keep the classes its native code looks up (`QuickJs`, `QuickJsException`, the binding classes); `kotlin.Unit` is passed in from Kotlin, not looked up by name; `MemoryUsage` is not kept but is only used by `heapBytes()`, which production code never calls. `QuickCheckAnswer` and `GrammarCorrection` are in the kept DTO package. Events and feedback bodies use `@SerializedName`.
- **16 KB pages:** `libquickjs.so` 1.0.5 has 16 KB load alignment for all four ABIs (read from the cached AAR). It is the only native library I found in the dependencies.
- **Offsets:** `ServerOffsets` (trim + NFC, cluster by cluster) and `ReviewIssue.anchor`/`locateIn` refuse to splice into text that does not match; iOS `CorrectionLocator` and `DocumentEditor.replace` verify after each cursor move and delete.
- **Android token storage and refresh:** tokens in EncryptedSharedPreferences; one refresh at a time across all clients; session cleared only on 401/403; a rotated token is stored.
- **Android sign-out cleanup:** documents, stats, plan, profile, editor text; keyboard and bubble sessions reset through `AccountData.signOuts`.
- **Field privacy:** keyboard (password, visible password, number, phone, no-suggestions, incognito flag) and bubble (same rules, plus view-id names and the default block list; follows the keyboard's reading of incognito fields); own app never read in release.
- **Clipboard:** Android skips clips marked sensitive and records only while the keyboard is shown; iOS reads the pasteboard only when the 📋 page opens and skips concealed types.
- **Backups:** off on Android (manifest and both rule files); iOS history and clipboard files excluded from backup with complete file protection.
- **iOS purchases:** no purchase UI is reachable; `PurchaseManager.start` has no caller.
- **iOS Full Access:** every server feature and the App Group read is gated on `hasFullAccess`; typing works without it.
- **Rules bundle build:** CI (`pr-gate.yml:343`, `pr-gate.sh:252`) fails when the committed bundle differs from the TypeScript.

## Not checked

- Nothing was run: no build, no unit tests, no emulator, no phone. Every "Needs device test" item is unverified behaviour.
- The unmerged branches: iOS instant check (JavaScriptCore), personal dictionary, fair-use windows, analytics safety layer.
- What the server does with the request body before answering 401 (MOB-4), and whether a cached answer is charged.
- quickjs-kt's behaviour when a coroutine is cancelled in the middle of `evaluate` (library source not read).
- Android keyboard typing engine, suggestions, Wylie conversion, personal lexicon storage, emoji page; `FloatingButtonManager` and `KeyboardDetector` layout logic; Compose UI of Profile, Settings, Home and Login screens beyond their view models' sign-in and sign-out paths; notification settings; FCM.
- iOS app screens (Profile, Account, History, Sign-in views), iOS analytics and feedback code, the Xcode project settings, entitlements and privacy manifest.
- Play and App Store listing texts and declarations (only the manifest and the accessibility XML were read).
- Web fields in browsers: accessibility gives no `inputType` for them, so the bubble's number/OTP rules may not apply there; not verified.
- HTTP timeouts (30 s on both platforms) against real AI response times for long Tibetan text.
- `shared/keyboard-fixtures` content and the Tibetan language model files.
