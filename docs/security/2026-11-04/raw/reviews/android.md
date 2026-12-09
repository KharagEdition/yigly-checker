# Android audit — Yigly Checker (`Android/YiglyChecker/`) — 2026-11-04

Worktree: `C:\@work_file\@Kharag_Edition\Yigly_Checker\yigly-checker\.claude\worktrees\quirky-payne-a0d20d`
All paths below are relative to `Android/YiglyChecker/app/` of that worktree; `src/` = `src/main/java/com/kharagedition/yiglychecker/`.
Threat model: `docs/security/2026-11-04/THREAT-MODEL.md` (actors T1–T7, boundaries B1–B7, abuse cases AC1–AC14).
Read-only review; no file modified; no request sent anywhere. `./gradlew lint` was NOT run (needs the Android SDK and dependency downloads on this machine — not "quick").
PR-RULES.md is not on this branch; the "Mobile" row quoted below is from commit `11959ec` (`chore/pr-gate`): *"Skip password/secure fields in the accessibility service, keyboard and desktop reader. No user text in logs in release builds. Tokens in Keystore."*

---

### AND-1 OkHttp `HttpLoggingInterceptor.Level.BODY` is on in release: every request/response body (other apps' text, Firebase ID token, our access + refresh JWTs) and the `Authorization` header go to logcat — High (confidence: high)
Where: `src/di/NetworkModule.kt:40-47`; `src/service/utils/RepositoryFactory.kt:36-43` (the accessibility service's and the IME's client); `proguard-rules.pro:5-10` (only `Log.d/v/i/e` are stripped)
Actor → boundary: T7 (anything that can read logcat: adb/USB-debugging on an unlocked phone, OEM "log collector"/bug-report tools, a bug report the user shares with support, pre-4.1-style `READ_LOGS` privileged apps) → B4 (accessibility/IME → network) and B7 (OS → client storage of secrets). Abuse cases AC9, AC10, AC14.
What is wrong:
Both production OkHttp clients add a body-level logging interceptor unconditionally. `HttpLoggingInterceptor` writes through `Platform.get().log()` → `android.util.Log.println()`, which the `-assumenosideeffects` rule in `proguard-rules.pro` does **not** cover (it lists `d/v/i/e` only), so the calls survive R8. `redactHeader("Authorization")` is never called, so the bearer token is printed on every call. `Analytics.kt:155` even documents the intent ("A small client of its own: no body logging (feedback carries user text)") — the two main clients do not follow it.
Why it matters / attack scenario:
1. User enables the accessibility service, types a WhatsApp message, opens the pill → `POST /v1/grammar/check-v2` with the full message is logged in clear: `{"text":"...","language":"auto"}` plus `Authorization: Bearer eyJ...`.
2. At sign-in, `POST /v1/auth/login` logs `{"firebaseToken":"<Firebase ID token>"}` and the response `{"accessToken":"...","refreshToken":"..."}` — a 30-day refresh JWT (asset A2) in the device log buffer.
3. Anyone with `adb logcat` (repair shop, borrowed laptop with USB debugging authorised, a bug report attached to a support e-mail) harvests both the text (asset A1) and the account (A2).
Proof: source → sink:
```kotlin
// NetworkModule.kt:40-47 (release build type, isMinifyEnabled = true, no BuildConfig.DEBUG gate)
val loggingInterceptor = HttpLoggingInterceptor().apply { level = HttpLoggingInterceptor.Level.BODY }
return OkHttpClient.Builder().addInterceptor(authInterceptor).addInterceptor(RequestIdInterceptor())
    .addInterceptor(loggingInterceptor)   // → Platform.log → Log.println(INFO, "okhttp.OkHttpClient", body)
```
Test: `NetworkModuleTest.release_client_has_no_body_logging()` — build the client via `NetworkModule.provideOkHttpClient(...)` and assert `client.interceptors.none { it is HttpLoggingInterceptor && it.level != NONE }` (run with `BuildConfig.DEBUG=false`, or assert `level == NONE` whenever `!BuildConfig.DEBUG`). Device evidence: `adb logcat -s okhttp.OkHttpClient` on a release build while tapping the pill.
How to fix:
```kotlin
// NetworkModule.kt and RepositoryFactory.kt
val loggingInterceptor = HttpLoggingInterceptor().apply {
    level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.HEADERS else HttpLoggingInterceptor.Level.NONE
    redactHeader("Authorization")
}
```
Better: `if (BuildConfig.DEBUG) builder.addInterceptor(loggingInterceptor)` so the class is removed from release entirely, and add `public static *** w(...); public static *** println(...);` to the `-assumenosideeffects` block (Log.w is also not stripped today).
Test to add: the JUnit test above, plus a `proguard-rules.pro` review check in `/pr-check` (grep for `Level.BODY` outside a `BuildConfig.DEBUG` branch).
Standard: MASVS-STORAGE-2 (no sensitive data in logs), MASTG-TEST-0003 / MASTG-TEST-0203 (logging of sensitive data).
Variants: Desktop `Desktop/src-tauri/src/*.rs` — check `tracing`/`log` of request bodies; iOS `iOS/Packages/YiglyCore/Sources/YiglyCore/API/APIClient.swift` — check `print`/`os_log` of bodies. Same two files in Android share the pattern (`NetworkModule.kt`, `RepositoryFactory.kt`).
PR-RULES mapping: Mobile row — "No user text in logs in release builds" (violated).

---

### AND-2 The IME has no password / no-personalised-learning gating: the ✨ panel reads password fields with `getExtractedText` and sends them to the API; `LearnedWords`/`PersonalLexicon` learn from password and incognito fields; the "Save history" setting is never honoured — High (confidence: high)
Where: `src/keyboard/ime/YiglyInputMethodService.kt` (no override of `onStartInput`/`onStartInputView` inspects `EditorInfo.inputType`; grep for `inputType`, `TYPE_TEXT_VARIATION`, `NO_PERSONALIZED_LEARNING`, `isPassword` in `src/keyboard/` returns only `InputConnectionDocument.kt:76` which looks at `TYPE_TEXT_FLAG_MULTI_LINE`); `src/keyboard/ime/InputConnectionDocument.kt:87-91` (`visibleText()` → `getExtractedText`), `:27-35` (`getTextBeforeCursor/AfterCursor/getSelectedText`); `src/keyboard/ime/KeyboardAssistant.kt:97-104` (`panelOpened` → `session.setText` → `onSheetOpened(REVIEW)` → `openTab` → `session.check()` → network); `src/keyboard/core/TypingEngine.kt:165,176,330` (`learn`), `:201-213` (`observeCommit` → `didCommit` → `PersonalLexicon.record`); `src/keyboard/core/english/LearnedWords.kt:30-36`; `src/keyboard/core/predict/PersonalLexicon.kt:43-55,105-112`; `src/keyboard/ime/KeyboardEngines.kt:27-41` (plain `SharedPreferences "yigly_keyboard"`); `src/keyboard/core/KeyValueStore.kt:34,65-67` (`saveHistory` declared, never read anywhere: grep shows no consumer).
Actor → boundary: T4/T7 → B4 (keyboard → network) and B7 (OS → client storage). Abuse cases AC9, AC10, AC14.
What is wrong:
- The IME never checks `EditorInfo.inputType` for `TYPE_TEXT_VARIATION_PASSWORD`, `TYPE_TEXT_VARIATION_WEB_PASSWORD`, `TYPE_TEXT_VARIATION_VISIBLE_PASSWORD`, `TYPE_NUMBER_VARIATION_PASSWORD`, nor `imeOptions & IME_FLAG_NO_PERSONALIZED_LEARNING` (set by Chrome incognito, Gmail confidential mode, banking apps, Signal's "incognito keyboard" setting).
- With the keyboard on a password field the ✨ key is still shown; `panelOpened()` reads the whole field (`getExtractedText` returns the real characters, not bullets) and, because Review runs on open, posts it to `POST /v1/grammar/check-v2` (through the server to the LLM provider, into Redis cache and, on a thumbs tap, into Firestore `feedback`).
- `TypingEngine` learns the word typed whenever the user taps the verbatim suggestion or backspaces an autocorrection (`learn`), and for Tibetan **every committed syllable** is counted into `PersonalLexicon` (`didCommit`). Both persist in clear text in `shared_prefs/yigly_keyboard.xml` (`learnedWords.v1`, `tibetanPersonal.v1`), which `allowBackup="true"` + empty rules ships to Google cloud backup / device-to-device transfer (AND-4). The Kdoc says "never leaves the device" — the backup does take it off the device.
- `KeyboardSettings.saveHistory` exists (same key as iOS) but nothing reads it: a user who turns it off still has words learned.
Why it matters / attack scenario:
1. User signs in to their bank in Chrome with the Yigly keyboard, taps the ✨ to "check" (or by accident — the key sits in the suggestion bar): the password is sent to our backend and the LLM provider, cached 6 h in Redis under `md5(params)`, and shows in the pill history / feedback if they thumb it.
2. User types a Tibetan or English password that autocorrect "fixes", backspaces to undo (a very common gesture) → `learn(undo.typed)` stores the real password string in `yigly_keyboard.xml`, which is then backed up (T7 with the Google account, or anyone restoring the backup to a new phone).
3. A privacy-conscious user enables Chrome incognito; every other Gboard-compatible keyboard stops learning; Yigly keeps learning.
Proof:
```kotlin
// KeyboardAssistant.kt:97-104 — no EditorInfo check anywhere on this path
fun panelOpened() {
    if (blocker != null) return
    val current = currentSource()          // → document.visibleText() → ic.getExtractedText(ExtractedTextRequest(), 0)
    session.setText(current?.text ?: "")
    controller.onSheetOpened(AssistantTab.REVIEW)   // → openTab(REVIEW) → session.check() → repository.checkGrammar(text)
}
// TypingEngine.kt:327-331
if (undo != null && doc.textBeforeCursor.endsWith(undo.replacement + undo.separator)) {
    ... (if (script == Script.TIBETAN) tibetan else english)?.learn(undo.typed)   // persisted via LearnedWords/PersonalLexicon
```
Tests that prove it: `TypingFixtureTest`-style JUnit with `InMemoryKeyValueStore`: `TypingEngine` + fake `TextDocument` flagged as password (after the fix adds the flag) → type "hunter2", undo autocorrect → `assertThat(store.getString("learnedWords.v1")).isNull()`. Today the equivalent assertion fails (words are learned) — the pure-Kotlin engine makes this a unit test, no device needed. For the network path: `KeyboardAssistant` is not unit-testable today (needs Context); after the fix, a `FakeAssistantRepository` (exists in `src/test/.../assistant/FakeAssistantRepository.kt`) can assert `checkGrammar` was never called when `isSecureField` is true.
How to fix:
```kotlin
// YiglyInputMethodService.kt
private var secureField = false
private var noLearning = false
override fun onStartInput(info: EditorInfo?, restarting: Boolean) {
    super.onStartInput(info, restarting)
    val cls = info?.inputType?.and(EditorInfo.TYPE_MASK_CLASS) ?: 0
    val variation = info?.inputType?.and(EditorInfo.TYPE_MASK_VARIATION) ?: 0
    secureField = (cls == EditorInfo.TYPE_CLASS_TEXT && variation in setOf(
            EditorInfo.TYPE_TEXT_VARIATION_PASSWORD, EditorInfo.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            EditorInfo.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)) ||
        (cls == EditorInfo.TYPE_CLASS_NUMBER && variation == EditorInfo.TYPE_NUMBER_VARIATION_PASSWORD)
    noLearning = secureField || (info?.imeOptions ?: 0) and EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING != 0
    model.assistantAvailable = !secureField     // hide the ✨ key; KeyboardAssistant.blocker returns a "not on password fields" string
    engine.learningEnabled = !noLearning && KeyboardEngines.settings(this).saveHistory
}
```
In `TypingEngine`, guard the three `learn(...)` calls and `observeCommit` with `if (learningEnabled)`; in `KeyboardAssistant.panelOpened/select` return early when the host says the field is secure; also turn suggestions/autocorrect off on password fields (as LatinIME does). Add `android:supportsSwitchingToNextInputMethod` is already set; nothing else needed in `method.xml`.
Test to add: `TypingEngineLearningTest.doesNotLearnOnSecureOrNoLearningFields()`; `KeyboardAssistantTest.panelOpenedOnPasswordFieldSendsNothing()` (after extracting the Context-free part); shared fixture in `shared/keyboard-fixtures` so iOS gets the same rule.
Standard: MASVS-PRIVACY-1 / MASVS-STORAGE-1; MASTG-TEST-0206 (keyboard cache / sensitive data in third-party keyboards); Android IME guideline `IME_FLAG_NO_PERSONALIZED_LEARNING`.
Variants: iOS `iOS/Keyboard/KeyboardViewController.swift`, `AssistantModel.swift` — grep for `isSecureTextEntry` in `iOS/Keyboard/` returns nothing, so the iOS keyboard almost certainly has the same gap (`textDocumentProxy.isSecureTextEntry`, `keyboardType`); Desktop `Desktop/src-tauri/src/text_access/windows.rs:183` already checks `is_password()` (good reference). Android accessibility service: see AND-3.
PR-RULES mapping: Mobile row — "Skip password/secure fields in the … keyboard" (violated).

---

### AND-3 Accessibility service: the package blocklist and the own-app exclusion only hide the pill; text is still read on every focus/text-change and auto-sent when "check while typing" is on; `VISIBLE_PASSWORD`/`inputType` variants and `getText()` have no password check — Medium (confidence: high)
Where: `src/service/GrammarAccessibilityService.kt:226-257` (`handleViewFocused`, `handleTextChanged` call `session.setText` unconditionally for any non-`isPassword` editable node), `:280-296` (`refreshPill` is the only place `blockedPackages` and `pkg != packageName` are consulted — it only toggles the pill), `:199-207` (`TYPE_VIEW_TEXT_CHANGED` registered at runtime although absent from `res/xml/accessibility_service_config.xml:3`); `src/assistant/CheckSession.kt:97-109` (`autoCheck` → `runCheck` after 1.5 s); `src/service/managers/NodeTextHandler.kt:70-102` (`getText` reads `findFocus(FOCUS_INPUT)` with no `isPassword` test), `:41-64` (`extractActualText` never checks `node.inputType`); `src/data/local/OverlayPreferences.kt:16` (`checkWhileTyping` default false).
Actor → boundary: T4/T7 → B4 (accessibility → network). Abuse case AC9.
What is wrong:
- `OverlaySettings.blockedPackages` ("Yigly stays off in … apps you blocked", class Kdoc line 60) is enforced in `refreshPill()` only. `handleViewFocused` and `handleTextChanged` still copy the field into `CheckSession`; with `checkWhileTyping` on, `CheckSession.setText` posts it to `/v1/grammar/check-v2` 1.5 s after typing stops, pill or no pill. Same for the app's own screens in release (`pkg != packageName` guards only the pill): the e-mail typed on the Yigly login screen is sent to the grammar API.
- Password detection relies solely on `AccessibilityNodeInfo.isPassword`. The framework sets it from the password transformation / non-visible password input types; a field switched to `TYPE_TEXT_VARIATION_VISIBLE_PASSWORD` by a "show password" eye icon reports `isPassword == false`, so `TYPE_VIEW_TEXT_CHANGED` then delivers the real password and auto-check sends it. `AccessibilityNodeInfo.getInputType()` (API 19+) is never consulted.
- `NodeTextHandler.getText(rootInActiveWindow)` (used on pill tap) re-reads whichever node has input focus with no password check; it trusts that the pill was hidden in time (`fieldAllowed` is updated only on `TYPE_VIEW_FOCUSED`, and `KeyboardDetector` hides the pill asynchronously 150–1150 ms later).
Why it matters / attack scenario: User drops the pill on the X while in their banking app (the UI promises Yigly is "blocked" there — toast `a_pill_blocked_toast`), has "Check while typing" on → every amount/IBAN/note typed in that app still leaves the device. Second scenario: user taps "show password" on a login form, types the password → `isPassword` false → sent. Both leak A1 across B4 with the user believing the opposite.
Proof: `GrammarAccessibilityService.kt:248-256`:
```kotlin
private fun handleTextChanged(event: AccessibilityEvent) {
    val source = event.source ?: return
    if (isEditableField(source) && !source.isPassword) {      // no blockedPackages, no packageName, no inputType check
        val text = source.text?.toString() ?: ""
        nodeTextHandler.updateCachedText(text)
        session.setText(text)                                   // autoCheck → network after 1.5 s
```
Test: pure-Kotlin: `CheckSessionTest.autoCheckSendsWhenTextSet()` already demonstrates that `setText` with `autoCheck=true` reaches `repository.checkGrammar` (see `src/test/.../assistant/CheckSessionTest.kt`). The missing gate must live in the service; extract the decision into a pure function `FieldPolicy.allows(packageName, isPassword, inputType, blocked, ownPackage, isDebug): Boolean` and unit-test it (`FieldPolicyTest.blockedPackageIsNeverRead()`, `visiblePasswordIsNeverRead()`). Device evidence otherwise: `adb logcat -s okhttp.OkHttpClient` (AND-1 makes it trivially visible) while typing in a blocked app.
How to fix:
```kotlin
private fun fieldAllowed(node: AccessibilityNodeInfo): Boolean {
    val pkg = node.packageName?.toString()
    if (pkg != null && (pkg in settings.value.blockedPackages || (!BuildConfig.DEBUG && pkg == packageName))) return false
    if (node.isPassword) return false
    val cls = node.inputType and EditorInfo.TYPE_MASK_CLASS
    val v = node.inputType and EditorInfo.TYPE_MASK_VARIATION
    return !((cls == EditorInfo.TYPE_CLASS_TEXT && v in PASSWORD_VARIATIONS) || (cls == EditorInfo.TYPE_CLASS_NUMBER && v == EditorInfo.TYPE_NUMBER_VARIATION_PASSWORD))
}
// use it in handleViewFocused, handleTextChanged (return + session.reset() when false) and in NodeTextHandler.getText/replaceText (skip nodes that fail it)
```
Also move `TYPE_VIEW_TEXT_CHANGED` into `accessibility_service_config.xml` so the declared scope matches what the service receives, and make `refreshPill`'s predicate reuse the same function.
Test to add: `FieldPolicyTest` as above; `GrammarAccessibilityServiceTest` is not feasible without Robolectric — add Robolectric only if the team wants device-free coverage.
Standard: MASVS-PRIVACY-1, MASVS-PLATFORM-1; MASTG-TEST-0206; Google Play Accessibility API policy (data collected only for the disclosed purpose).
Variants: Desktop `Desktop/src-tauri/src/text_access/mod.rs:93` has a blocklist concept — verify it is enforced at read time, not only in the pill. iOS keyboard: AND-2.
PR-RULES mapping: Mobile row — "Skip password/secure fields in the accessibility service" (partially violated: visible-password and blocklist paths).

---

### AND-4 `allowBackup="true"` with empty `backup_rules.xml` / `data_extraction_rules.xml`: keyboard learned words, cached profile (voice sample), cached documents, Firebase Auth's persisted session and the Tink keyset are copied to cloud backup / device-to-device transfer; the encrypted token prefs become undecryptable after restore (crash) — Medium (confidence: medium)
Where: `src/main/AndroidManifest.xml:19-21`; `src/main/res/xml/backup_rules.xml:8-13` (sample file, everything included); `src/main/res/xml/data_extraction_rules.xml:6-12` (TODO left); `src/data/local/TokenManager.kt:18-30` (EncryptedSharedPreferences `encrypted_auth_prefs` + Keystore master key; library `androidx.security:security-crypto:1.1.0-alpha06`, `build.gradle.kts:229`); `src/data/local/AppPreferences.kt:93-138` (`cached_profile` incl. `preferences.voiceSample`, `cached_documents`, `cached_quota` in plain `app_prefs`); `src/keyboard/ime/KeyboardEngines.kt:27` (`yigly_keyboard`).
Actor → boundary: T7 (someone with the user's Google account/backup, or restoring a D2D transfer; forensic extraction of the backup) → B7 (OS → client storage). Abuse case AC14.
What is wrong:
With no `<exclude>` rules every `shared_prefs/*.xml`, `files/` and `datastore/` is in the backup set:
- `yigly_keyboard.xml` — `learnedWords.v1`, `tibetanPersonal.v1` (text fragments the user typed, AND-2).
- `app_prefs.xml` — `cached_profile` (writing sample of the user, e-mail, country/age group), `cached_documents` (document contents if `Document` carries them).
- `com.google.firebase.auth.api.Store.*.xml` — Firebase Auth persists the signed-in user including the STS refresh token in plain SharedPreferences; restoring it on a new device restores the Firebase session (confidence medium: SDK-internal format, cannot be verified from the repo).
- `encrypted_auth_prefs.xml` + `__androidx_security_crypto_encrypted_prefs__.xml` — ciphertext and a keyset wrapped with a Keystore key that does **not** travel. On the restored device `EncryptedSharedPreferences.create` throws (`AEADBadTagException`/`KeyStoreException`); `TokenManager.sharedPreferences` is lazy, so the first `getAccessToken()` (inside `AuthInterceptor.intercept`, `isUserLoggedIn`, `KeyboardAssistant.blocker`) throws an uncaught exception → crash loop until the user clears data. `security-crypto` is also deprecated by Google (2024) and 1.1.0-alpha06 is three years old.
Why it matters / attack scenario: An attacker with the victim's Google account password restores the backup onto their own phone: they get the learned-word list (fragments of messages/passwords), the profile, and — if the Firebase store restores as believed — a live Firebase session that `authenticateWithBackend()` turns into fresh Yigly JWTs. Android 9+ encrypts cloud backups with the lock-screen secret, which limits the cloud path to Google-account + PIN; D2D transfer and rooted-device extraction are not limited. The crash is an availability issue hit by every user who gets a new phone.
Proof:
```xml
<!-- backup_rules.xml: sample file, nothing excluded -->
<full-backup-content>
    <!-- <include domain="sharedpref" path="."/> <exclude domain="sharedpref" path="device.xml"/> -->
</full-backup-content>
```
Test: no unit test can cover backup rules; verify with `adb shell bmgr backupnow com.kharagedition.yiglychecker` then `adb shell bmgr restore`, or by resource-parsing the XML in a JUnit test (`BackupRulesTest`: parse `backup_rules.xml` and assert `exclude` entries for the four files).
How to fix:
```xml
<!-- backup_rules.xml (API < 31) -->
<full-backup-content>
    <exclude domain="sharedpref" path="encrypted_auth_prefs.xml"/>
    <exclude domain="sharedpref" path="__androidx_security_crypto_encrypted_prefs__.xml"/>
    <exclude domain="sharedpref" path="yigly_keyboard.xml"/>
    <exclude domain="sharedpref" path="app_prefs.xml"/>
    <exclude domain="sharedpref" path="com.google.firebase.auth.api.Store.*.xml"/>  <!-- glob not supported: list the real name, found with `adb shell run-as … ls shared_prefs` -->
</full-backup-content>
<!-- data_extraction_rules.xml (API 31+): the same list under <cloud-backup> and <device-transfer> -->
```
Simplest and safest: `android:allowBackup="false"` — nothing in the app needs restoring (settings are tiny; the account is re-signed-in). Also wrap `EncryptedSharedPreferences.create` in `try/catch` that deletes both prefs files and recreates them, and plan the migration off `security-crypto` (Tink directly, or Keystore-wrapped AES with `javax.crypto`).
Test to add: `BackupRulesTest` (XML parse) and a manual restore test in the Android release checklist.
Standard: MASVS-STORAGE-1 / MASVS-STORAGE-2; MASTG-TEST-0009 (backups), MASTG-BEST-0001.
Variants: iOS `iOS/Packages/YiglyCore/Sources/YiglyCore/Auth/TokenStore.swift` — check `kSecAttrAccessible…ThisDeviceOnly` and app-group keychain sharing (AC14); Desktop `auth.rs` plain store (AC14).
PR-RULES mapping: Mobile row — "Tokens in Keystore" (met for the JWTs, but the Firebase session and the learned text are not covered). Propose adding: "`allowBackup` is off, or backup rules exclude every prefs/file that holds tokens or user text."

---

### AND-5 `TokenAuthenticator`: unsynchronised refresh (N parallel 401s → N refresh calls), rotated refresh token from the response is ignored, any transient error wipes the session, no retry cap beyond OkHttp's 20 follow-ups — Low (confidence: high)
Where: `src/data/remote/interceptor/TokenAuthenticator.kt:26-87` (`authenticate` has no lock, no `response.priorResponse` count check, `saveTokens(newAccessToken, refreshToken)` at `:69` stores the *old* refresh token, `catch (e: Exception) { clearTokens() }` at `:82-85`).
Actor → boundary: T2/T3 → B1 (client → API, token lifecycle). Abuse case AC1 (replay) / availability.
What is wrong: The accessibility service, the IME and the app share one `RepositoryFactory`/Hilt client; a burst of requests after the 1-h access token expires produces several concurrent `authenticate()` calls, each posting the same refresh token to `/v1/auth/refresh`. If the backend ever rotates refresh tokens (or detects reuse and revokes the family — a standard hardening the backend reviewer may propose), the client is the first thing that breaks: it never reads `data.refreshToken` from the response, and it clears both tokens on a timeout, logging the user out silently (the pill then says "Sign in to Yigly Checker to use this"). If the server answers 401 to a request carrying a freshly refreshed token, OkHttp calls `authenticate` again, up to 20 times → 20 refresh calls per failed request.
Why it matters: Security-wise it blocks the backend from adopting refresh-token rotation/reuse detection (which is what would make a leaked refresh token — see AND-1, AND-4 — short-lived). Operationally it causes random sign-outs under flaky networks.
Proof:
```kotlin
// TokenAuthenticator.kt:65-74
val newAccessToken = data?.get("accessToken")
if (newAccessToken != null) {
    tokenManager.saveTokens(newAccessToken, refreshToken)   // ← refresh token from the response ignored
```
Test: `TokenAuthenticatorTest.concurrent401sRefreshOnce()` — MockWebServer returns 401 for two parallel calls, then 200 for `/auth/refresh`; assert exactly one `/auth/refresh` request. `TokenAuthenticatorTest.savesRotatedRefreshToken()` — refresh response contains a new `refreshToken`; assert `tokenManager.getRefreshToken()` equals it. `networkErrorDuringRefreshKeepsTokens()`.
How to fix:
```kotlin
@Synchronized override fun authenticate(route: Route?, response: Response): Request? {
    if (response.code != 401 || responseCount(response) >= 2) return null
    val current = tokenManager.getAccessToken()
    val sent = response.request.header("Authorization")?.removePrefix("Bearer ")
    if (current != null && current != sent) return retryWith(response, current)   // another thread already refreshed
    ... perform refresh ...
    tokenManager.saveTokens(data["accessToken"], data["refreshToken"] ?: refreshToken)
    // on IOException: return null WITHOUT clearing tokens; clear only on a definitive 401/403 from /auth/refresh
}
```
Test to add: the three tests above (MockWebServer is available via OkHttp; add `com.squareup.okhttp3:mockwebserver`).
Standard: MASVS-AUTH-2 / MASVS-AUTH-3 (session management); OWASP ASVS 3.3.
Variants: iOS `APIClient.swift` refresh path; Desktop `auth.rs`; Web `src/lib/api-client.ts` — same three questions (lock, rotation, clear-on-transient-error).
PR-RULES mapping: no rule covers this — propose: "Token refresh is serialised, stores the rotated refresh token, and never clears the session on a transport error."

---

### AND-6 Model output written back into the wrong field (stale node / identical-text edge cases) and the IME's selection path has no staleness check — Low (confidence: medium)
Where: `src/service/managers/NodeTextHandler.kt:107-135` (`replaceText` tries the cached node, then whatever node has input focus, with no identity/password check); `src/service/GrammarAccessibilityService.kt:171-172` (Undo/Redo chip writes `session.undo()` into the current node up to 5 s after the change), `:226-239` (`handleViewFocused` swaps the cached node); `src/assistant/CheckSession.kt:97-109` (`setText` returns early when the new field's text equals the old one, so `undoStack` survives a field switch with equal text); `src/keyboard/ime/KeyboardAssistant.kt:135-140` + `InputConnectionDocument.kt:113-115` (`replaceSelection` commits the result over whatever is selected now; only `replaceWhole` re-checks `expected`).
Actor → boundary: T4 → B3 (model output → write-back into another app). Abuse case AC6.
What is wrong: The happy paths are guarded (`runCheck` discards results if `text` changed; `replaceWhole` compares the field to `expected`; `ReviewIssue.anchor/locateIn` bound-check offsets). The gaps: (a) Undo/Redo: focus moves to another non-password field whose text equals the previous one (two empty fields are the common case: field A was emptied by a rewrite, user taps empty field B within 5 s, taps Undo → A's old text is `ACTION_SET_TEXT` into B); (b) `replaceText` falls back to `findFocus(FOCUS_INPUT)` without checking `isPassword`/package — a rewrite can land in a password field or in a different app's field if the cached node action failed; (c) IME `replaceSelection` writes the result over the *current* selection even if the user changed it while the request was in flight.
Why it matters: Model/LLM output (untrusted, T4 can shape it via prompt injection in the source text) is written into a field the user did not intend — e.g. into a chat "send" box or a password field — with no confirmation. Low because each needs a timing coincidence, and the text is the user's own session text.
Proof: `CheckSession.kt:97-103`: `if (text == _state.value.text) return` — history is kept; `GrammarAccessibilityService.kt:171`: `onUndo = { session.undo()?.let(::writeToField) }` → `NodeTextHandler.replaceText(text, rootInActiveWindow)` → `currentFocusedNode` (now field B).
Test: `CheckSessionTest.undoIsForgottenWhenFieldChanges()` — `setText("x")`, `replaceWholeText("")`, `setText("")` (new field, same empty text) → `assertThat(session.undo()).isNull()`. Fails today. For (b)/(c) only device evidence.
How to fix: give `CheckSession` an explicit `fieldChanged()` (called from `handleViewFocused` whenever the node identity — `AccessibilityNodeInfo.equals` / `viewIdResourceName` + window id — changes) that calls `forgetHistory()` regardless of text equality; in `NodeTextHandler.replaceText` only write to a node that passes the same `fieldAllowed` predicate as AND-3 and whose `packageName` equals `currentPackage`; in `KeyboardAssistant.writeText` for selections, compare `document.selectedText` with `src.text` before `replaceSelection` and return false otherwise.
Test to add: the `CheckSessionTest` above; `KeyboardAssistantTest.selectionChangedWhileInFlightWritesNothing()` once `KeyboardAssistant` is split from `Context`.
Standard: MASVS-CODE-4 (input/output validation), MASVS-PLATFORM-1.
Variants: Desktop `text_access/*.rs` write-back (same stale-focus question); iOS `AssistantModel.swift` (`textDocumentProxy` write-back).
PR-RULES mapping: LLM row — "treat model output as untrusted (validate offsets/lengths before applying)" — offsets are validated; target-field validation is the gap. Propose adding "…and write it back only into the field it was read from."

---

### AND-7 Accessibility reach: `packageNames=""` (all apps), `canRetrieveWindowContent`, no default blocklist for banking apps / password managers, FLAG_SECURE windows are read like any other, `isAccessibilityTool="false"` — Low (confidence: high)
Where: `src/main/res/xml/accessibility_service_config.xml:3-11`; `src/data/local/OverlayPreferences.kt:26` (`blockedPackages` default `emptySet()`); `src/service/GrammarAccessibilityService.kt:280-296`.
Actor → boundary: T7/T4 → B4. Abuse case AC9.
What is wrong: The service is correctly declared with `BIND_ACCESSIBILITY_SERVICE` and only three event types in XML (plus `TYPE_VIEW_TEXT_CHANGED` added at runtime — AND-3). But it is opt-out per app: nothing is blocked until the user drags the pill to the X in each app. Android gives accessibility services the content of `FLAG_SECURE` windows (the flag stops screenshots, not accessibility), so banking apps, password managers' vaults and OTP fields are readable; only `isPassword` fields are skipped. `isAccessibilityTool="false"` is correct (Yigly is not an assistive tool) and triggers Play's restricted-use review — the Play declaration must describe exactly this data flow.
Why it matters: Trust/compliance more than exploit: a one-off bug (AND-3) in a service that sees everything has blast radius "every app". A short default blocklist (major banking packages, Bitwarden/1Password/KeePass/LastPass/Google Password Manager, authenticator apps, `com.android.settings`, the system credential/keyguard packages) shrinks it, and it is what reviewers (Play, users) expect.
Proof: `accessibility_service_config.xml:9` `android:packageNames=""`; `OverlaySettings.blockedPackages = emptySet()`.
Test: `OverlayPreferencesTest.defaultBlocklistContainsPasswordManagers()` after adding a `DefaultBlocklist` object.
How to fix: add `DefaultBlocklist` (merged with user additions, user can un-block) and consult it from the `fieldAllowed` predicate of AND-3; document the exact data flow in the Play "Accessibility API" declaration and in `AccessibilityConsentDialog.kt`.
Test to add: as above.
Standard: MASVS-PRIVACY-1/2; Google Play AccessibilityService API policy.
Variants: Desktop `text_access/mod.rs:93` has an "Own windows" rule; add the same category blocklist there (browsers' password fields are already `is_password`).
PR-RULES mapping: no rule covers this — propose: "Readers of other apps' text ship a default blocklist of password managers, banking and authenticator apps."

---

### AND-8 Thumbs up/down sends the full input and output text of another app's field to `/v1/feedback` on one tap; the inline notice only appears on the "What went wrong?" sheet — Info (confidence: high)
Where: `src/assistant/FeedbackSession.kt:108-118` (`thumbsUp` → `send(request(target, UP))` with `includeText = true` default at `:206-222`), `:196-204` (`dismiss` after 👎 also sends); `src/assistant/AssistantController.kt:531-546` (`grammarTarget` carries `inputText` = the whole field); `src/data/feedback/Feedback.kt:164-165`; `src/main/res/values/strings_feedback.xml:13,43,51` (notices exist for the sheet, not for the thumbs).
Actor → boundary: user → B5 (Firestore `feedback`, BigQuery `analytics.feedback` retain the text; AC10).
What is wrong: Nothing is sent without a tap, and the sheet explains it — this is by design (FEEDBACK-AND-TRACKING.md). But the 👍 next to a result in the pill's sheet transmits the complete text of, e.g., a WhatsApp message with no notice and no "include text" choice, and the text is then stored indefinitely in Firestore/BigQuery. Noted so the privacy policy and the backend's retention review (AC10) cover it.
Proof: `FeedbackSession.kt:117` `scope.launch { send(request(target, FeedbackRating.UP)) }` → `FeedbackRequest.build(includeText = true)`.
How to fix: product decision — either send thumbs without text (`includeText = false` for ratings; keep `requestId` so the backend can join it to its own log) or show the `f_notice` string once under the thumbs. 
Test to add: `FeedbackRequestTest.thumbsOnlyCarriesNoText()` if the first option is chosen.
Standard: MASVS-PRIVACY-1 (data minimisation), MASVS-PRIVACY-3 (transparency).
Variants: iOS/Web/Desktop feedback senders.
PR-RULES mapping: no rule covers this — propose: "User text leaves the device only on an explicit action that says so."

---

### AND-9 Hygiene: debug builds talk to the production API (`BASE_URL` identical in both build types; `ENV=dev` is a label), the `ngrok-skip-browser-warning` header is sent to production, `google-services.json` (Firebase API key, OAuth client ids, cert hashes) is committed and no App Check / Play Integrity is wired — Info (confidence: high)
Where: `build.gradle.kts:76-96`; `src/data/remote/interceptor/AuthInterceptor.kt:22-24`; `app/google-services.json` (structure only reviewed; values not printed); no `FirebaseAppCheck` usage in `src/` (grep).
Actor → boundary: T1 → B1. Abuse cases AC2, AC8.
What is wrong: Nothing exploitable in the APK itself: the Firebase web API key is public by design, the OAuth client ids are bound to the package + certificate hash, there is no `/dev/token` client code, `DemoAssistantRepository` and `debug_route` are behind `BuildConfig.DEBUG`, and `DemoFieldActivity` is debug-only (exported, harmless). The points to carry into the backend/Firebase findings: (1) without App Check, anyone with the API key can call Firebase Auth REST for project `yigly-checker` (mass sign-up, AC8) — `createUserWithEmailAndPassword` sends a verification e-mail but the backend login does not require `isEmailVerified` on the client side (server to confirm); (2) debug/`-dev` builds spend production LLM budget and show up in production analytics (filtered by `appVersion` suffix only).
How to fix: wire `firebase-appcheck-playintegrity` in `YiglyCheckerApplication.onCreate` once the backend verifies App Check tokens; point the debug `BASE_URL` at a staging backend when one exists (PR-RULES "Backend has no staging yet"); drop the ngrok header.
Standard: MASVS-RESILIENCE-1 (app attestation), MASVS-NETWORK-1.
Variants: iOS `GoogleService-Info.plist`, Web Firebase config (same public-key situation).
PR-RULES mapping: Auth row — "`/dev/*` routes must be unreachable in production" (client side: no issue).

---

## Answers to checklist items 1–11

1. **Accessibility service scope.** `accessibility_service_config.xml`: events `typeViewFocused|typeWindowStateChanged|typeWindowsChanged`, flags `flagReportViewIds|flagRetrieveInteractiveWindows`, `canRetrieveWindowContent="true"`, `packageNames=""` (all apps), `canRequestFilterKeyEvents` not set (good — no key logging), `isAccessibilityTool="false"`. At runtime `onServiceConnected` (`GrammarAccessibilityService.kt:199-207`) adds `TYPE_VIEW_TEXT_CHANGED`, which the XML does not declare. Text read: the focused editable node's `text` (`NodeTextHandler.extractActualText`, hint/placeholder filtered), on focus, on every text change, and on pill tap (`findFocus(FOCUS_INPUT)`). Password skipping: `source.isPassword` is checked in `handleViewFocused` (:231) and `handleTextChanged` (:250) but **not** in `NodeTextHandler.getText/replaceText`, and `inputType` variations (visible password, number password) are never checked — AND-3. Sending: only on pill tap by default; with the "Check while typing" setting (`checkWhileTyping`, default off) text is sent automatically 1.5 s after typing stops (`CheckSession.setText`), and in that mode neither the blocklist nor the own-package rule stops it — AND-3. Pill over banking/password managers: yes unless the user blocks the app (no default blocklist — AND-7); over the own login screen: hidden in release (`pkg != packageName`, :289) but the e-mail field is still read. FLAG_SECURE windows: no detection; accessibility can read them — AND-7.
2. **IME privacy.** No password check of any kind (`EditorInfo.inputType` is only used for `TYPE_TEXT_FLAG_MULTI_LINE`), no `IME_FLAG_NO_PERSONALIZED_LEARNING` handling, the ✨ panel reads the whole field with `getExtractedText` and sends it to `/v1/grammar/check-v2` when opened (user tap, but on any field); `LearnedWords`/`PersonalLexicon` persist typed words/syllables in plain `yigly_keyboard` SharedPreferences (backed up); `saveHistory` setting unused — AND-2/AND-4. Clipboard: the IME itself never touches the clipboard; only `TranslateTab.kt:134-135` writes the translation with `setPrimaryClip` on an explicit "Copy" tap (no `ClipDescription.EXTRA_IS_SENSITIVE`, acceptable). Key-press logging: `grep Log\.|Timber|println` in `src/keyboard/` finds only `KeyboardEngines.kt:57,73,90` (asset load errors, no text) — no issue.
3. **Exported components & intents.** `MainActivity` (exported, LAUNCHER; extras `destination` compared by equality to two constants, `debug_route` only when `BuildConfig.DEBUG` — `AppNavigation.kt:98` re-checks), `YiglyInputMethodService` (`BIND_INPUT_METHOD`), `GrammarAccessibilityService` (`BIND_ACCESSIBILITY_SERVICE`), debug `DemoFieldActivity` (exported, a plain EditText — fine). No deep links/app links, no `PendingIntent`, no receivers, no providers, no `WebView` (grep). `<queries>` for `MAIN/LAUNCHER` lets the app list launchable apps for the blocklist UI — proportionate. No issue found beyond the notes in AND-9.
4. **Token storage.** `TokenManager` uses `EncryptedSharedPreferences` (AES256-SIV keys / AES256-GCM values, `MasterKey` AES256_GCM in Keystore) — meets "Tokens in Keystore". `allowBackup="true"` with sample rule files: nothing excluded; tokens are ciphertext in the backup but the keyset cannot be restored (crash on restore), the Firebase Auth session store and the keyboard's learned text are plain and included — AND-4. Firebase Auth persistence is SDK-managed (plain SharedPreferences, not excluded).
5. **Network.** `BASE_URL` is the same Heroku `https://…/v1/` in debug and release (`build.gradle.kts:76-96`); `usesCleartextTraffic` not set (default false at targetSdk 36); no `network_security_config.xml` — no pinning (decision: acceptable for a Heroku-hosted API behind a rotating Heroku cert; document it; MASVS-NETWORK-2 is "may"); `HttpLoggingInterceptor` BODY in release in both clients — AND-1; timeouts 30 s (15 s for analytics); `TokenAuthenticator` race/rotation/clear-on-error — AND-5. The Firebase ID token is sent to our API only in `POST /v1/auth/login` (`AuthRepositoryImpl.kt:112-115`, `getIdToken(true)`); every other call uses our JWT via `AuthInterceptor` — no issue. `Analytics.kt` has its own client with no logging and no authenticator (good).
6. **Model output applied to other apps (B3).** Offsets: `ServerOffsets.toClient` rejects `s < 0 || e < s || e > nfc.length || substring != original` (:46); `ReviewIssue.locateIn` requires `s in 0..e && e <= text.length && regionMatches` or finds `original` within 40 chars, else drops the fix; `anchor` drops overlaps; grapheme clusters via `BreakIterator` so Tibetan combining marks/NFC splits and surrogate pairs are never split (a fix can only land where `original` literally matches). `applyAll` applies back-to-front. In-flight staleness: `runCheck` discards results when `text` changed (`CheckSession.kt:142`); IME `replaceWhole` compares the field to `expected`. Gaps: Undo/Redo and the `replaceText` focus fallback, and IME `replaceSelection` — AND-6 (Low). Undo: 5-s chip, 20-deep stack, cleared on typing/field change (except the equal-text edge).
7. **Logging of user text in release.** `NodeTextHandler.kt:24` logs the captured text with `Log.d` — stripped by `-assumenosideeffects` (R8, `isMinifyEnabled=true`); `Log.w` (`Analytics.kt:145,150`, `KeyboardEngines.kt:90`, `Extension.kt:177`) is **not** stripped but carries no text. The real leak is OkHttp's `Log.println` — AND-1. No Timber, no `printStackTrace`, no Crashlytics (only `firebase-analytics`, which gets no text: all `Analytics.track` props are counts/codes — verified in `CheckSession`, `AssistantController`, `FeedbackSession`, `YiglyInputMethodService`).
8. **WebView.** None (`grep -i webview|javascriptinterface` over `src/` is empty). No issue.
9. **Secrets in APK.** No `AIza`, `sk-`, admin keys, `X-Admin-Key` or `/dev/token` in Kotlin or resources (`grep` over `src/` and `res/`); only `google-services.json` (public Firebase config) and public URLs (`AppConstant.kt`). The dev `/dev/token` flow has no client code; `DemoAssistantRepository` is gated by `BuildConfig.DEBUG && useDemoBackend`. No issue (notes in AND-9).
10. **Billing / plan state.** No Play Billing or StoreKit code on Android ("See plans" opens `AppConstant.PricingUrl`). `PlanLimitedAssistantRepository` and `AssistantController.isPaid/extrasLocked` read `appPrefs.cachedQuota` (last server answer) and only *refuse* calls locally; nothing grants a feature client-side; `PREMIUM_REQUIRED`/`TEXT_TOO_LONG_FOR_PLAN` come from the server and are handled. A rooted user editing `app_prefs` can only make the client *send* a request the server will refuse. No issue.
11. **Overlay abuse.** Pill, undo chip, X-target and sheet are `TYPE_ACCESSIBILITY_OVERLAY` windows (`FloatingButtonManager.kt:138,228,350`, `BottomSheetManager.kt:57`); the pill is opaque to touch (`setOnTouchListener`), the X-target is `FLAG_NOT_TOUCHABLE` and MATCH_PARENT only while dragging, the sheet is MATCH_PARENT and consumes touches — none passes touches through, so they cannot be used for tapjacking, and they are only shown while an IME window is visible. The overlay can sit above another app's dialogs (including the permission dialog activity) while the keyboard is up, but it is never transparent-and-passing. Own sensitive screens (`LoginScreen`) set no `filterTouchesWhenObscured`; Android 12+ blocks pass-through touches from other apps' untrusted overlays, so Low/Info — add `Modifier.semantics`/`View.setFilterTouchesWhenObscured(true)` on the login and account screens for pre-12 devices if desired. `SYSTEM_ALERT_WINDOW` is declared in the manifest but the accessibility overlays do not need it — consider removing it to shrink the permission surface (Info).

## Rejected candidates

- **`ACTION_SET_TEXT` whole-field replacement with unbounded LLM output** — the server caps output tokens (backend reviewer); the client bounds nothing, but the result is the user's own field and the user tapped "Use". Not a finding.
- **`isEditableField` matching on `className.contains("EditText")`** — over-inclusive, not under-inclusive; password checks still apply. Not a finding.
- **`Exception("Backend login failed: $errorBody")`** (`AuthRepositoryImpl.kt:127`) — the error body is shown in the UI, not logged; it contains no secret. Rejected.
- **Firestore SDK in the app** — `FirebaseFirestore` is only used for `clearPersistence()/terminate()` on sign-out (`AuthRepositoryImpl.kt:91-92`); no reads/writes, rules deny clients per DATA-MODEL.md. Rejected (backend reviewer confirms rules).
- **FCM token** — `NotificationSettingsViewModel.kt:66` fetches the token; `LoginRequest.fcmToken` exists but is `null` on Android's login path (`AuthRepositoryImpl.kt:115`). Nothing sensitive. Rejected.
- **`TranslateTab` clipboard without `EXTRA_IS_SENSITIVE`** — explicit user "Copy" of a translation. Rejected.
- **`ndk.debugSymbolLevel = FULL` in release** — native symbols go to Play for crash symbolication, not into the APK. Rejected.
- **`-keepattributes SourceFile,LineNumberTable` with no `-renamesourcefileattribute`** — eases reverse engineering slightly; private repo, no secrets in the APK. Rejected (MASVS-RESILIENCE is out of scope for this pass).
- **Email enumeration / weak password policy on the login screen** — `EmailAuth.kt` maps Firebase codes to one `WRONG_CREDENTIALS` message (good) and enforces 8 chars; the rest is Firebase console config (out of scope per threat model §6).
- **Hilt `TokenManager` created three times** (`AppModule`, `RepositoryFactory`, `Analytics`, `KeyboardAssistant`) — each opens the same encrypted prefs; wasteful, not a security issue.
