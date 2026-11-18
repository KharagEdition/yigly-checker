# Yigly full audit: design, flows and bugs on every client (2026-11-17)

Scope: Android app and keyboard, iOS app and keyboard, Desktop (Windows and macOS), browser extension, website, backend, and the design across all of them. Done on `main` at `6cd090a1` by seven parallel reviewers, then the worst findings were re-checked by hand. Nothing was changed in code; no production service was called; no real sign-in was used.

Owner's rule used as the yardstick: **Android and iOS have the same design, flows and backend use; the only allowed extra is Android's floating bubble. Windows, Mac, the extension and the website follow the same design and backend.**

Finding IDs keep the reviewer's prefix: `API` backend, `AND-IOS` mobile apps, `KBD` keyboards and bubble, `DSK-A` desktop, `EXT` extension, `WEB` website, `DES` design. Each one has a file:line and a failure scenario in the reviewer's notes; the most important ones are repeated here. **C** = confirmed in code or by running it, **S** = suspected (needs a device or a timing race).

## 1. Test results (all green)

| Area | What ran | Result |
|---|---|---|
| Backend | typecheck, lint, unit tests | 2,317 / 2,317 pass (81 suites) |
| Android | all unit tests | 410 / 410 pass (keyboard subset 71 / 71) |
| iOS core (YiglyCore, Swift 6 in Docker) | all tests | 298 / 298 pass |
| Shared keyboard fixtures | both platforms | all run on both (EWTS 210, typing 41, model parity 146, ...) |
| Desktop | `cargo test` + frontend tests | 87 / 87 + 25 / 25 pass |
| Website | lint, tests, build; pages opened on localhost at 375 px and 1280 px | 104 / 104 pass, build OK, no console or hydration errors |
| Extension | typecheck, lint, tests, build, browser e2e | 256 / 256 + 48 / 48 e2e pass |

The tests pass, but they miss the bugs below. Most of these bugs sit between two parts that each work alone: server ↔ client offsets, sign-out ↔ local caches, accept ↔ accept all.

## 2. The big picture

1. **iOS is not the same app as Android.** The iOS app has no editor, no documents you can edit, and no in-app checking. The tools live only in the keyboard (AND-IOS-1). Its Account tab still shows the old "AI tokens" plan, so Starter shows as Free and Premium as "999,999,999 tokens" (AND-IOS-2). Settings is four tabs instead of one screen (AND-IOS-14). The interface language switch does nothing (AND-IOS-11).
2. **Fix positions are fragile everywhere.** The server counts positions in its own cleaned copy of the text (trimmed, NFC, control characters removed) and every client converts back in a different, incomplete way (API-1). This is the root of "the fix lands on the wrong letter" with leading spaces, Tibetan ཱི (U+0F73), and Word soft line breaks. Only the extension runs the shared `shared/review-fixtures`; iOS fails 6 of 17 of those cases (AND-IOS-9).
3. **Signing out leaves the last user's text behind** on the website (a draft is even saved into the next account, WEB-1), Android (documents and plan cache, AND-IOS-7), the extension (EXT-4) and Desktop (DSK-A-13).
4. **Accept / Accept all can fail silently or break text:** iOS keyboard "accept one, then Accept all" always fails (KBD-2 = API's IOS-3); Android keyboard and bubble mark a fix done even when the write failed (KBD-1); Desktop leaves the field changed with no undo when a write half-fails (DSK-A-1).
5. **Paying is broken or missing.** There is no purchase verification on the server; iOS sells subscriptions that post to a route that does not exist (API-2, AND-IOS-3). Android's Upgrade opens the company homepage (AND-IOS-13). The website shows prices and has no checkout (WEB-11).
6. **Design has no single source of truth.** Mistake colours mean different things per client, Desktop uses purple (forbidden by `COLORS.md`), there are four logos, Accept is on the left on web/desktop/extension and on the right on mobile, and the design docs contradict each other (DES-1 … DES-16).
7. **Tibetan interface is incomplete:** Android is missing 57% of Tibetan strings (all of the assistant), iOS has only 42 strings, Desktop is English only (DES-1).
8. **macOS Desktop is not built:** reading and writing text is a stub, and there are no permission prompt, transparent windows, Mac build, signing or CI (DSK-A macOS table).

## 3. Fix plan (in this order, one PR each)

### P0: wrong text, lost data, privacy, money (do first)

| # | PR | Findings | Size |
|---|---|---|---|
| 1 | **Server returns positions in the text the client sent** (map back trim + NFC + removed control chars), with tests for leading/trailing spaces and U+0F73/0F75/0F81; then make Android, iOS, Desktop and Web run `shared/review-fixtures` | API-1, AND-IOS-9, DSK-A-4, WEB-6 | M |
| 2 | **Sign-out clears everything local** on every client (drafts, review cache, document cache, quota cache, kept fixes) and the website checks the stored user matches the Firebase user | WEB-1, WEB-9, AND-IOS-7, EXT-4, DSK-A-13 | M |
| 3 | **iOS keyboard Accept all after a single accept** | KBD-2 | S |
| 4 | **Android keyboard and bubble: write first, then mark accepted**; replace only the changed span | KBD-1, KBD-7 | S–M |
| 5 | **Desktop: roll back or keep Undo when a write half-fails**; ignore stale polls during Accept; "Use this" refuses if the text changed | DSK-A-1, DSK-A-2, DSK-A-3 | M |
| 6 | **Android Google sign-in must fail when the server refuses** (suspended accounts get in today) + regression test | AND-IOS-4 | S |
| 7 | **Sign out only on 401/403**, not on a 5xx or network error (iOS, web) | AND-IOS-5, WEB-8, API-5 | S |
| 8 | **Long text with no spaces** (tsheg-only Tibetan, Chinese) is cut to an empty request on the extension and Desktop: cut at tsheg/CJK marks, then at a grapheme boundary | EXT-2 | S |
| 9 | **Purchases**: hide iOS purchase buttons until the server verifies them; one upgrade URL everywhere; decide the paid path (see §5) | API-2, AND-IOS-3, AND-IOS-13, WEB-11 | S now, L later |
| 10 | **Website**: contact form actually sends (or becomes a mailto), remove fake phone/address; remove made-up testimonials and unsupported claims | WEB-3, WEB-12 | S |
| 11 | **Website formatting survives save and reopen** | WEB-2 | S |
| 12 | **Android bubble privacy**: block no-suggestion, number, card and OTP fields; don't read placeholder text; port iOS model-output cleaning to Android | KBD-4, KBD-5, KBD-3, AND-IOS-8 | M |
| 13 | **Account deletion in the app** (iOS and Android call `DELETE /v1/user`; store blocker) and one support email | AND-IOS-18, AND-IOS-12, DES-11 | M |

### P1: wrong behaviour users will notice

- **Extension:**
  - A tab stuck on "Sign in" after signing in (EXT-1).
  - Quoted email sent for checking in Gmail and Outlook (EXT-3).
  - Auto-check keeps sending after the plan limit (EXT-10).
  - Feedback sends the whole field (EXT-14).
  - Possible issues are ignored (EXT-5).
- **Website:**
  - Possible issues turn into normal fixes after a reload (WEB-4).
  - "Accept all" marks unchecked paragraphs as checked (WEB-5).
  - A failed document list creates duplicates (WEB-7).
  - Review cache breaks the 3-day rule (WEB-10).
  - Rewrite and translate allow 5,000 characters but the server allows 3,000 (API's WEB-3).
- **iOS:**
  - Every 429 is treated as a plan limit (AND-IOS-17).
  - Analytics is ON when the user never chose (AND-IOS-10).
  - Profile sign-out has no confirmation (AND-IOS-19).
- **Android:**
  - Edits typed during a save are lost (AND-IOS-15).
  - Email accounts show "Signed in with Google" (AND-IOS-16).
  - The keyboard uses a stale plan cache (KBD-8).
  - The keyboard panel has no 👍/👎 (KBD-9).
- **Desktop:**
  - The document part being typed is never checked past 20,000 characters (DSK-A-5).
  - 👍 sends the whole field with no notice (DSK-A-6).
  - Settings writes can reset privacy choices (DSK-A-10).
  - No auto-update, and the installer is unsigned (DSK-A-7).
- **Backend:**
  - A failed content stream is still charged (API-3).
  - The AI queue has no wait limit (API-4).
  - Refresh tokens don't rotate and expire at a fixed 30 days (API-5).
  - Everyone uses the "experimental" `/check-v2` (API-6).
  - One user can confirm a cached answer alone (API-7).
  - Small fixes in API-8 and API-9, including a `[།s]` regex typo in the Tibetan code.
- **Possible issues** (Tibetan rule flags) are shown only on the website. Desktop, Extension, Android and iOS drop them (EXT-5, DSK-A-17).

### P2: one product, one design

1. `shared/design/tokens.json`, generated into Android, iOS, web CSS, and one TS module for Desktop and Extension; CI fails on drift (DES-2, 3, 5, 6, 14).
2. `shared/i18n/{en,bo}.json` for all copy, with a parity check; finish Tibetan on Android, iOS and Desktop; map server error codes to local copy (DES-1, 7, 12).
3. One issue-type → colour/label map. Red is for mistakes, blue for style, and there is no purple. The same card anatomy and button order go everywhere (DES-2, 8).
4. One logo file and one brand name (DES-4); `shared/config/links.json` for URLs and the support email (DES-11).
5. Accessibility: secondary text at 4.5:1, iOS buttons 44 pt, labels like "Accept: teh → the" (DES-10, WEB-16).

### P3: bigger product work (needs your decision first)

- iOS app editor to match Android (AND-IOS-1).
- macOS Desktop (whole phase; see the table in the desktop notes).
- Real purchases on App Store, Play and web (API-2).

## 4. Allowed differences (not bugs)

- Android floating bubble.
- iOS needs "Full Access" for the keyboard to reach the network.
- Android Return performs the field's action and iOS inserts a newline: documented, but decide if you want them the same (KBD-18).

## 5. Decisions only you can make

| Decision | Options | My recommendation |
|---|---|---|
| iOS app scope | Keyboard-first app (today) **or** same editor as Android | Same editor as Android, since that is your rule; build it after the P0 fixes |
| How people pay | App Store + Play billing, **or** web checkout (Stripe) everywhere | Store billing on mobile (store rules), web checkout on web and desktop; hide iOS purchase buttons until then |
| Mistake colours | Red for mistakes + blue for style (COLORS.md), **or** add a third colour for honorifics | Red + blue only, as COLORS.md says |
| Support email | support@yiglychecker.com **or** support@kharagedition.com | yiglychecker.com (product domain) |
| "Tibetan" in the language picker | བོད་ཡིག / བོད་སྐད | Ask the Tibetan reviewer |
| Sign-out | Signs out every device (today) **or** only this device | Only this device; keep "sign out everywhere" as a separate button |
| Contact form | Real form to an inbox **or** a mailto link | mailto now, form later |
| macOS Desktop | Now **or** after Windows is stable | After the P0 and P1 fixes |

## 6. Re-checked by hand

These were re-read in the code after the reviewers reported them:
- KBD-2: iOS `AssistantModel.apply()` never updates `sources[.check]`, so `applyAll()` rebuilds from the old text.
- AND-IOS-4: Android `signInWithGoogle` discards `authenticateWithBackend()`.
- WEB-3: `ContactUs.tsx:17` only runs `console.log`.
- WEB-1: `useDocuments.ts:195` uploads any local draft not in the list.
- EXT-2: `window.ts` cuts only at spaces.
- API-2: iOS posts to `/v1/billing/apple/verify`, which has no route in `backend/src`.
