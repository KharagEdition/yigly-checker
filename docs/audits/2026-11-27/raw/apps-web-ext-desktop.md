# Apps audit: website editor, browser extension, Desktop — 2026-11-27, main 3fce69ba

Scope: `Web/landing`, `Extension/`, `Desktop/`, `shared/basic-check`, `shared/review-fixtures`.
Method: code reading only, entry point to effect. Nothing was built, run or called. "CONFIRMED" means
confirmed by reading the code path, not by running it. Web was read by the lead reviewer; Extension and
Desktop were read by two sub-reviewers, and the lead re-read the code behind APP-1, APP-2, APP-6, APP-7
and APP-9.

Useful context for severity:
- Plan limits per check (`backend/src/domain/plans.ts:40-42`): Free 500 characters, Starter 2,000, Premium 5,000.
- Desktop "check while typing" is off by default; on web and extension it is on by default.
- Since the API-1 fix the server answers in offsets of the text the client sent
  (`backend/src/modules/grammar/grammar.service.ts:88-124,164`, `backend/src/utils/sent-text.ts`).

---

### APP-1 — Extension: accepting an instant fix during the hand-over drops the AI check and shows the green tick
- Severity: High
- Status: CONFIRMED
- Where: `Extension/src/core/session.ts:667-706` (`accept` sets `status: "ready"`, `checkedText` null, makes no new ticket), `:319-321` (`checkedAfter`), `:423-424` (`setText` returns null when the text is the same), `:485-486` (`begin` returns null), `:502-503` (answer dropped); `Extension/src/content/controller.ts:626-662` (accept then `syncText()`, which arms nothing), `:553-558` (all-good), `:1008-1018` ("No suggestions")
- What happens: the pill shows the tick and the card says "No suggestions. Keep writing — Yigly checks as you go" for text the AI never read.
  1. Type "He go to school." with auto-check on. After 0.5 s the instant check underlines "go".
  2. Accept it during the 5 s wait, or while the AI check is running (Accept is enabled then).
  3. The text changed, so the running answer is thrown away (`finishCheck`), or the waiting ticket finds a different text and sends nothing (`begin`).
  4. Status is `ready` with 0 fixes: tick. No new check is scheduled until the user types again or clicks the pill.
- Impact: every extension user with auto-check on. The instant underline appears exactly in this window and invites the click. AI mistakes are missed and reported as "all good"; the words of the dropped check are spent. Desktop handles the same case (`follow_up`), web re-schedules on the editor's update event.
- Fix: in `session.ts`, `accept` and `acceptAll` return `scheduleAuto(newText)` when `checkedText` ends up null (as `undo()` already does); `controller.ts` arms that ticket. In `controller.ts:554` and `:1014` show the tick and "No suggestions" only when `s.checkedText === s.text`.
- Test that would catch it: session test: basic fix shown, `check()` started, `accept(basicId)`, `finishCheck(req, ok)` → expect a ticket for the new text and `checkedText === null`. Controller test: the pill is never `all_good` in that flow. Add the case to `shared/review-fixtures` so Desktop keeps passing it.

### APP-2 — Extension and Desktop: text longer than the plan limit — only the part around the cursor is checked, the whole field is marked checked
- Severity: High (extension), Medium (Desktop, same bug)
- Status: CONFIRMED
- Where: Extension `Extension/src/core/session.ts:533-543` (`s.issues = …` replaces every fix; `s.checkedText = req.text` is the whole text), `:464-472` (`check()` does nothing when `checkedText === text`), `:564-567` (`finishBasic` refused afterwards); `Extension/src/content/controller.ts:608-613`. Desktop `Desktop/src-tauri/src/session.rs:610`, `:1051-1128` (`check_window`), `:716-721`, `:498-506`; `Desktop/src/windows/CardWindow.tsx:192,256-262`
- What happens: a Free user writes a 1,500-character email. The pill shows the tick, although only 500 characters around the cursor were read.
  1. The first check is refused (413); the retry sends the 500 characters around the cursor.
  2. On the answer, instant-check underlines outside that window disappear (the list is replaced) and the whole text counts as checked.
  3. Moving the cursor to another paragraph and clicking the pill opens "No suggestions"; no request is sent. The instant check will not run again either.
  4. On Desktop, when the user edits another part, the next answer replaces the list, so unaccepted fixes from the first part vanish.
- Impact: Free and Starter users get about a third of a normal email checked and are told it is fine. Same for any plan above 5,000 characters. This is "unchecked text shown as all correct".
- Fix: in both sessions treat the text as checked only inside `checkedWindow` / the checked range: `check()` runs when the cursor's window is not inside it; on an answer keep fixes that lie outside the new window; `finishBasic` / `rules_result` keep results outside it. Card text when the window is smaller than the text: "Checked the part around your cursor ({n} of {m} characters) — See plans".
- Test that would catch it: one new case in `shared/review-fixtures` (maxChars 500, 1,500 characters, mistakes in both halves): check at cursor 100, move to 1,400, `check()` must return a request; the first window's fixes survive the second answer. Run it in the extension and Desktop.

### APP-3 — Website: edits "saved on this device" are thrown away on the next page load
- Severity: High
- Status: CONFIRMED
- Where: `Web/landing/src/components/editor/useDocuments.ts:174-177` (failed save: `dirty = true`, state `local`, no retry), `:219-250` (first load: a local draft is used only when it has no id or its id is not in the list; otherwise the server copy is loaded), `:269-276` (save on tab hide is a plain fetch); message `Web/landing/src/lib/i18n/messages/editor.ts:32` ("Saved on this device — will sync when online")
- What happens: the user loses what they wrote while a save was failing.
  1. A saved document is open. The save fails (offline, server error, session problem). The header says "Saved on this device — will sync when online".
  2. Nothing retries: there is no timer and no `online` listener. A new save happens only if the user types again or hides the tab.
  3. The user reloads or comes back later, online. The list loads, the draft's id is in it, so the code takes the `else` branch and loads the server copy. The local draft is never compared or shown.
  4. The first later save or document switch overwrites `yigly.draft`. The offline edits are gone.
  A smaller version of the same loss: type and close the tab within 1.2 s. The local copy is written, the request is cut off, and the next visit shows the older server copy.
- Impact: lost user text, after the page said it was safe. The file's own header promises "nothing is lost when offline".
- Fix: in `useDocuments.ts`: (a) store `dirty: true` and a timestamp in the local draft when a save has not succeeded, and clear it on success; (b) on first load, when the local draft is dirty and its id is in the list, open the local draft and save it (or ask which copy to keep when the server's `lastEdited` is newer); (c) retry on the `online` event and with a back-off timer while `saveState === "local"`; (d) send the tab-hide save with `keepalive: true` when the body is small enough.
- Test that would catch it: `useDocuments` test: `updateDocument` rejects, unmount, mount again with a working API → the editor shows the local text and `updateDocument` is called with it.

### APP-4 — Website: a paragraph that starts with spaces puts every fix of that request on the first matching word
- Severity: Medium
- Status: CONFIRMED (server change and client code both read; not run)
- Where: `Web/landing/src/components/editor/useReview.ts:574-575` ("The API trims the text; its offsets are relative to the trimmed text" — no longer true), `:596-606` (the shift, then the `indexOf` rescue); server `backend/src/modules/grammar/grammar.service.ts:94-124,164`, `backend/src/modules/grammar/grammar.schema.ts:11-18` (text is not trimmed on arrival)
- What happens: a fix lands on the wrong word. Example: the first paragraph of a request is `"  He has a apple"` (pasted, indented). The server returns "a" at 9–10 in the sent text. The website adds `lead = 2`, looks at 11–12, finds a different letter, and falls back to `paraText.indexOf("a")`, which is the "a" inside "has". Accept turns "has" into "hans". Because `lead` is added to every correction of the request, all paragraphs batched with that one lose their exact positions and rely on "first occurrence"; any fix whose words appear earlier in its paragraph is drawn and applied in the wrong place.
- Impact: wrong text written into the user's document. It needs leading whitespace on the first paragraph of a batch (pasted or indented text), so it is not every check.
- Fix: in `useReview.ts` remove `lead` (use the offsets as sent). Keep the `slice === original` check but drop the `indexOf` rescue, or keep it only when the original occurs exactly once in the paragraph. This is the same rule the extension uses (`Extension/src/core/offsets.ts:101-109`).
- Test that would catch it: run `shared/review-fixtures/offsets.json` in the web tests through `applyResult` (old findings WEB-6 / DSK-A-4: web still runs none of the shared fixtures; see APP-21). A direct test: batch `["  He has a apple"]`, server answer "a" at 9–10 → the issue covers offset 9–10.

### APP-5 — Website: Undo after Accept (or editing a marked word and undoing) loses the suggestion for good
- Severity: Medium
- Status: CONFIRMED
- Where: `Web/landing/src/components/editor/useReview.ts:389-393` (an issue whose words changed is removed), `:749,773` (accepted issues removed), `:447` (a text in `checked` is never looked at again), `:406-425` (500 ms later the kept results for that paragraph are rewritten from what is on screen)
- What happens: the mistake is back in the text with no underline, the panel says "No suggestions", and Check now does nothing.
  1. The AI finds 5 fixes. The user clicks Accept all, sees a bad result, presses Ctrl+Z.
  2. The text is the old text again. It is still in `checked`, so no check runs. The 5 issues were removed from state and are not restored.
  3. 500 ms later the saved entry for that paragraph is overwritten with "no suggestions", so a reload does not bring them back either (for 3 days).
  The same happens when the user types one letter inside an underlined word and deletes it again.
- Impact: real mistakes hidden and the text shown as clean. The only way back is to change the paragraph, which costs a new check.
- Fix: in the transaction listener (`useReview.ts:373`), for an edit that is not Yigly's own, remove from `checked` the new text of every paragraph that changed, then call the restore part of `run()` at once. The saved entry of the old text still holds all suggestions (it is only rewritten for texts in `checked`), so they come back with no request. For dismissals keep the current behaviour.
- Test that would catch it: `useReview` test: check a paragraph with two fixes, `acceptAll`, `editor.commands.undo()` → both issues are shown again and no request was sent.

### APP-6 — Desktop: a trailing space or Enter typed during the 5 s wait cancels the auto-check silently
- Severity: Medium
- Status: CONFIRMED
- Where: `Desktop/src-tauri/src/session.rs:416-428` (the `same_text` branch swaps the text and returns; it neither cancels nor re-schedules), `:597-603` (`run_check` returns when the text differs), `:670-678` and `:360-368` (answer dropped); `Desktop/src-tauri/src/text_access/mod.rs:201-210` (`same_text` ignores trailing whitespace)
- What happens: the user finishes a sentence, pauses, presses space or Enter and waits. No check comes; the pill stays idle until another visible character is typed. The waiting job holds the exact old string; the new string differs only by trailing whitespace, so it is "the same text" for scheduling but "a different text" for the job. If the check was already running, its answer is thrown away after the server charged the words.
- Impact: auto-check users miss checks at the most common pause point, and paid answers are discarded.
- Fix: in the `same_text` branch, when the text is not fully checked: if a check is running set `follow_up = true`; otherwise cancel and `schedule_auto(text)`.
- Test that would catch it: paused-time test: `set_text("I has a apple")`, advance 1 s, `set_text("I has a apple\n")`, advance 6 s → the API was called once and status is Ready.

### APP-7 — The plan's character limit, once learned, is kept after an upgrade or a new sign-in
- Severity: Medium (Desktop: until the app restarts), Low (extension and web: until the page reloads)
- Status: CONFIRMED for Desktop and extension; web by reading `serverMax`
- Where: `Desktop/src-tauri/src/session.rs:630` (`inner.max_chars = max`), `:518-519`, `:546-547`, `:592-595` (`reset`, `park`, `forget_all` keep it); `Extension/src/core/session.ts:509` (set) and `:409-417` (`resetInner` keeps it); `Web/landing/src/components/editor/useReview.ts:356,438,508`
- What happens: a Free user's long text is refused once, so the client remembers 500 characters. The user upgrades, or signs out and a Premium user signs in on the same PC. Every later check still sends only 500 characters around the cursor (with APP-2's effects). Nothing ever raises the number again.
- Impact: paying users silently get the free plan's coverage: "Premium misses mistakes".
- Fix: reset the learned limit on sign-in, sign-out and whenever the plan is refreshed (`finish_login`, `refresh_premium`, `forget_all` on Desktop; `forgetAll` and `authChanged` in the extension; when `opts.maxChars` changes on web). The server refuses again at no charge if the limit still applies.
- Test that would catch it: extend Desktop's `a_plans_smaller_limit_is_learned_and_the_window_shrinks`: after `forget_all()` a 600-character text is sent whole. Same test in the extension session.

### APP-8 — Extension: auto-check starts when a field gets focus, with no typing
- Severity: Medium
- Status: CONFIRMED for the request; PLAUSIBLE for the word charge (whether the server charges an identical repeat was not traced)
- Where: `Extension/src/content/controller.ts:309-315` (`onFocusIn`), `:276-277` (`attach` arms `setText`'s ticket); `Extension/src/core/session.ts:593-608` (`park` keeps nothing for a field with no open fixes); `Extension/src/bg/cache.ts` (memory only)
- What happens: clicking into any field that already holds text sends it for an AI check 5 s later, without a key press. Going subject → body → subject re-checks a clean, already-checked field each time once the worker's memory cache is gone. The rule "only the user's own typing may start an auto-check" (in `onInput`) does not cover this path, and a page can move focus itself, so a page can make the extension send text the page chose, limited only by the worker's 10 per minute limiter.
- Impact: words used with no typing (Free: 5,000 a day); text the user did not write is sent.
- Fix: `attach` calls `setText` but does not arm the ticket; arm only from `onInput` when the input is the user's. `park` also keeps a field whose `checkedText` is set, so coming back is not "new text".
- Test that would catch it: controller test: focus a textarea with text, advance 6 s → no `check` message; then a trusted key and input → one.

### APP-9 — Extension: after a browser restart, a slow or unreachable server makes it say "Sign in"
- Severity: Medium
- Status: CONFIRMED
- Where: `Extension/src/bg/api.ts:124-125` (a failed refresh for any reason → `signed_out`; compare `:130-131`, which separates network from refusal), `:98-111` (`doRefresh` returns false on network error, 5xx, timeout); `Extension/src/bg/worker.ts:161-167`; `Extension/src/content/controller.ts:505-506,559`
- What happens: the card says "Sign in to check" and the popup shows the signed-out view, although the refresh token is still stored. The access token is session-only, so the first call after every restart must refresh; if that fails (offline, 5xx, the Eco dyno waking slowly) the result is reported as signed out.
- Impact: every signed-in user after a restart while the API is slow. They sign in again for nothing, and the real cause (server down) is hidden — the same kind of blind spot as the OpenRouter outage.
- Fix: `api.ts:125`: `return { ok: false, error: { kind: (await this.store.refresh()) ? "network" : "signed_out" } }`.
- Test that would catch it: `api.test.ts`: no access token, the refresh fetch rejects → `kind: "network"` and the tokens are kept.

### APP-10 — Extension: when the AI is down, a pill click shows nothing
- Severity: Medium
- Status: CONFIRMED
- Where: `Extension/src/core/session.ts:515-531` (fallback sets status `idle`); `Extension/src/content/controller.ts:608-613` (the card opens only on `ready`), `:1012-1013` ("AI check unavailable" only if the card is already open)
- What happens: the user clicks the pill, sees the spinner, then the plain pill again: no card, no message. This is the case when the server answers `fallback: "rules"` and the rules find nothing new. Every further click sends another request. With auto-check nothing ever says the AI was unavailable.
- Impact: during an AI outage users cannot tell "checked and fine" from "not checked".
- Fix: in `controller.ts` `run()`, after a button check that ends with `s.fallback`, set `cardOpen = true`; give the pill a distinct badge while `s.fallback` is true.
- Test that would catch it: controller test: pill click, worker answers `{fallback: "rules", corrections: []}` → the card is open with `card.aiUnavailable`.

### APP-11 — Website: with more text than three requests hold, the rest is not checked but the panel says "Checked just now / No suggestions"
- Severity: Medium (Free), Low (paid)
- Status: CONFIRMED
- Where: `Web/landing/src/components/editor/useReview.ts:67` (`MAX_REQUESTS_PER_RUN = 3`), `:494` (loop stops), `:539,548-557` (`checkedAt` set, nothing re-schedules the rest); `Web/landing/src/components/editor/ReviewPanel.tsx:114-127,178-186`
- What happens: a Free user opens a one-page document (about 3,000 characters in short paragraphs). One run sends 3 requests of at most 500 characters; the remaining paragraphs stay unchecked. The panel shows "Checked just now" and, if the first part is clean, "No suggestions". The rest is checked three requests at a time only when the user types or moves the cursor to another paragraph.
- Impact: unchecked paragraphs shown as checked. Also the opposite cost: each cursor move to another paragraph starts the next 3 requests without any typing.
- Fix: after a run that left paragraphs in the queue, show "Checked {n} of {m} paragraphs" with a "Check the rest" button (which calls `run(true)`), and do not show "No suggestions" while any non-empty paragraph is neither checked nor too long.
- Test that would catch it: `useReview` test with 10 paragraphs and `maxChars` 500: after the run, the returned state says 7 paragraphs are unchecked and the panel does not render `editor.noSuggestions`.

### APP-12 — Auto-check sends the whole field again after every pause and the server charges all its words each time (Desktop and extension)
- Severity: Medium (cost and quota; partly by design)
- Status: CONFIRMED for Desktop and for the server's charging; the extension has the same shape (`Extension/src/core/session.ts:493`), not traced further
- Where: `Desktop/src-tauri/src/session.rs:370-380`, `:1051-1055`, `:349-356`; charging `backend/src/middleware/word-quota.middleware.ts:62-95,196-208`
- What happens: a user with auto-check on writes a 450-character note (about 80 words). Every 5 s pause after any edit resends all of it and is charged about 80 words; 60 pauses use the Free day's 5,000 words. A Starter user editing a 2,000-character text pays about 350 words per pause. The website does not have this problem (it sends only new or changed paragraphs).
- Impact: users reach "out of words" far sooner than the words they wrote; the owner pays the AI for the same sentences many times. Premium says "Unlimited words" but has a 100,000 words/day fair-use stop (APP-20), which this pattern can reach.
- Fix: send only the paragraphs changed since the last checked text (the sessions already keep untouched fixes via `anchor`), in `run_check` / `check_window` and the extension's `begin`. Alternative: the server charges only words not in its last answer for that user.
- Test that would catch it: session test: check a 3-paragraph text, edit one paragraph → the second request holds only that paragraph. Alert: words charged per user per hour against distinct words.

### APP-13 — Website: during an AI outage or while offline, every pause and every move to another paragraph resends the unchecked text
- Severity: Low
- Status: CONFIRMED
- Where: `Web/landing/src/components/editor/useReview.ts:527-530` (fallback: paragraphs stay unchecked), `:541-547` (only quota errors set `stopped`), `:647-652` (a paragraph change schedules a run after 300 ms)
- What happens: while the server answers with its rules (AI down), each run sends up to 3 requests and marks nothing checked, so the next cursor move to another paragraph or the next pause sends the same paragraphs again. Offline, each move shows the error again. There is no back-off.
- Impact: up to 3 requests per cursor move per open editor during an outage; rate-limit errors for the user. Words are refunded by the server for fallback answers (as the code comment says; the refund itself was not traced).
- Fix: after a run with `fallbacks > 0` or a network error, do not auto-run for 60 s (keep Check now working).
- Test that would catch it: `useReview` test: the API answers `fallback: "rules"`; fire three `selectionUpdate` events on different paragraphs → one request batch, not three.

### APP-14 — Website: "Check while I type" off is ignored when the profile is slow or fails to load
- Severity: Low
- Status: CONFIRMED for a failed profile load; PLAUSIBLE for the slow-load race
- Where: `Web/landing/src/components/editor/EditorApp.tsx:71` (`prefs.autoCheck ?? true`); `Web/landing/src/lib/profile-store.ts:43-47` (a failed load gives `{}`); `Web/landing/src/components/editor/useReview.ts:641-645,656` (the timer is armed while `auto` is still the default; the timer's `run(false)` does not look at `auto` again)
- What happens: a user who turned auto-check off opens the editor. If `/v1/user/profile` fails, auto-check is on for the whole visit: the document is sent and charged without a click. If the profile only arrives after the document, the first run 1 s or 5 s after open may still go out.
- Impact: words used against the user's own setting.
- Fix: pass `auto: profileLoaded && autoCheck` to `useReview` until the profile has loaded; on a failed load use the last value kept in `localStorage`. In `run(false)` return when `!opts.current.auto`.
- Test that would catch it: `EditorApp` test: `getProfile` rejects → no `checkGrammar` call after 6 s.

### APP-15 — Website: out of words — the status line stays on "Checks when you finish a sentence" and Check now does nothing
- Severity: Low
- Status: CONFIRMED
- Where: `Web/landing/src/components/editor/useReview.ts:430` and `:437` (return without `setStatus("idle")`), `:644` (status set to `waiting` before the timer)
- What happens: after the word limit (or a plan-limit error) typing sets the status to "waiting"; the run returns early and never sets it back. With the limit reached, the Check now button is enabled but silently returns.
- Impact: misleading status; small.
- Fix: in `schedule` do not set `waiting` when `!enabled` or `stopped`; in `run` set `idle` on the early returns; disable Check now when `!enabled`.
- Test that would catch it: `useReview` test with `enabled: false`: after an update and 6 s the status is `idle`.

### APP-16 — Desktop: out of words — auto-check keeps calling the server after every pause
- Severity: Low
- Status: CONFIRMED
- Where: `Desktop/src-tauri/src/session.rs:370-380` (no plan-limit guard), `:435-452` (typing rebuilds the state, `plan_limit` is lost), `:1174-1182`
- What happens: after `WORD_LIMIT_REACHED` the pill shows the error; the next key clears it and 5 s later another check is sent and refused. The pill flips Checking → Error on every pause for the rest of the day. The extension fixed this (old EXT-10, `autoStopped`); Desktop did not.
- Impact: useless requests, a flickering error, noise in the 429 logs.
- Fix: keep `plan_limit_until` in `Inner` (not in the per-text state); `schedule_auto` skips while it is set; a pill click still tries.
- Test that would catch it: fake API returns `WORD_LIMIT_REACHED`; type again, advance 6 s → call count stays 1.

### APP-17 — Desktop: AI down — a usable rules answer is thrown away when the retry fails, and every fallback check costs two requests
- Severity: Low
- Status: CONFIRMED
- Where: `Desktop/src-tauri/src/session.rs:646-669,726`; server `backend/src/modules/grammar/grammar-v2.controller.ts:26-31`
- What happens: in an outage the first call returns rules fixes; Desktop waits 1.5 s and asks again. If the second call fails, the user sees an error instead of the fixes already received. In a long outage every Desktop check is doubled.
- Impact: worse behaviour exactly when the AI is down; double load.
- Fix: keep the first fallback answer and use it when the retry is an error.
- Test that would catch it: fake API answers fallback, then 503 → the state shows the rules fixes with `fallback = true` and no error.

### APP-18 — Desktop: Undo wipes every other open fix
- Severity: Low
- Status: CONFIRMED
- Where: `Desktop/src-tauri/src/session.rs:933-948` (`undo`), `:951-966` (`redo`): the new state is `..Default::default()`
- What happens: click the pill, get 5 fixes, accept one, click Undo. The text goes back, the other 4 fixes disappear and the card says "Type a little more, then click the pill to check." Checking again sends and charges the same text. (Web has the related APP-5.)
- Impact: confusing; an extra charged check after every Undo.
- Fix: push `(text, issues, checked_text)` on the undo and redo stacks and restore them.
- Test that would catch it: check a text with two fixes, accept one, undo → both fixes are back with no new API call.

### APP-19 — Smaller items (all Low)
- **Desktop card text with instant fixes** — CONFIRMED. `Desktop/src/windows/CardWindow.tsx:192,255,281-287`: with auto-check on, instant fixes are listed under "Type a little more, then click the pill to check.", with no count and no Accept all. Fix: show the idle line only when there are no cards; show the count for any status. Test: `CardWindow.test.tsx` with status idle, `autoCheck` true, one basic card.
- **Desktop: Harper's memory is never freed** — CONFIRMED by code, figure not measured. `Desktop/src-tauri/src/lib.rs:524-551`, `Desktop/src/windows/Rules.tsx:15-22`: the hidden rules window stays after auto-check is turned off, Yigly is paused or the user signs out, and its script keeps the last field's text. Fix: destroy the `rules` window in `settings_changed` and `signed_out`; `ensure_rules_window` recreates it. Test: unit test of a "want rules window" function plus a manual memory check.
- **Desktop: a token refresh that ends just after Sign out signs the old account back in** — PLAUSIBLE (timing not reproduced). `Desktop/src-tauri/src/api.rs:276-300` writes the new access token after the await without checking the session is still there. Fix: store it only if `tokens.refresh` is still the token the refresh was sent with. Test: mock server delays the refresh; clear tokens meanwhile; `access` stays `None`.
- **Extension: no instant check above 5,000 characters** — CONFIRMED. `Extension/src/content/controller.ts:496-497`, `Extension/src/bg/wire.ts:252-256`: the whole text is sent to the worker, which refuses it silently. Fix: send `checkWindow(text, caret, MAX_BASIC_CHARS)` and shift the results. Test: 6,000-character field → a `basic` message of at most 5,000 characters, marks at the right offsets.
- **Extension: the card's Undo does not check the field still holds the session's text** — PLAUSIBLE (needs an editor that changes the field without an input event). `Extension/src/content/controller.ts:687-701`, unlike `acceptOne` at `:631`. Fix: `syncText()` first and refuse when the texts differ. Test: accept, set `el.value` directly, click Undo → field unchanged.
- **Extension: accepting from the card marks an open selection popup stale** — CONFIRMED by code. `Extension/src/content/controller.ts:619-625` never sets `yiglyWriting`. Fix: set it around `applyEdits`.
- **Extension: 26 strings missing in Tibetan** — CONFIRMED. `Extension/src/i18n/bo.ts` lacks all 20 `fb.*` keys and 6 `issue.*` keys of `en.ts`; server error messages are shown in English as sent (`controller.ts:507-508`). Desktop is still English only (old DES-1). Fix: add the keys; map error codes to local strings. Test: `Object.keys(bo)` equals `Object.keys(en)`.

### APP-20 — Website says Premium has "Unlimited words"; the server stops at 100,000 words a day
- Severity: Low
- Status: CONFIRMED
- Where: `Web/landing/src/lib/i18n/messages/site.ts:152,226` ("Unlimited words"); `backend/src/domain/plans.ts:42` (`fairUseWordsPerDay: 100_000`); `backend/src/middleware/word-quota.middleware.ts:122-131`. No "fair use" wording exists anywhere in `Web/landing/src`.
- What happens: a Premium user who reaches 100,000 words in a day gets `WORD_LIMIT_REACHED` ("fair-use limit"), which the pricing page never mentions. With APP-12 an auto-check user can reach it by editing, not by writing.
- Impact: a claim on a pricing page that is not true as written.
- Fix: add "fair use: 100,000 words a day" under the Premium card and in the FAQ (both languages), or change the label.
- Test that would catch it: a site test that the Premium card text mentions the fair-use number taken from one shared constant.

### APP-21 — The shared contract is run by the extension only (old WEB-6 and DSK-A-4, still open)
- Severity: Medium (it is why APP-2 and APP-4 exist and were not caught)
- Status: CONFIRMED
- Where: Extension runs all four files (`Extension/tests/unit/core/review-fixtures.test.ts`). Desktop runs only `windows.json` (`Desktop/src-tauri/src/session.rs:1559`). `Web/landing/src` has no reference to `shared/review-fixtures` at all.
- What happens: each client still converts server positions its own way. Web still assumes trimmed offsets (APP-4). Desktop does not run `offsets.json`, `follow-edits.json` or `safety-filters.json`.
- Impact: position bugs come back client by client.
- Fix: add a fixture runner to `Web/landing` (through `applyResult`) and to Desktop's `cargo test` for the three missing files; the gate fails when a client skips a file.
- Test that would catch it: the runners themselves, plus a gate check that every client's test list names all fixture files.

---

## All findings by severity

| ID | Severity | Status | Client | Title |
|---|---|---|---|---|
| APP-1 | High | CONFIRMED | Extension | Accepting an instant fix during the hand-over drops the AI check; tick shown |
| APP-2 | High / Medium | CONFIRMED | Extension / Desktop | Over the plan limit only the cursor's part is checked; whole field marked checked |
| APP-3 | High | CONFIRMED | Web | Edits "saved on this device" are discarded on the next load |
| APP-4 | Medium | CONFIRMED | Web | Leading spaces shift every fix of the request to the first matching word |
| APP-5 | Medium | CONFIRMED | Web | Undo after Accept loses the suggestions for good |
| APP-6 | Medium | CONFIRMED | Desktop | Trailing space or Enter cancels the auto-check |
| APP-7 | Medium / Low | CONFIRMED | Desktop / Extension, Web | Learned plan limit survives upgrade and sign-out |
| APP-8 | Medium | CONFIRMED (charge PLAUSIBLE) | Extension | Auto-check starts on focus without typing |
| APP-9 | Medium | CONFIRMED | Extension | Failed refresh after restart shown as "Sign in" |
| APP-10 | Medium | CONFIRMED | Extension | AI-down fallback is silent on a pill click |
| APP-11 | Medium / Low | CONFIRMED | Web | Text beyond three requests unchecked but shown as checked |
| APP-12 | Medium | CONFIRMED (extension not traced) | Desktop, Extension | Whole field resent and charged on every pause |
| APP-21 | Medium | CONFIRMED | Web, Desktop | Shared review fixtures not run |
| APP-13 | Low | CONFIRMED | Web | No back-off during an AI outage or offline |
| APP-14 | Low | CONFIRMED / PLAUSIBLE | Web | Auto-check off ignored when the profile fails or is slow |
| APP-15 | Low | CONFIRMED | Web | Status stuck on "waiting" when out of words |
| APP-16 | Low | CONFIRMED | Desktop | Auto-check keeps calling after the word limit |
| APP-17 | Low | CONFIRMED | Desktop | Rules answer discarded when the retry fails; doubled requests |
| APP-18 | Low | CONFIRMED | Desktop | Undo wipes the other fixes |
| APP-19 | Low | mixed | Desktop, Extension | Seven smaller items |
| APP-20 | Low | CONFIRMED | Web | "Unlimited words" against a 100,000 a day stop |

## 17 Nov findings: state now

- Fixed in code (read, not run): EXT-1, EXT-2, EXT-3, EXT-4, EXT-5, EXT-10, EXT-14; DSK-A-1, -2, -3, -5, -6, -10, -13, -16, -17; WEB-1 (drafts carry the owner's uid, `useDocuments.ts:38-49`), WEB-4 (possible issues keep `alt`), WEB-5 (per-paragraph checked rule), WEB-8 (sign-out only on 401/403, `api-client.ts:23-96`), WEB-9 / WEB-10 (review cache per user, 3 days, cleared on sign-out).
- Still open: WEB-6 and DSK-A-4 in part (APP-21), DSK-A-7 (no updater entry in `tauri.conf.json`), DES-1 (Desktop English only; extension gaps in APP-19).

## Checked and found fine

- **Web review**: results are matched to paragraphs by exact text, so an answer for a paragraph edited meanwhile is not applied; a second run is queued while one is in flight; instant results are dropped when a newer pause supersedes them or the AI has read the paragraph; instant fixes are never saved as AI results; fallback answers are not saved and leave paragraphs unchecked; Accept all skips possible issues and overlapping fixes; the review cache is read only for the same uid and the editor is mounted only with a signed-in user.
- **Web sign-in and sign-out**: sign-out, sign-out in another tab and a different account all clear tokens, drafts, review cache and kept AI results; a 5xx or lost connection does not sign the user out; one refresh in flight, one retry, no loop.
- **Web selection assist**: nothing is sent before the button is clicked; stale answers are dropped by generation; Fix answers are verified against the sent text and the document as it is now; Undo only over exactly what the popup wrote.
- **Web instant check**: Harper is loaded on first use from the site's own origin, with a 60 s back-off after a failed load; text over 5,000 characters is skipped.
- **Extension**: stale answers and stale instant results are dropped by job and text; one check in flight; Accept verifies the field text before writing and rolls back; Accept all is one Undo step; offsets are UTF-16 with surrogate-safe diff and window; `allowRulesFallback` only for whole-text checks, part of the cache key, fallback not cached; Harper is loaded lazily in the worker only for English runs and freed when the worker stops; refresh token in extension-origin storage, access token session-only; `getAccount` and `signOut` refused from content scripts; timers and listeners cleared on teardown; all four `shared/review-fixtures` files and the selection fixtures are run.
- **Desktop**: `rules_result` is accepted only from the `rules` window, only for the field's current text, never over an AI answer, and goes through the same filters; every await in `run_check` re-compares the text; before any write the field is re-read, the target window and element are verified, the range is found by occurrence and verified by its text; partial failures keep Undo; UTF-16 offsets with surrogate protection, CR/CRLF handled; CSP has no remote hosts in `connect-src` and the rules window can only listen; sign-in loopback checks origin and state; sign-out clears tokens, field texts, popup, marks and the keychain entry; a fallback never produces "all good".

## Not checked

- Nothing was run: no tests, builds, browser or device. Timing races (APP-14 slow load, the Desktop refresh race) were not reproduced.
- Real behaviour in other apps: UI Automation in Word, Chrome, Slack, Notepad; IME composition; rich editors (Gmail, Docs, Lexical, Slate) for the extension; Firefox.
- Actual Harper memory use and load time in any client.
- Server side of the cost findings: whether an identical repeated text is charged again, and the fallback refund.
- Web: `RewritePanel`, `HumanizePanel`, `TranslatePanel`, `WritePanel` (friendly tone and language picker UI), `SelectionAssist.tsx` rendering, the profile page, account deletion, the extension and desktop sign-in hand-off pages, the marketing pages beyond the pricing and privacy claims, and accessibility (focus order, contrast, screen-reader text for underlines) on all three clients.
- Web multi-tab account switch without a sign-out (tab A keeps user A's tokens in `sessionStorage` while `localStorage` names user B, `AuthContext.tsx:251-265`): looks risky, not traced to a reachable UI path.
- Extension: `core/selection*.ts`, `core/feedback.ts`, `core/placement.ts`, `policy/*`, `overlay/SelectionPopup.tsx`, `LanguagePicker.tsx`, `Tools.tsx`, `ui/Options.tsx`.
- Desktop: `placement.rs`, `privacy.rs`, `selection.rs` internals, `Marks.tsx`, `Pill.tsx`, `SettingsWindow.tsx`, `useFitWindow.ts`, the macOS and Linux stubs.
- `shared/basic-check/tibetan.ts` rule correctness and the Tibetan engine itself.
