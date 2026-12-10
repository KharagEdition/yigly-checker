# Browser extension: parity audit against Desktop and Web (2026-12-09)

Goal (owner, 2026-12-09): the Chrome/Edge extension has the same features as the desktop app and the
web app, and they work as well. This file is the feature matrix on `main` at `fefd6900`, the gaps it
found, the pull requests that close them, and what is left.

Paths are from the repo root. **Desktop** = `Desktop/` (Tauri; screens in `Desktop/src`, core in
`Desktop/src-tauri/src`). **Web** = the website's editor and account pages (`Web/landing/src`).
**Extension** = `Extension/` (WXT + Preact). "—" means the surface does not have the feature.

Legend: **=** same as the reference · **≈** present, differs on purpose (reason given) · **GAP** missing
or worse, fixed by a PR below · **FOLLOW-UP** missing, too big for this round (see §4).

## 1. Feature matrix

### 1.1 Checking

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| Instant rules, English (Harper, British) | `src/windows/Rules.tsx`, `src/lib/rules.ts` | `src/lib/basic-check/index.ts`, `useReview.ts` `runBasic` | `src/bg/basic.ts` (worker), `content/controller.ts` `armBasic`/`runBasic` | = |
| Instant rules, Tibetan engine | `../shared/basic-check/` via `Rules.tsx` | `src/lib/basic-check/` | `src/bg/tibetan.ts`, `src/bg/tibetan-engine.js` (backend engine, not a copy) | = |
| Rules results upload `POST /v1/rules/results` | `src-tauri/src/rules_upload.rs` | `src/lib/rulesUpload.ts` | `src/bg/rules-upload.ts` (never from incognito) | = |
| AI check `POST /v1/grammar/check-v2` `{text, language:"auto", allowRulesFallback, dictionary}` | `src-tauri/src/api.rs` `check_body` | `useReview.ts` `checkNow` | `src/bg/worker.ts` `check` | = |
| Auto-check after typing stops / check on click | `session.rs` `DEBOUNCE` 5 s, pill click | auto-check on by default | `settings.ts` `autoCheck` (off by default, plan decision 4), pill click | ≈ default off is plan §17 decision 4 |
| Retry once on a passing AI failure (`AI_*` codes, 502/503/504, network, first `fallback:"rules"`) | `session.rs` `RETRY_AFTER` 1.5 s, `api.rs` `is_transient` | — (user presses retry) | **missing**: first hiccup shows an error | **GAP → #496** |
| Text longer than the plan: smaller window | `session.rs` | batched by plan size | `core/session.ts` `checkWindow` + `maxChars` | = |
| Grammar vs "clarity" mode (`mode` field) | — | — (clarity is only a review filter, `ReviewPanel.tsx`) | — | FOLLOW-UP for all clients (§4) |

### 1.2 Underlines, card, accepting

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| Underlines (red mistakes / blue style, dashed basic) | `src/windows/Marks.tsx` | `components/editor/highlights.ts` | `overlay/Overlay.tsx`, `overlay/css.ts` | = |
| Pill with count, "All good" 2 s | `src/windows/Pill.tsx` | — (panel) | `overlay/Overlay.tsx` `pillText` | = |
| Card: Accept, Dismiss, "Wrong suggestion?" | `components/SuggestionCard.tsx` | `ReviewPanel.tsx` | `overlay/Cards.tsx` | = |
| Possible issue (Tibetan rule unsure): options + Keep as is | `SuggestionCard.tsx` | `ReviewPanel.tsx` | `Cards.tsx` `PossibleCard` | = |
| Accept all (sure fixes only) | `CardWindow.tsx` | `useReview.ts` `acceptAll` | `controller.ts` `acceptAll` | = |
| Undo | `CardWindow.tsx` (session-wide) | editor's own undo | `Overlay.tsx` Undo button, `controller.ts` `undo` | = |
| Redo | `CardWindow.tsx` (session-wide; `session.rs`) | editor's own redo | `core/session.ts` has `redo()`, but no button | **GAP → #492** |
| Dismissed fixes stay away on the next check | `session.rs` | by signature | `core/session.ts` `dismissed` | = |

### 1.3 Selection assist

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| Button on a selection, Premium only (crown for others) | `windows/SelectionButton.tsx`, `popup.rs` | `editor/selection/SelectionAssist.tsx` | `content/assist.ts`, `overlay/SelectionPopup.tsx` | = |
| Tabs Fix / Rewrite / Translate / Humanize, Replace, Undo, "Check again" | `windows/SelectionPopup.tsx` | `SelectionAssist.tsx` | `SelectionPopup.tsx`, `core/selection-tabs.ts` | = |
| Close on outside click setting | Settings → General | `lib/selection-prefs.ts` | `settings.ts` `closeSelectionPopupOnOutsideClick` | = |

### 1.4 Writing tools in the card

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| Rewrite, 8 tones incl. friendly, 3 versions, More `POST /v1/tone/adjust` | `components/Tools.tsx` `TONES` | `RewritePanel.tsx` | `overlay/Tools.tsx` `RewritePanel`, `bg/wire.ts` `TONES` | = |
| Translate + searchable picker (95 languages, suggested chips) | `components/LanguagePicker.tsx`, `lib/languages.json` | `TranslatePanel.tsx`, `LanguageSearch.tsx` | `overlay/LanguagePicker.tsx`, `core/languages.json` | = |
| Default target language setting | default by script only | profile `translateTo` | options `translateTo`, else by script | = |
| Humanize tab in the card (4 voices) `POST /v1/humanize` | `components/Tools.tsx` `HumanizePanel` | `HumanizePanel.tsx` (Premium) | only in the selection popup; card has Review/Rewrite/Translate | **GAP → #491** |
| Humanize "custom" voice with a voice sample | — | `HumanizePanel.tsx` + profile `voiceSample` | — | FOLLOW-UP (web-only today) |
| Write (`POST /v1/content/generate`) | — | `WritePanel.tsx` | — | ≈ web editor only; not an in-field tool |
| Tone hint (suggested tone) | — | `lib/tone-hint.ts` | — | FOLLOW-UP (web-only today) |
| My tones / custom tones, Honorific converter, Reply / Summary / Continue / Explain (plan §7) | — | — | — | ≈ keyboard-only (Android/iOS) and flag-off on the backend; not on Desktop or Web, so no port |

### 1.5 Personal dictionary

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| "Add to dictionary" on one-word cards, "Added X · Undo" | `CardWindow.tsx` | `ReviewPanel.tsx` | `Cards.tsx`, `controller.ts` `addWord`/`undoAdd` | = |
| Offer after 3 dismissals (Add / Not now / Never) | `dictionary_store.rs` `should_offer` | `lib/dictionary-store.ts` | `src/dictionary.ts`, `bg/dictionary.ts` | = |
| List / add / search / remove, count of max | Settings → Dictionary | `profile/DictionarySection.tsx` | options `ui/DictionarySection.tsx` | = |
| Sync `GET/POST /v1/user/dictionary`, stale after 10 min | `dictionary.rs` | `dictionary-store.ts` | `bg/dictionary.ts` | = |

### 1.6 Plans, limits, fair use

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| Fair-use rules answer: "basic fixes until {time}" | `CardWindow.tsx` `fallbackNote` | `ReviewPanel.tsx` `editor.fairUseRules` | `controller.ts` `fairUseNote` | = |
| Fair-use **429** on Rewrite/Translate/Humanize/selection Fix (`WORD_LIMIT_REACHED`, `scope:"fair-use"`): local time, **no** "See plans" (the user is already Premium) | treated as a plan limit (same bug; FOLLOW-UP) | `editor/common.tsx` `isFairUsePause`, `ErrorNote` | treated as a plan limit: selection popup shows "See plans" to a Premium user, no local time | **GAP → #487** |
| Plan limit / out of words: message + "See plans" | `session.rs` `planLimit` | `ErrorNote` | `bg/api.ts` `plan_limit`, card + popup links | = |
| Allowance meter (new plans, when the server sends `allowance`) | `lib/allowance.ts` | `lib/plan-display.ts` | `ui/Popup.tsx` `allowanceLine` | = |

### 1.7 Account and settings

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| Sign in (browser page → `POST /v1/auth/login`), refresh, sign out | `src-tauri/src/auth.rs` | `contexts/AuthContext.tsx` | `bg/signin.ts`, `bg/api.ts`, popup sign-out | = |
| Name, email, plan (Free/Starter/Premium/**Unlimited**) | Settings → Account (`unlimited` from `/v1/user/me`) | `profile/ProfilePage.tsx` | popup `planName`: no Unlimited | ≈ the extension reads `/v1/user/quota`, whose `unlimited` is also true for Premium; showing it would call Premium "Unlimited" (owner: never). FOLLOW-UP if wanted (read `/v1/user/me`) |
| Link to the account page (`/writing/profile`) | Settings → Account "Your account and plan on the website" | is the account page | popup has only "See plans" | **GAP → #497** |
| Delete account, email verify, documents | — (website) | `DeleteAccountPanel.tsx`, `VerifyBanner.tsx`, `useDocuments.ts` | — (website via the account link) | ≈ website-only by design |
| Research consent switch `GET/PUT /v1/user/profile` | Settings → Account | profile privacy | options `ui/ResearchSection.tsx` | = |
| Per-app / per-site switch, pause | Settings → Apps, tray Pause | — | popup site switch, pause; options site list | = |
| UI language Auto / English / བོད་ཡིག | `ui_language.rs` (Auto follows the account's saved language, then the OS) | profile `interfaceLanguage` | `settings.ts` `uiLang` (Auto follows the browser only) | FOLLOW-UP (small: read `interfaceLanguage` from `/v1/user/profile`) |
| Theme | follows the system | follows the system (toggle on marketing pages) | overlay follows the page, pages follow the system | = |
| Start at login, show pill, tray | Desktop-only | — | — | ≈ not applicable to a browser |

### 1.8 Feedback, language, typography, errors

| Feature | Desktop | Web | Extension | Verdict |
|---|---|---|---|---|
| 👍/👎 per check, "Report a problem", "Wrong suggestion?" `POST /v1/feedback` | `components/FeedbackForm.tsx`, `lib/feedback.ts` | `feedback/FeedbackThumbs.tsx`, `FeedbackSheet.tsx` | `overlay/FeedbackForm.tsx`, `core/feedback.ts` | ≈ a bare rating sends no text (plan §19, privacy) |
| en / bo UI | `src/lib/i18n.tsx` | `src/lib/i18n/` | `src/i18n/en.ts`, `bo.ts` | = (bo strings need native review, all clients) |
| Tibetan typography (`docs/design/TIBETAN-TYPOGRAPHY.md`: scale 1.0, ≥ 14 px, line 1.7 text / 1.45 controls, Himalaya last) | `src/styles.css` `--bo-line` | `app/typography.css` | pages: `ui/pages.css` = ; **overlay**: `overlay/css.ts` `.bo` still 1.35 em, line 1.6, Himalaya before Noto | **GAP → #502** |
| Errors: network, rate limit, plan, sign in, server message; Try again | `i18n.tsx` `core.*` | `common.tsx` `ErrorNote` | `controller.ts` `errorText`, `assist.ts` `failure` | = |
| Offline: rules still work, nothing queued | yes | yes | yes | = |

## 2. Test results on `main` (`fefd6900`, before any fix)

- Unit (`npm test`): 57 files passed, 1 skipped; 896 tests passed, 3 skipped.
- End-to-end (`npm run e2e`, Playwright, bundled Chromium, mock backend): **94 passed**, 0 failed (3.2 min).
- No functional failure was found by the suites; the gaps above come from reading the three clients
  side by side. One flake seen once under heavy PC load (another session's builds):
  `selection.spec.ts` "a password field and a card-number field" timed out on `page.goto`
  (`net::ERR_ABORTED`); it passed on re-run. The known `signin.spec.ts:33` flake did not show.

## 3. Pull requests from this audit

Each is based on `main` and is one concern; they do not depend on each other (some touch the same
files, so the later ones may need a trivial rebase). Flags stay as they are.

| PR | Concern |
|---|---|
| #487 | Fair-use 429 on tools and selection Fix: local time, no "See plans" (bug) |
| #491 | Humanize tab in the card, like Desktop |
| #492 | Redo button next to Undo in the card, like Desktop |
| #496 | Ask an AI check once more after a passing hiccup, like Desktop |
| #497 | Popup: "Your account" link to the website's account page, like Desktop |
| #502 | Overlay Tibetan typography to the shared rule (bug) |

## 4. Follow-ups (not done here)

1. **Grammar vs clarity mode** in every client (backend has it since #276; the client switch PR for
   all five clients was never done). Clarity is paid-only; one PR per client, web first.
2. **UI language from the account** (`interfaceLanguage` on `/v1/user/profile`) when the extension's
   setting is Auto, as Desktop does.
3. **Desktop has the same fair-use bug** on its selection popup and tool tabs (`api.rs`
   `is_plan_limit` treats `scope:"fair-use"` as a plan limit). Desktop PR.
4. **Humanize custom voice** (voice sample from the profile) and **tone hint**: web-only today; port
   to Desktop and the extension together if wanted.
5. **Plan §7 AI actions** (Reply, Summary, Continue, Explain, Honorific, My tones): keyboards only;
   bring to Desktop/Web/extension only after the backend flags are on and the native review is done.
6. Release items still owed from the plan (§13, §17): store accounts, real-site checks (Gmail, Slack,
   Google Docs), native review of `bo.ts`.
7. **"Unlimited" plan name** in the popup: needs `GET /v1/user/me` (`unlimited`), because the quota's
   `unlimited` is also true for Premium. Small; only if the owner wants it.
8. **Merge order**: the six PRs are independent; #491, #492 and #496 all edit
   `content/controller.ts` and the i18n files, so whichever merges later may need a small rebase.
