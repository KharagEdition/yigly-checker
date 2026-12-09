# Verification of client findings (APP, MOB, MONEY-7) — 2026-11-27, main 3fce69ba

Method: each finding was re-read from the code, end to end, with the aim of disproving it. Nothing was
built, run or called. Line numbers below are my own, not the reviewers'.

One fact the reviewers had wrong, which changes reach for three findings: **the extension's
"Check while I type" is off by default** (`Extension/src/settings.ts:36`, `:82`), not on. Desktop is
off by default too (`Desktop/src-tauri/src/session.rs:212`), Android too
(`data/local/OverlayPreferences.kt:16,53`). Only the website defaults to on (`EditorApp.tsx:71`).

---

### APP-1 — Extension: accepting an instant fix drops the AI check — PARTLY
- True: `accept()` does not cancel or re-schedule and sets `status: "ready"` with `checkedText: null`
  (`Extension/src/core/session.ts:667-706`, `:319-321`). A waiting ticket then finds another text and
  sends nothing (`:480-486`); a running answer is thrown away (`:503`). `controller.accept` calls
  `syncText()` without arming (`controller.ts:650-662`, `:436-441`). No test covers it
  (`tests/unit/core/session.test.ts:773` only checks that the pill click still works).
- Overstated: the green tick is set only at the end of `run()` (`controller.ts:553-558`). In the
  **5 s wait** case `run()` never starts, so the pill is plain idle, not a tick: a missed check, not a
  false "all good". The tick and "No suggestions" appear only in the **running check** case, when the
  accepted fix was the last one shown.
- Reach: the wait case needs auto-check, which is opt-in. The running case also happens with
  auto-check off: a pill click with only instant underlines opens the card and starts the check
  (`controller.ts:591-609`); Accept is enabled meanwhile (`Cards.tsx:88`, only `busy` disables it).
- Severity: High for the running case (false tick, charged words); Medium for the wait case.

### APP-2 — Extension and Desktop: over the plan limit, part checked, all marked checked — CONFIRMED
- Extension: the answer for a window replaces every fix and sets `checkedText = req.text`, the whole
  text (`session.ts:533-543`); `check()` then refuses (`:469`), the pill click opens "No suggestions"
  (`controller.ts:608-613`, `:1014-1018`), `finishBasic` is refused (`:567`). `checkedWindow` is used
  only for feedback (`controller.ts:812`).
- Desktop: same (`session.rs:610`, `:716-721`, `:504`, `:467`; card text `CardWindow.tsx:191,256-261`).
- The only test (`session.rs:1945`) checks that the smaller window is sent, not what is shown after.
- Severity unchanged: High (extension), Medium (Desktop).

### APP-3 — Website: offline edits discarded on next load, no retry — CONFIRMED
- Failed save: `dirty = true`, state `local`, nothing else (`useDocuments.ts:174-177`). No `online`
  listener, no timer anywhere in `Web/landing/src` for documents (only analytics uses `pagehide`).
- First load: when the draft's id is in the list, the server copy is loaded and the draft is not
  compared (`:228-242`). The draft is used only when the list or the document fails to load.
- Existing tests (`useDocuments.test.ts:52,75`) cover a draft with no id and a failed list, not this.
- Not confirmed: the "close within 1.2 s" variant depends on the browser finishing a plain fetch.
- Severity unchanged: High.

### APP-4 — Website: leading whitespace shifts fixes — CONFIRMED
- The server answers in offsets of the sent text (`grammar.service.ts:94-124`, `grammar.schema.ts:11-18`,
  `utils/sent-text.ts`). The website still adds `lead` (`useReview.ts:575`, `:596-597`) and, on a
  mismatch, takes the first `indexOf` (`:601-606`). `blockText` keeps leading spaces (`:177-179`).
- Precision: a fix is misplaced only when its words also occur earlier in the paragraph; otherwise the
  rescue lands on the right place. Fixes in the last `lead` characters of a paragraph are dropped (`:598`).
- Severity unchanged: Medium.

### APP-5 — Website: Undo after Accept loses the suggestion — CONFIRMED
- Accepted issues are removed (`useReview.ts:749,773`); the undo transaction has no `OWN_EDIT` and only
  filters (`:389-393`). The old text is still in `checked`, and that test comes before the saved-result
  lookup and ignores `force` (`:447`), so neither a pause nor Check now restores or re-checks.
- 500 ms later the saved entry for the old text is rewritten with the (now empty) list (`:407-423`).
- No test mentions undo in `useReview.test.ts`.
- Severity unchanged: Medium.

### APP-6 — Desktop: trailing space or Enter during the wait cancels the auto-check — CONFIRMED, and the extension has it too
- Desktop: the `same_text` branch swaps the text and returns (`session.rs:418-428`); the sleeping job
  holds the old string and returns (`:601-603`); a running answer is dropped with no follow-up
  (`:672-677`, `:364`). `same_text` ignores trailing whitespace (`text_access/mod.rs:201-210`).
  The field is polled every 500 ms (`assistant.rs:27`), so it bites only when the space arrives in a
  later poll than the last letter.
- **Missed by the reviewer:** the extension has the same code (`Extension/src/core/session.ts:428-434`,
  `:486`, `:503`, `sameText` `:178-188`) and sees every key, so with auto-check on, "sentence." then
  space then a pause never starts a check, and a space typed while a check runs drops the answer.
- Severity: Medium (both; opt-in auto-check).

### APP-8 — Extension: auto-check starts on focus — CONFIRMED (narrower reach)
- `attach` arms the ticket from `setText`/`resume` with no typing (`controller.ts:274-277`);
  `onFocusIn` has no `isTrusted` test (`:309-315`), unlike `onInput` (`:391-395`). A field with no open
  fixes is not kept by `park` (`session.ts:593-608`), so coming back is new text.
- Limits: needs auto-check on (opt-in). A repeat of the same text within 10 minutes is answered from
  the worker's cache with no request while the worker is alive (`bg/worker.ts:87-89`, `bg/cache.ts:9`).
  10 requests a minute at most (`cache.ts:56`).
- Severity: Low (was Medium).

### APP-10 — Extension: AI down, pill click shows nothing — CONFIRMED
- Fallback answer sets `status: "idle"` (`session.ts:515-531`); `run()` opens the card only for plan
  or sign-in errors (`controller.ts:553-559`); the pill has no fallback state (`:957-965`). The
  "AI check unavailable" line shows only if the card was already open (`:1012-1013`), which is the
  case when instant underlines existed before the click (`:598-601`).
- A fallback answer is not cached (`worker.ts:97`), so each click is a new request.
- Severity unchanged: Medium.

### APP-11 — Website: more than three requests of text — CONFIRMED
- Loop stops at 3 (`useReview.ts:67`, `:494`); `checkedAt` is set (`:539`); the rest of the queue is
  dropped and only a new update, a paragraph change or Check now starts the next 3 (`:554-556`,
  `:647-652`, `:791-795`). Panel: "Checked just now" and "No suggestions" (`ReviewPanel.tsx:114-127`,
  `:178-186`).
- Small correction: Check now also sends the next three; the reviewer listed only typing and cursor moves.
- Severity unchanged: Medium (Free), Low (paid).

### APP-12 — Desktop and extension resend the whole field every pause — CONFIRMED (both)
- Desktop: `run_check` sends `check_window(text)`, which is the whole text when it fits
  (`session.rs:610`, `:1051-1055`). Extension: same (`session.ts:493-494`, `controller.ts:542`).
- Server charges all words of `text` (`word-quota.middleware.ts:79,93`, `:196-208`).
- Both are opt-in. The extension's cache helps only for an identical text.
- Severity unchanged: Medium (cost), for users who turn auto-check on.

### MOB-1 (client side) — answers thrown away, still charged — CONFIRMED
- Android cancels on every text change: `setText` → `cancelCheck()` → `job.cancel()`
  (`CheckSession.kt:144-152`, `:191-194`); the request runs in that coroutine
  (`AssistantRepositoryImpl.kt:38-41`), so the HTTP call is cancelled. Debounce 1.5 s (`:91`).
- Keyboard: `panelClosed()` → `session.reset()` (`KeyboardAssistant.kt:143-146`); a check starts on
  every panel open (`:123-133`).
- iOS: `select` → `cancel()` on the one shared `task` (`AssistantModel.swift:142-168`); `checkedText`
  is set only in `done`, which a cancelled task skips (`:247-251`, `:515-519`), so Review sends again.
- iOS Improve: its own `checkGrammar` (`:353-357`), not the finished check. It runs when the user taps
  Improve, not on opening Rewrite.
- Server keeps the charge on a closed connection (`word-quota.middleware.ts:250-255`).
- Severity: Medium (was High): Android auto-check is off unless the user or the account turns it on
  (`OverlayPreferences.kt:53`, `ProfileRepository.kt:91-93`; the account value is unset by default);
  the keyboard cases need a close or tab switch within the few seconds of a check.

### MOB-2 — Android and iOS never send `allowRulesFallback` — CONFIRMED
- Android body is `text` + `language` (`GrammarCheckRequest.kt:9-15`, sent at
  `AssistantRepositoryImpl.kt:40`). iOS the same (`APIClient.swift:84-86`). No other occurrence of the
  field in `Android/` or `iOS/`. The server falls back only with the flag (`grammar-v2.controller.ts:30`).
- The Android fallback branch (`CheckSession.kt:215-223`) is unreachable in production.
- Severity unchanged: Medium.

### MOB-3 — Translate swap changes the session's text, not the field — CONFIRMED
- `swapLanguages` calls `session.replaceWholeText(result)` with the default `write` that returns true
  (`AssistantController.kt:460-472`, `CheckSession.kt:459-468`). The unit test asserts exactly this
  (`AssistantControllerTest.kt:298-311`), so it is written-in behaviour, not an accident.
- Writers then compare with the real field and refuse (`GrammarAccessibilityService.kt:387-388`,
  `KeyboardAssistant.kt:179-185`); the in-app editor does not compare (`DocumentScreen.kt:262`).
- Not verified: whether the editor's own undo can bring the document back.
- Severity unchanged: Medium.

### MOB-4 — Android bubble sends text while signed out — CONFIRMED (lower impact)
- No sign-in condition in `refreshPill`, `handlePillClicked`, or the session
  (`GrammarAccessibilityService.kt:343-376`); no token → request without the header
  (`AuthInterceptor.kt:21-29`). The keyboard does check (`KeyboardAssistant.kt:112-117`).
- The open question is answered: the server does not keep the text of a refused request
  (`backend/src/middleware/safety.middleware.ts:112`, `keepText` needs status below 400).
- Auto sending needs "Check while typing" on; otherwise only a pill tap sends.
- Severity: Low (was Medium).

### MOB-6 — Android pill Undo/Redo write without checking the field — CONFIRMED (lower impact)
- `session.undo()?.let(::writeToField)`, no `expected`, result ignored
  (`GrammarAccessibilityService.kt:186-187`, `:378-380`; `NodeTextHandler.replaceText` checks only
  when `expected` is given). State changes before the write (`CheckSession.kt:474-483`).
- Guard that exists: once a text event arrives, `setText` clears the history and Undo does nothing
  (`CheckSession.kt:144-149`, `:475`). The loss needs a tap before that event, or an app that sends none.
- Severity: Low (was Medium).

### MONEY-7 — Clients send paid checks that are not needed — CONFIRMED
- 1: `CheckSession.kt:91`, `:144-152`, `:515-519`; account setting copied `ProfileRepository.kt:91-93`.
- 2: no stop after `WORD_LIMIT_REACHED` on Android (`CheckSession.kt:241-252`) or Desktop
  (`session.rs:1174-1182`); the extension and web do stop (`session.ts:550`, `useReview.ts:545-547`).
- 3: Desktop retry after 1.5 s on a network error, 502/503/504, an AI error or a fallback answer
  (`session.rs:27`, `:646-669`; `api.rs:120-126`; 60 s timeout `api.rs:224`).
- 4: iOS, see MOB-1. 5: see APP-12; Undo re-checks (`CheckSession.kt:480`, `controller.ts:699`).
- 6: Android confirmed (`replaceWholeText` → `maybeScheduleAutoCheck`, `CheckSession.kt:465`); web not re-traced.
- Severity unchanged: Medium.

---

| id | verdict | corrected severity |
|---|---|---|
| APP-1 | PARTLY (false tick only when a check is running; wait case is a missed check with a plain pill) | High (running), Medium (wait) |
| APP-2 | CONFIRMED | High (extension), Medium (Desktop) |
| APP-3 | CONFIRMED | High |
| APP-4 | CONFIRMED | Medium |
| APP-5 | CONFIRMED | Medium |
| APP-6 | CONFIRMED; same bug in the extension, not reported | Medium (both) |
| APP-8 | CONFIRMED (auto-check is opt-in, cache softens repeats) | Low |
| APP-10 | CONFIRMED | Medium |
| APP-11 | CONFIRMED | Medium (Free), Low (paid) |
| APP-12 | CONFIRMED for Desktop and extension | Medium |
| MOB-1 | CONFIRMED | Medium |
| MOB-2 | CONFIRMED | Medium |
| MOB-3 | CONFIRMED | Medium |
| MOB-4 | CONFIRMED (server keeps no text of the 401) | Low |
| MOB-6 | CONFIRMED (narrow window) | Low |
| MONEY-7 | CONFIRMED (item 6 web part not re-traced) | Medium |
