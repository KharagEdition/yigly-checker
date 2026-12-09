# Yigly browser extension — base plan

Status: **approved by Tashi on 2026-11-17**, with decisions 1–7 in [§17](#17-decisions-only-tashi-can-make)
taken as recommended. Phases 0–5 built on 2026-11-17 (see [§18](#18-phase-0-spike-results) for what the
spike changed). Phases 6–7 built on 2026-11-17 (see [§19](#19-phases-6-and-7-what-was-built)). Phase 8
(release) needs the store accounts (decision 8) and the real-site checklist.
Written 2026-11-17 from five parallel research passes (feature inventory, backend contract,
design language, extension platform research, comparable products).

Facts about this repo were read from the code on `main` at `d2b31645`. Facts about browsers and
stores come from official docs read on 2026-11-17. Anything not confirmed against a primary source
is marked **[unverified]** and is listed again in [§15](#15-things-not-verified).

## Contents

1. [Recommendation in short](#1-recommendation-in-short)
2. [Scope: v1 and later](#2-scope-v1-and-later)
3. [Feature table](#3-feature-table)
4. [How it works for the user](#4-how-it-works-for-the-user)
5. [Architecture](#5-architecture)
6. [Sign-in, account, plan and quota](#6-sign-in-account-plan-and-quota)
7. [Privacy](#7-privacy)
8. [Tibetan](#8-tibetan)
9. [Design](#9-design)
10. [Backend and website changes](#10-backend-and-website-changes)
11. [Security review points](#11-security-review-points)
12. [Testing and the PR Gate](#12-testing-and-the-pr-gate)
13. [Release](#13-release)
14. [Build phases](#14-build-phases)
15. [Things not verified](#15-things-not-verified)
16. [Risks](#16-risks)
17. [Decisions only Tashi can make](#17-decisions-only-tashi-can-make)
18. [Phase 0 spike results](#18-phase-0-spike-results)
19. [Phases 6 and 7: what was built](#19-phases-6-and-7-what-was-built)

---

## 1. Recommendation in short

Build the extension as **the Desktop pill, inside the browser**. Same pill, same underlines, same
card, same Accept / Accept all, same backend. The Desktop app already solved the product
questions (timings, long text, keeping results, plan limits, privacy deny rules); the extension
ports those rules to TypeScript and replaces the Windows text reader with the page's DOM.

| Question | Recommendation |
|---|---|
| Browsers in v1 | Chrome and Edge (one Manifest V3 package). Firefox next. Safari only on demand. |
| Where it lives | New top-level folder `Extension/`, its own `package.json`, like `Desktop/`. |
| Build tool | WXT (MIT, Vite-based), TypeScript, Preact for the UI. |
| Where it works in v1 | `<textarea>` and ordinary `contenteditable` editors, plus a tested list of sites (Gmail, Outlook web, Slack, WhatsApp Web, Facebook, LinkedIn, X). Not Google Docs, not Office online. |
| Features in v1 | Check, underlines, hover card, Accept / Accept all / Dismiss, Undo, possible issues, Rewrite (tone), Translate, feedback, account + plan + words used, per-site off, pause, English + Tibetan UI. |
| Sign-in | Opens a new page on the Yigly website (`/extension-signin`), which hands a short-lived Firebase ID token to the extension. Same idea as the Desktop sign-in. No change to the backend's auth API. |
| When text is sent | Only when the user clicks the pill, unless they turn on "Check while I type" (off by default, as on Desktop). |
| Backend changes | None are required to make it work. One small optional change (an `extension` platform value for feedback and events). |
| Size | About 16–20 small PRs in 8 phases. |

Two market facts make this a good moment **[unverified: press reports only]**: LanguageTool's
extension became paid-only around March 2026, and Microsoft retired its Editor extension on
31 October 2025. No comparable extension handles Tibetan.

---

## 2. Scope: v1 and later

### In v1

- Chrome 121+ and Edge 121+ on desktop, one MV3 package for both.
- Text fields: `<textarea>`, and `contenteditable` editors that accept standard text input.
- Everything in the "v1" column of the feature table below.
- Published to the Chrome Web Store and Edge Add-ons, first to testers only.

### Later (each is its own piece of work)

| Item | Why it waits |
|---|---|
| Firefox | Needs a second sign-in handoff path (Firefox has no `externally_connectable`), the AMO data-consent keys, source-code submission, and manual end-to-end testing because Playwright cannot load Firefox extensions. About one phase. |
| Humanize | Premium only. Needs the paywall copy and a Premium check in the UI. Small once Rewrite exists. |
| Single-line `<input>` fields | Mostly search boxes, names and addresses: low value and the main source of "why is it reading this" complaints. |
| Google Docs | Docs draws text on a canvas. Extensions need Google to allow-list their ID, and developers report the process is slow or unanswered **[unverified]**. Until then the extension says "not supported here, open the Yigly editor". |
| Side panel (Chrome `sidePanel`) | A roomier home for Rewrite / Translate / full review. The in-page card covers v1. |
| Check selected text from the right-click menu | Nice shortcut; needs the `contextMenus` permission. |
| Personal dictionary | The backend has no support for it. |
| Free try without sign-in | `/v1/try/*` allows 300 characters, 5 calls per IP per day. Too small to be the main path. |
| Analytics events | Needs a consent design first. v1 sends none. |
| Safari | Needs an Apple Developer account (USD 99 a year **[unverified]**), probably a Mac, and a separate review. |

### Never (belongs elsewhere)

- Wylie input: that is a keyboard feature (Android and iOS keyboards have it).
- Documents and history: the extension links to the web editor.
- Write / generate: stays in the web editor.
- Writing scores and readability: stay in the web editor.

---

## 3. Feature table

Where each feature exists today, and what the extension does with it.

| Feature | Web | Desktop | Android | iOS | Extension | Reason |
|---|---|---|---|---|---|---|
| Grammar check (`POST /v1/grammar/check-v2`, language `auto`) | yes | yes | yes | yes | **v1** | The core feature. |
| Underlines in the text | yes | yes | in-app editor only | no | **v1** | Drawn in an overlay; the page's own content is never changed. |
| Floating pill with count / ✓ / ! | no | yes | yes | no (keyboard button) | **v1** | Same pill as Desktop, at the field's bottom-right. |
| Hover card on an underlined word | click opens side-panel card | yes (opens after 300 ms, closes 600 ms after leaving) | no | no | **v1** | Copy Desktop's timings. |
| Card: type, before → after, reason, "Wrong suggestion?" | yes | yes | yes | partly | **v1** | Copy the Desktop card. |
| Possible issues (rule flags with option buttons, "Keep as is") | yes | no | not found | not found | **v1** | Comes from the Tibetan rule layer; the Web card already shows how. |
| Accept / Accept all / Dismiss | yes | yes | yes | yes | **v1** | |
| Undo / Redo of Yigly's changes | editor's own | yes, 20 steps | Undo chip, 5 s | not found | **v1** (Undo; the browser's own Ctrl+Z also works) | |
| Dismissed fixes stay away | yes | yes | yes | not found | **v1** | Per field, in memory. |
| Keep results when focus leaves the field | n/a | yes (10 fields, 1 hour, memory only) | – | – | **v1** | Same rule; lives in the tab's content script. |
| Auto-check after typing stops | on, 1.5 s | **off** by default, 3 s | off by default, 1.5 s | – | **v1**, off by default, 3 s | Matches Desktop and its privacy fix (PR #148). |
| Rewrite / tone (`/v1/tone/adjust`, 7 tones, 3 versions, "3 more") | yes | yes | yes | yes | **v1** | Whole field or selection, up to 3,000 characters. |
| Translate (`/v1/translation/translate`) | 95 languages | 6 chips | full picker | chips | **v1** with Desktop's 6 chips (en, bo, zh, hi, ne, dz) | Full picker later. |
| Humanize (`/v1/humanize`) | Premium | yes | yes | Premium | later | Premium only on the server (`PREMIUM_REQUIRED`). |
| Write / generate (streamed) | yes | no | API only | not found | never | Belongs in the editor. |
| Writing scores, stats | yes | no | not found | stats | never | Belongs in the editor. |
| Tibetan font | bundled Noto Serif Tibetan | system fonts | system | system | **v1**, bundled Noto Serif Tibetan | See §8. |
| Tibetan detection, tsheg/shad boundaries, NFC offset remap | partly | yes | yes | yes | **v1** | Needed for exact underline placement. |
| Wylie input | no | no | keyboard | keyboard | never | Keyboard feature. |
| Plan, words used, quota | yes | yes | yes | yes | **v1**, in the popup | `GET /v1/user/quota`, `GET /v1/user/me`. |
| Plan-limit errors | yes | yes | yes | yes | **v1** | Server message, no "Try again", link to pricing. |
| Upgrade | pricing links | website link | pricing URL | StoreKit | **v1**, link to `/#pricing` only | No payment code in the extension. |
| Sign-in | Firebase | browser + loopback | Firebase | Firebase | **v1**, website handoff | §6. |
| Account (name, email, plan, sign out) | yes | yes | yes | yes | **v1**, in the popup | |
| Per-app / per-site off, pause | – | yes | yes | – | **v1** | Per-site switch in the popup, list in options. |
| Privacy deny rules | – | yes | yes | yes | **v1** | §7. More important in a browser than anywhere else. |
| UI languages | en, bo | en | en, bo, hi | en (+bo feedback) | **v1**: en, bo | Reuse the Web's message files. |
| Feedback (thumbs, "Wrong suggestion?", report) | yes | yes | yes | yes | **v1** | Cheap and it is how missed mistakes get reported. |
| First-run explanation | – | settings at start | setup + consent | setup steps | **v1** | One welcome tab: what is sent, when, how to turn it off. |
| Documents, history | yes | no | yes | list | never | Link to the web editor. |
| Personal dictionary | no | no | keyboard only | keyboard only | later | No backend support. |
| Analytics (`/v1/events`) | consent-gated | none | yes | yes | later | Needs consent design. |
| Free try without sign-in | yes | no | demo | no | later | |
| On-device result cache | 3 days, localStorage | memory | – | – | **v1**, memory only (cleared when the browser closes) | Text from other websites should not sit on disk. §7. |

---

## 4. How it works for the user

1. **Install.** A welcome tab opens: what Yigly reads, when it sends text, how to turn it off on a
   site, and a "Sign in" button. Nothing is checked before sign-in.
2. **Sign in.** One click opens the Yigly website; the user signs in there (Google or email) and
   clicks "Sign in to the Yigly extension". The tab says "You can close this tab".
3. **Write anywhere.** When a supported text field has focus and has at least 6 characters, the
   pill appears at its bottom-right corner.
4. **Check.** Click the pill. It spins, then shows a red count or a green ✓ for 2 seconds.
   With "Check while I type" on, the check also runs 3 seconds after typing stops.
5. **Review.** Each fix is underlined. Resting the mouse on an underline for 300 ms opens that
   word's card: type, before → after, reason, **Accept**, **Dismiss**, "Wrong suggestion?".
   Clicking the pill opens the full card: all fixes, **Accept all N**, Undo, thumbs, and the
   Rewrite and Translate tabs.
6. **Keep going.** Typing keeps the fixes on words the user did not touch. Clicking outside the
   field keeps them too.
7. **Popup (toolbar icon).** Shows: on/off for this site, pause everywhere, "Check while I type",
   name, email, plan, words used, upgrade link, sign out, link to options.
8. **Options page.** Sites turned off, the built-in never-check list (read-only), UI language,
   translate-to language, links to the privacy page and to report a site that does not work.

Messages and labels are the Desktop's, word for word (for example "Type a little more, then click
the pill to check." and "No suggestions. Keep writing — Yigly checks as you go.").

### Behaviour copied from Desktop

| Rule | Value |
|---|---|
| Auto-check wait | 3,000 ms after typing stops; off by default |
| Minimum text | 6 non-blank characters |
| Text sent per check | Up to the plan's limit (Free: 500 characters; otherwise up to 5,000 UTF-16 units) |
| Long text | The caret's paragraph first, then whole neighbouring paragraphs while they fit. One over-long paragraph is cut around the caret at a sentence end (`.` `!` `?` `།` `༎`), else at a space. Never inside a surrogate pair. |
| `TEXT_TOO_LONG_FOR_PLAN` | Read `details.maxChars`, retry once with the smaller window, remember the size |
| Rewrite / Translate limit | 3,000 characters, with Desktop's error text |
| No repeat checks | Same text → no new check. An answer that arrives after more typing is thrown away. |
| Fixes follow edits | Each fix is found again within 40 units of its old place; overlapping fixes are dropped |
| A server fix is dropped when | replacement longer than max(200, 4 × original); it adds hidden or control characters; it removes a list bullet; its offsets do not fit the text |
| Accept all | One at a time, last in the text first; a fix the editor refuses stays in the list; one Undo step |
| Hover card | Opens after 300 ms on a word; closes 600 ms after leaving word and card; never replaces a card the user opened from the pill |
| "All good" | Shown 2 s |
| Kept results | 10 most recent fields, 1 hour, memory only; cleared on sign-out |

---

## 5. Architecture

### 5.1 Parts

```
 Web page (any site)                         Extension (own origin)
┌──────────────────────────────┐            ┌──────────────────────────────────┐
│ text field / editor          │            │ Background service worker        │
│   ▲ read text, apply fix     │  messages  │  - tokens (storage.session/local)│
│ ┌─┴──────────────────────────┤ ─────────► │  - API client (fixed endpoints)  │
│ │ Content script             │ ◄───────── │  - 401 → refresh → retry once    │
│ │  - field detection + policy│            │  - result cache (memory)         │
│ │  - session rules (Desktop) │            │  - sign-in handoff receiver      │
│ │  - editor adapters         │            └───────────────┬──────────────────┘
│ │  - overlay (shadow DOM):   │                            │ HTTPS, Bearer token
│ │    pill + underlines       │            ┌───────────────▼──────────────────┐
│ │  - card frame (extension   │            │ Yigly backend (unchanged)        │
│ │    page in an iframe)      │            │ /v1/grammar/check-v2, /v1/tone…  │
│ └────────────────────────────┤            └──────────────────────────────────┘
└──────────────────────────────┘
 Popup (toolbar)   Options page   Welcome page      ← extension pages, talk to the worker
```

| Part | Job | Holds user text? | Holds tokens? |
|---|---|---|---|
| Content script | Finds the focused field, applies the privacy policy, runs the session rules, draws the pill and underlines, applies fixes through the editor adapter | Yes, in memory, for the current tab only | **Never** |
| Card frame | The suggestion card and the Rewrite / Translate tabs, as an extension page inside an iframe | Yes, the fixes being shown | Never |
| Background service worker | The only part that talks to the backend. Signs in, refreshes, calls the API, keeps the result cache | In transit and in the memory cache | Yes |
| Popup | Site switch, pause, auto-check switch, account, plan, words used | No | No (asks the worker) |
| Options page | Settings, site lists, language | No | No |
| Welcome page | First-run explanation and sign-in button | No | No |

### 5.2 Why the split is this way

- **All network calls go through the service worker.** A request from a content script is made in
  the page's name and is subject to the page's CORS and CSP; a request from the worker, with the
  API host in `host_permissions`, is not. It also means tokens never enter a web page.
- **The worker is stateless apart from tokens and the cache.** Chrome stops an idle worker after
  30 seconds, so per-field state (fixes, undo, dismissed list) lives in the tab's content script.
  The backend's longest AI deadline is 25 seconds, under the worker's 30-second limit for a fetch
  response.
- **The worker only accepts named actions** (`check`, `rewrite`, `translate`, `feedback`,
  `getAccount`, `signOut`, …) with validated bodies. It never accepts a URL from a content script.
  Endpoints are constants in the worker.
- **Underlines and the pill are in a shadow-DOM overlay** that sits above the page. The page's own
  elements are never edited to draw them. This is what Grammarly moved to after injected markup
  corrupted editors.
- **The card is an extension page in an iframe** (proposed; confirmed or changed by the Phase 0
  spike). Reasons: the page's CSS cannot touch it, the bundled Tibetan font loads without
  depending on the page's CSP, and the page cannot read the card. The fallback is a shadow-DOM
  card with the Desktop's system Tibetan font stack.

### 5.3 Data flow of one check

1. The content script sees focus on a supported field and the field passes the policy (§7.3).
2. The user clicks the pill (the click must be a real user event, `isTrusted`), or auto-check
   fires 3 s after typing stops.
3. The content script reads the field's plain text through the editor adapter, picks the window
   (§4), and sends `{action: "check", text}` to the worker.
4. The worker checks its memory cache (key: SHA-256 of endpoint + body). On a miss it calls
   `POST /v1/grammar/check-v2` with the Bearer token. On 401 it refreshes once and retries.
5. The worker returns `corrections`, `possibleIssues` and `meta`, or a typed error
   (`signed_out`, `plan_limit` with the server's message, `network`, `rate_limited`).
6. The content script maps the server's offsets to the field's text: add the window start, undo
   the trim, undo NFC normalisation (port of `Desktop/src-tauri/src/offsets.rs`). It runs the
   safety filters and drops anything that does not match the text exactly.
7. For each fix it asks the adapter for the screen rectangles and draws 2 px bars in the overlay.
8. Accept → the adapter replaces the range, re-reads the field, and confirms the text is what was
   expected. If not, the fix stays in the list with "This suggestion no longer matches the text."

### 5.4 Editor adapters

One small interface, three implementations in v1:

```ts
interface EditorAdapter {
  getText(): string;                       // plain text, the same string offsets refer to
  getSelection(): { start: number; end: number } | null;
  rectsFor(start: number, end: number): DOMRect[];   // for underlines and card placement
  replace(start: number, end: number, text: string): boolean;  // true only if verified
}
```

| Adapter | Reading | Underline rectangles | Replacing |
|---|---|---|---|
| `<textarea>` | `.value` | A hidden mirror element with the same font, padding, width, wrapping and scroll; measure a Range in the mirror | Focus, select the range, `document.execCommand('insertText')` (keeps Ctrl+Z); fallback `setRangeText` + the native value setter + an `input` event (needed for React-controlled fields) |
| Generic `contenteditable` | Walk text nodes, build the plain text and a map from offset to (node, offset) | `Range.getClientRects()` | Select the range, `execCommand('insertText')`; fallback a `beforeinput` event of type `insertReplacementText`; last fallback a synthetic paste. Never edit the DOM directly: the editor's own model would go out of step |
| Site-specific overrides | Small tweaks on top of the generic adapter for sites on the tested list (for example where the editable root is, or which blocks are quoted mail and must be skipped) | | |

Rules for every adapter:

- **Never replace while an input method is composing** (`isComposing`, or between
  `compositionstart` and `compositionend`). Tibetan and Chinese input depend on this.
- Re-measure on scroll (capture phase), `ResizeObserver`, and editor mutations; throttle to one
  measurement per animation frame; skip underlines that are off-screen. Grammarly's engineers
  measured over 90 % CPU from naive position polling, so this is a real budget.
- At most 40 underlines per field at once (Desktop's limit).
- Fields under about 38 px high or inside known code editors (CodeMirror, Monaco, Ace) are
  skipped.

Why `execCommand` although it is deprecated: it is still the one call that Draft.js, Lexical,
ProseMirror, Slate, Quill, CKEditor and TinyMCE all treat as real typing, and it keeps the undo
stack **[unverified: common practice, to be proven per site in the fixture tests]**.

### 5.5 Where it lives and what is shared

```
Extension/
  package.json, package-lock.json, wxt.config.ts, tsconfig.json, .nvmrc (22)
  entrypoints/
    background.ts            service worker
    content.ts               content script (all frames)
    card/                    card frame (extension page)
    popup/  options/  welcome/
  src/
    core/                    pure TypeScript, no DOM, no browser APIs
      offsets.ts             port of Desktop offsets.rs (NFC remap)
      issue.ts               port of Desktop issue.rs (whole-word, change kind, safety filters)
      session.ts             port of the needed parts of Desktop session.rs
      window.ts              long-text window rules
      placement.ts           port of Desktop placement.rs
      words.ts labels.ts feedback.ts api-types.ts     copied from Web / Desktop
    adapters/                textarea, contenteditable, site overrides
    policy/                  field rules, built-in site list
    overlay/                 pill, underlines
    ui/                      card, tools, feedback form (Preact)
    i18n/                    en, bo (from Web messages/editor.ts and feedback.ts)
    bg/                      api client, token store, cache, sign-in
  public/fonts/              Noto Serif Tibetan (OFL 1.1), licence file
  tests/                     unit (Vitest), e2e (Playwright), fixture pages
shared/review-fixtures/      JSON test vectors (offsets, filters, windows) — see below
```

**Shared with Web and Desktop: by copying, not by a shared package.** The repo has no workspace
and no root `package.json`; Web and Desktop already copy small modules by hand with a comment
naming the source. Setting up a shared package would change how Web builds and deploys, which is a
refactor of production code and a separate concern (PR-RULES §1.9). So:

| What | Source | How |
|---|---|---|
| API types | `Web/landing/src/lib/api-types.ts` | Copy; fix the known drift (`expiresIn`, `original_text` do not exist on the server) |
| Tibetan detection, word count | `Web/landing/src/lib/words.ts` | Copy |
| Labels, pill label, change kind | `Desktop/src/lib/labels.ts` | Copy |
| Feedback rules | `Desktop/src/lib/feedback.ts` | Copy |
| Card, feedback form, tools | `Desktop/src/components/*.tsx` | Copy and adapt (React → Preact, IPC → messages) |
| Styles | `Desktop/src/styles.css` | Copy the token block and card/pill rules |
| Messages (en, bo) | `Web/landing/src/lib/i18n/messages/editor.ts`, `feedback.ts` | Copy the keys the extension uses |
| Offsets, issue rules, session rules, placement | `Desktop/src-tauri/src/*.rs` | Port to TypeScript |
| Result cache idea | `Web/landing/src/lib/ai-result-cache.ts` | Re-implement for the worker (no `localStorage` there) |

**Keeping the copies honest: shared fixtures.** The ported rules are the risky part, because the
TypeScript and Rust versions can drift. Add `shared/review-fixtures/` with JSON cases (input text,
server answer, expected fixes and offsets), in the same spirit as `shared/keyboard-fixtures/`. The
extension's tests run them from the start. Making the Desktop's Rust tests read the same files is
a follow-up PR; note that today `shared/*` marks Android and iOS as changed in the gate, so the
new folder needs its own line in `cmd_areas`.

### 5.6 Framework choice

| Choice | Decision | Licence | Why |
|---|---|---|---|
| Build | **WXT** | MIT | Vite-based (same as Desktop), builds Chrome, Edge and Firefox packages from one codebase, has helpers for shadow-DOM content UI, most active of the options. Plasmo calls itself alpha and has a large issue backlog; CRXJS's Firefox support was not confirmed. |
| UI | **Preact** | MIT | About 4–5 KB against about 45 KB for React, and the content script loads on every page **[unverified sizes]**. Desktop's components are small enough to adapt. |
| Language | TypeScript, `strict` | Apache-2.0 | Same settings as `Desktop/tsconfig.json`. |
| Unit tests | Vitest + jsdom | MIT | Same as Web and Desktop. |
| End-to-end | Playwright | Apache-2.0 | Can load an MV3 extension in bundled Chromium, headless. |
| Icons | Text glyphs, as Desktop | – | No icon dependency. |
| Fonts | Noto Serif Tibetan | OFL 1.1 | Already shipped by the website, licence file in the repo. |

No GPL or AGPL anywhere in this list. `webextension-polyfill` (MPL-2.0 **[unverified]**) is not
needed: WXT has its own `browser` wrapper. Every dependency's licence is re-checked in the PR that
adds it (PR-RULES §6).

### 5.7 Manifest (v1)

| Key | Value | Reason |
|---|---|---|
| `manifest_version` | 3 | |
| `permissions` | `storage` | Settings, tokens. Nothing else. |
| `host_permissions` | the API host only | So the worker can call the backend. |
| `content_scripts.matches` | `https://*/*`, `http://*/*`, `all_frames: true` | The pill must appear in any text field (decision 2 in §17). `all_frames` because many editors live in iframes. |
| `externally_connectable.matches` | the Yigly website origin only | For the sign-in handoff. |
| `web_accessible_resources` | card page, fonts | Needed to show the card frame inside a page. |
| `incognito` | default (off unless the user allows it) | |
| Not requested | `tabs`, `activeTab`, `scripting`, `identity`, `cookies`, `webRequest`, `history`, `clipboardRead` | Not needed. Fewer permissions means a faster and safer store review. |

No remote code: everything the extension runs is in the package, as MV3 and the Chrome Web Store
require.

---

## 6. Sign-in, account, plan and quota

### 6.1 What exists

- `POST /v1/auth/login` takes a Firebase ID token and returns `{accessToken, refreshToken, user}`.
- The access token lasts 1 hour. The refresh token lasts 30 days and is **not rotated**.
- `POST /v1/auth/refresh` returns a new access token only.
- `POST /v1/auth/logout` ends the refresh tokens of **every device** of that user.
- The Desktop app signs in by opening `/desktop-signin` on the website, which POSTs the Firebase
  ID token to a loopback port after an explicit click, protected by a one-time `state` and an
  Origin check (hardened in PR #135, merged).

### 6.2 Proposed flow

An extension cannot listen on a loopback port, so the handoff uses browser messaging instead. The
protections are the same four as Desktop: a one-time state, a fixed target, the token never in a
URL, and an explicit click.

1. The user clicks "Sign in" in the popup or welcome page.
2. The worker creates a random `state` (32+ characters), stores it in `storage.session` with a
   5-minute expiry, and opens `https://<website>/extension-signin?state=…`.
3. The page validates the `state` format. The user signs in with the existing Firebase UI.
4. The page shows "Sign in to the Yigly browser extension" and waits for a **click**.
5. On click the page gets a fresh ID token and calls
   `chrome.runtime.sendMessage(<extension id>, {state, firebaseToken})`. The extension IDs are a
   **fixed list compiled into the website** (Chrome store ID, Edge store ID, one dev ID). An ID is
   never taken from the URL.
6. The worker accepts the message only if the sender's origin is exactly the Yigly website, the
   `state` matches (constant-time compare) and has not expired or been used. Then it deletes the
   `state`.
7. The worker calls `POST /v1/auth/login`, stores the tokens, and tells the page to show
   "Signed in. You can close this tab."

Rejected alternatives:

| Option | Why not |
|---|---|
| Firebase SDK inside the extension | Google sign-in needs an offscreen document that iframes a hosted page; more code, more review questions, and Firefox has no offscreen API. |
| `chrome.identity.launchWebAuthFlow` | Needs an OAuth-style endpoint on the backend that does not exist, shows a window with no address bar, and adds the `identity` permission. |
| Content script that reads the website's own tokens | The website keeps tokens in `sessionStorage` on purpose; reading them from an extension is the kind of coupling the 2018 Grammarly token incident came from. |

Firefox later: no `externally_connectable`, so a content script that runs **only** on the
`/extension-signin` page relays a `window.postMessage` with strict origin checks.

Hardening option for later (backend work, not needed for v1): the page gives the extension a
single-use code and the worker exchanges it, so no Firebase token crosses the page-to-extension
boundary at all.

### 6.3 Token storage

| Token | Where | Why |
|---|---|---|
| Access token (1 h) | `chrome.storage.session` | In memory, not written to disk, not visible to content scripts by default |
| Refresh token (30 d) | `chrome.storage.local` | So the user stays signed in after restarting the browser. Not encrypted on disk, the same as any extension's storage (decision 5 in §17) |

Content scripts and web pages never receive a token. On 401 the worker refreshes once (one shared
in-flight refresh) and retries; if refresh fails with 400/401/403 it clears everything and the
pill shows "Sign in".

Known wrinkle, same as every other Yigly client today: **signing out of the extension signs the
user out on their phone and desktop too**, because logout ends all refresh tokens. Per-device
sessions would be a backend change and are out of scope here.

### 6.4 Plan and quota

Current plans (from `backend/src/domain/plans.ts`; Firestore can override):

| Plan | Words | Characters per check | Extras (tone, translate) |
|---|---|---|---|
| Free | 5,000 a day | 500 | 200 words a day |
| Starter | 200,000 a month | 2,000 | within the plan |
| Premium | no limit (fair use 100,000 a day) | no limit | within the plan; Humanize included |

A Tibetan syllable counts as 3 words.

In the extension:

- The popup shows plan name and "Words used this day/month: N of M" from `GET /v1/user/quota`,
  fetched when the popup opens and after a check, never polled.
- `WORD_LIMIT_REACHED` (429) and `TEXT_TOO_LONG_FOR_PLAN` (413): the card shows the server's
  message, no "Try again", and a "See plans" link to `/#pricing`. Auto-check stops until the user
  clicks the pill again.
- `PREMIUM_REQUIRED` (403): only reachable once Humanize is added.
- The client never decides plan or quota; it only displays what the server says.

**The Free plan's 500 characters per check shapes the product.** A Free user checks one or two
paragraphs around the caret per click, not a whole long email. That is how Desktop behaves today.
Whether that is the right Free experience in a browser is a product decision (decision 6 in §17).

### 6.5 Rate limits to design around

| Limit | Value | Effect |
|---|---|---|
| Per IP on `/v1` | 60 a minute | Shared with other Yigly apps on the same network |
| Per user on AI routes | 20 a minute | The worker keeps at most 1 check in flight per tab and at most 10 a minute overall, and never fans one long text out into many parallel requests |
| 429 `USER_RATE_LIMIT_EXCEEDED` | | Pill shows the error state; no automatic retry loop |

---

## 7. Privacy

This section is the basis for the store listings and for the PR privacy sections (PR-RULES §1.8).

### 7.1 Exactly what is sent, and when

| Data | Sent to | When | Kept where |
|---|---|---|---|
| Text of the field the user is writing in: the caret's paragraph and neighbours, up to the plan's limit | Yigly backend over HTTPS, which sends it to the AI model providers | When the user clicks the pill. Also 3 s after typing stops **only if** "Check while I type" is on | Server: an answer is cached, encrypted, for 1 day, and only after the model gave the same answer 3 times (PR #183). Extension: memory only |
| Selected text or field text, up to 3,000 characters | Same | When the user runs Rewrite or Translate | Same |
| Feedback: thumbs, chosen reason, optional comment, and the checked text and result | Yigly backend | Only when the user sends feedback; the form says the text is included | Server, per `docs/privacy/RETENTION.md` |
| Firebase ID token, once | Yigly backend | At sign-in | Not stored |
| Account name, email, plan, usage | From the backend to the extension | When the popup opens | Memory |

### 7.2 What is never sent or read

- The page's address, title, or any page content outside the field being checked.
- Browsing history, cookies, other tabs.
- Anything from a field or site on the never-check list below.
- Anything at all before the user has signed in and clicked the pill (or turned auto-check on).
- No analytics events in v1.

### 7.3 Fields that are never checked

A published, fixed list, not "best effort":

- `<input>` of any type (v1 does not check single-line inputs at all).
- Anything with `type="password"`, or `autocomplete` containing `password`, `one-time-code` or
  any `cc-` value, or inside a form that has such a field next to a card-number field.
- Fields marked `data-yigly="false"` by the site (a documented opt-out for web developers), and
  fields other checkers' opt-outs mark (`data-gramm="false"`), on the reading that the site does
  not want writing tools there.
- Code editors (CodeMirror, Monaco, Ace) and fields under about 38 px high.
- Read-only and disabled fields.
- `spellcheck="false"` fields: **proposed** to skip; the Phase 0 spike checks whether any site on
  the tested list sets it on its main editor before this is fixed.

### 7.4 Sites that are off by default

Built into the package, visible (read-only) in options, and updated only through a reviewed PR:

- Banking, payment and card-processing sites and their embedded payment frames.
- Password managers and sign-in pages of identity providers.
- Health portals and government tax / ID sites.
- The Yigly web editor (it has its own checker).
- Google Docs, Sheets, Slides and Office online (not supported; the pill area shows a one-time
  "not supported here" hint with a link to the Yigly editor).
- Browser-internal pages, extension stores, and `file://` pages (the browser blocks these anyway).

The starting list is built from the Desktop's `privacy.rs` and Android's `DefaultBlocklist.kt`
patterns, turned into domains. Incognito windows: off unless the user enables the extension there
in the browser's own settings (Chrome's default).

### 7.5 User controls

- Popup: "Off on this site", "Pause Yigly" (everywhere), "Check while I type".
- Options: the list of sites turned off, with remove buttons; the built-in list; sign out.
- The pill's state always shows whether something is being checked (spinning = text is being
  sent).
- Sign-out clears tokens, kept results and the cache.

### 7.6 What the store listings must disclose

| Store item | Content |
|---|---|
| Single purpose (Chrome) | "Checks and improves the text you write in web pages (grammar, spelling, tone, translation), with support for Tibetan." |
| Data categories (Chrome and Edge forms) | **Website content** (the text you ask Yigly to check), **Personally identifiable information** (name and email of your Yigly account), **Authentication information** (sign-in tokens). Not: location, history, health, financial, user activity. |
| Certifications | Not sold; not used for anything unrelated to the single purpose; not used for creditworthiness or lending. |
| Permission justifications | `storage`: settings and sign-in. API host: to send text you ask to check. All sites: the pill appears in the text field you are writing in, on any site; text is sent only on your click or with auto-check on. |
| Privacy policy URL | The website's privacy page, updated with a "Browser extension" section saying the same as §7.1–7.4. The page must be live before submission. |
| Firefox (later) | `data_collection_permissions`: required `websiteContent`, `authenticationInfo`, `personallyIdentifyingInfo`. |
| In-product | The welcome tab states §7.1 in plain words before the first check (Chrome's "prominent disclosure" rule). |

Also update `docs/privacy/RETENTION.md` when the extension ships.

---

## 8. Tibetan

- **Rule layer: free.** The Tibetan rule engine (`backend/src/utils/tibetan/`) runs on the server
  inside `grammar.service.ts`. The extension gets its fixes and its `possibleIssues` with no extra
  work, and a new rules version reaches extension users on the next backend deploy.
- **Offsets.** The server's offsets are UTF-16 units into a trimmed, NFC-normalised copy of the
  text. Tibetan text in web pages is often not NFC (for example U+0F73). The extension ports
  Desktop's `offsets.rs` remap and tests it with the shared fixtures. A fix whose text does not
  match exactly after remapping is dropped, never guessed.
- **Word boundaries.** Tsheg and shad are word boundaries for "the word under the mouse" and for
  showing the whole word in the card; shad ends a sentence when cutting long text (ports of
  `issue.rs` and `session.rs` rules).
- **Underline position.** Taken from the bottom of the browser's own text rectangles, not from
  the font size, so stacked letters and vowel signs below the line are not struck through. Tested
  with large line heights and at least three Tibetan fonts (Noto Serif Tibetan, Microsoft
  Himalaya, Jomolhari).
- **`<textarea>` is the hard case.** The mirror element must shape Tibetan exactly as the
  textarea does (same font, size, line height, width). Covered by a fixture page with long
  Tibetan lines that wrap.
- **Font in the card.** Noto Serif Tibetan (OFL 1.1) is bundled in the package (about 730 KB on
  disk, loaded only when a card shows Tibetan, never downloaded from Google). Sizes follow
  Desktop: Tibetan text 1.35 em with line height 1.6; reasons 1.1 em. Deleted Tibetan text is
  red without a strike-through, as on the Web.
- **Typing Tibetan.** Fixes are never applied while an input method is composing.
- **Tibetan UI.** English and Tibetan from day one, reusing the Web's messages. UI language
  follows the browser, with an override in options.
- **Translate default.** Tibetan text → English; anything else → Tibetan (Desktop's rule).
- **Quota.** One Tibetan syllable counts as 3 words; the popup shows what the server reports.
- **Wylie.** Not relevant: the extension does not provide input.

---

## 9. Design

The extension follows `docs/design/COLORS.md` and copies the Desktop's pill and card.

| Element | Spec (from `Desktop/src/styles.css`) |
|---|---|
| Colours, light | bg `#fff`, text `#111418`, muted `#5f6670`, line `#e3e6ea`, soft `#f6f7f9`, primary button `#111418` with white text, removed `#d93025`, added `#1e8e3e` |
| Colours, dark | bg `#17191d`, text `#eceef1`, muted `#9aa1ab`, line `#2c3036`, soft `#1f2227`, removed `#f28b82`, added `#81c995`. In pages the overlay follows the **page's** background brightness, not only the system setting, so a dark pill does not land on a white page |
| Font | System UI stack (`Segoe UI Variable Text`, `Segoe UI`, `system-ui`, …), 14 px. Sizes in px, not rem, so the page's root font size cannot change them |
| Pill | 30 px circle, 2 px ink border, bold "Y"; spinner while checking; red count badge (max "99+"); green ✓ for 2 s; grey "!" on error |
| Card | 380 px wide, 1 px border, radius 12 (panel) / 10 (card), padding 10 × 12; chip 11 px uppercase; diff 15 px; reason 12.5 px; buttons radius 8 |
| Underlines | 2 px bar under the text, radius 1, opacity 0.9 |
| Placement | Desktop's rules (`placement.rs`): pill at the field's bottom-right; card above the pill or below if no room; word card under the word, or above near the bottom; 4 px gap; clamped to the viewport |
| Keyboard | Escape closes the card. Everything in the card reachable with Tab; buttons have labels for screen readers |
| Logo | The "YC" box mark. There is no SVG logo in the repo; the store needs 16/32/48/128 px PNGs, made from `Web/landing/public/app-icon.png` |

One inconsistency to settle (decision 7 in §17): `COLORS.md` says mistakes are `#D93025` and "no
purple", but Desktop's underlines use `#e5484d` (spelling, grammar), `#3b82f6` (punctuation, word
choice) and purple `#8e4ec6` (honorific). The Web editor uses red for correctness and blue for
clarity. The extension should match whichever is correct, and the other apps should follow in
their own PRs.

---

## 10. Backend and website changes

### 10.1 Required for v1

| Where | Change | Size |
|---|---|---|
| Backend | **None.** The worker's requests carry `Origin: chrome-extension://<id>`; the server never rejects on Origin, and the browser skips CORS for hosts in `host_permissions`. Auth is a Bearer header, there are no cookies. | – |
| Website | New page `Web/landing/src/app/extension-signin/` + a small `lib/extension-signin.ts`, modelled on `desktop-signin`. Fixed list of allowed extension IDs. Tests for state validation and the ID list. | 1 PR, about 250 lines |
| Website | Privacy page: add the "Browser extension" section. | 1 small PR |

**Do not add extension origins to `CORS_ORIGINS`.** It is not needed, Firefox's per-install
origin could not be listed exactly anyway, and widening CORS only makes a stolen token more
useful.

### 10.2 Recommended, small

| Where | Change | Why |
|---|---|---|
| Backend | Add `extension` to the `platform` values accepted by `/v1/feedback` and `/v1/events` (`analytics/event-names.ts`) | Today Desktop has to send `platform: "web"`. Without this, extension feedback is mixed with website feedback. One enum value + a test. Until it ships, the extension sends `web` with `screen: "browser_extension"`. |

### 10.3 Later, optional hardening (each its own backend PR, with staging first)

- Single-use sign-in code instead of handing over a Firebase ID token.
- Refresh-token rotation and per-device sign-out.
- A client name and version header for support and for telling clients apart in logs (it would
  not be a security control: anyone can send any header).

---

## 11. Security review points

Kept at the level of what to check; no attack detail.

| Area | Rule for this extension |
|---|---|
| Tokens | Only in the service worker and extension storage. Never in a content script, a page, a URL, or a log. |
| Page → extension messages | Web pages can send messages only through the sign-in handoff, only from the exact website origin, only with a valid unused `state`. Everything else is dropped. |
| Content script → worker messages | Named actions with validated bodies. No URLs. The worker checks the message comes from its own extension. A compromised page that controls its content script's inputs can at most ask for checks of its own text. |
| Fake clicks | Check, Accept, Accept all and sign-in act only on real user events (`isTrusted`), so a page cannot make the extension spend the user's quota or change their text. |
| Model output | Treated as untrusted: rendered as text only (never as HTML), offsets and lengths validated, the Desktop's safety filters applied before anything is shown or applied. |
| Page text as instructions | User text is data. The extension adds nothing to prompts; the backend's existing rules apply. |
| What the page can see | The overlay holds bars and a pill, no text. The card is in an extension frame the page cannot read. The page already has the user's text; it must not learn the account, the token, or the suggestions. |
| Extension pages | Strict CSP, no inline script, no remote script, no `eval`. `'wasm-unsafe-eval'` is added (2026-11-18) so the worker can run the basic check's WebAssembly (§20); it allows compiling WebAssembly from the package only, not JavaScript eval. |
| Sign-in page | The allowed extension IDs are constants; `state` is validated; the token goes in a message body after a click, never in the URL. |
| Never-check lists | Field rules and site list have unit tests; a change to either needs a test and is called out in the PR's privacy section. |
| Dependencies | Lockfile committed; `npm audit` gate as for other areas; licence stated for each new package. |
| Fingerprinting | A page can detect the extension through its web-accessible card page. Accepted for v1; Chrome's `use_dynamic_url` is evaluated in the spike. |
| Supply chain | The store package is built from a tagged commit by one documented command; Chrome's opt-in "verified uploads" signing is considered after the first release **[unverified details]**. |
| Logs | No user text in console logs in release builds. |

Every extension PR runs `/pr-check` and the security review prompt, as for any other area.

---

## 12. Testing and the PR Gate

### 12.1 Tests

| Layer | Tool | What it covers |
|---|---|---|
| Unit | Vitest | `core/`: NFC offset remap, long-text window, safety filters, fixes following edits, placement, dismissed list, undo. `policy/`: every never-check rule and the site list. `bg/`: API client with a fake fetch (401 → refresh → retry once, plan-limit errors, rate limit), token store, cache, sign-in state rules. |
| Shared fixtures | Vitest reading `shared/review-fixtures/*.json` | Same cases the Desktop rules must pass, including Tibetan. |
| Component | Vitest + jsdom | Card states (checking, fixes, clean, error, plan limit, signed out), English and Tibetan. |
| End-to-end | Playwright, bundled Chromium, headless, extension loaded, backend mocked | Fixture pages served locally, one per editor kind: plain textarea, React-controlled textarea, bare contenteditable, and small pages built with Lexical, ProseMirror, Slate, Quill and Draft.js (all MIT/BSD, dev-only). For each: pill appears, check, underline position, hover card, Accept, Accept all, Undo, typing keeps fixes, composition is respected, a password field is never read. One Tibetan page per kind. |
| Real sites | By hand, before each release | The tested list (Gmail, Outlook web, Slack, WhatsApp Web, Facebook, LinkedIn, X), with a checklist in `Extension/docs/` and screenshots in the release PR. Real sites cannot be in CI: they need accounts and change without notice. |
| Firefox (later) | `web-ext lint` + manual smoke test | Playwright cannot load Firefox extensions. |

All tests are deterministic: no real network, no real model, no production service (PR-RULES §4).

### 12.2 PR Gate changes

One PR, labelled `gate-change`, reviewed line by line by a human. Until it merges, PRs are judged
by `main`'s copy of the script, so it lands together with the empty `Extension/` skeleton.

`.github/scripts/pr-gate.sh`:

- `cmd_areas`: add `extension=false`; `Extension/*) extension=true ;;`; and
  `shared/review-fixtures/*) extension=true; desktop=true ;;` placed before the general
  `shared/*` line so Android and iOS are not rebuilt for it.
- `cmd_tests`: `check extension '^Extension/(src|entrypoints)/' '^Extension/.*(/tests?/|\.test\.|\.spec\.)|^shared/review-fixtures/' no "Add a Vitest test in Extension/ (editor behaviour: add a Playwright case)."`
- `cmd_local`: when `extension` changed: `npm ci`, `npm run typecheck`, `npm run lint`,
  `npm test`, `npm run build`, `npm run e2e`, then `cmd_audit Extension "$base"`.
- `.github/scripts/tests/`: extend the area tests for the new lines.

`.github/workflows/pr-gate.yml`:

- New output `extension` on the `changes` job.
- **One** new job `extension` on `ubuntu-latest` (Linux minutes are the cheapest), Node 22, npm
  cache, timeout 15 min: `npm ci` → typecheck → lint → unit tests → build → Playwright e2e →
  audit. Everything in one job because every job is billed at least one minute.
- Add `extension` to the `gate` job's `needs`.

Minutes budget:

| Item | Estimate |
|---|---|
| Unit + build | about 1–2 minutes |
| Playwright with cached Chromium | about 2–3 minutes |
| One ready-for-review run of an extension PR | about 4–5 minutes for this job, plus the existing scan and AI review jobs |
| 20 extension PRs, 2 runs each | about 160–200 minutes of the 2,000 a month |

The job runs only when `Extension/` or `shared/review-fixtures/` changed, and never on drafts. If
minutes get tight, the first thing to move out of CI is the Playwright step (it stays in the local
gate); that is a `gate-change` decision, not something a PR does on its own.

Also: add `Extension/` to `.github/dependabot.yml` (monthly, minor and patch, grouped), and add an
`Extension` row to PR-RULES §4.

### 12.3 Merging is not releasing, for this area

`main` deploys backend, web and Android on push. The extension is different: **merging to `main`
publishes nothing.** A store release is a manual step (§13). The exception is the website's
`/extension-signin` page and the privacy text, which deploy with the website as usual.

---

## 13. Release

### 13.1 Accounts Tashi must create

| Store | Account | Cost | Notes |
|---|---|---|---|
| Chrome Web Store | Developer account on a Google account with 2-step verification; publisher name, contact email, and the EU "trader / non-trader" declaration | One-time registration fee (USD 5 **[unverified amount]**) | Use a company Google account, not a personal one, so ownership can be shared later |
| Edge Add-ons | Microsoft Partner Center account | Free **[unverified]** | The same package as Chrome can be uploaded |
| Firefox AMO (later) | Mozilla account | Free **[unverified]** | Source code must be submitted with build instructions |
| Safari (later) | Apple Developer Program | USD 99 a year **[unverified]** | |

### 13.2 Review times

| Store | Stated time | For us |
|---|---|---|
| Chrome | "Within a few days", up to a few weeks. Slower for new developers, new extensions and broad site access | Plan for 1–3 weeks for the first submission; expect questions about the all-sites access |
| Edge | Up to 7 business days | |
| Firefox | Varies; reviewer rebuilds from source | Later |

### 13.3 What each release needs

- A version bump in `Extension/package.json` (the manifest takes it from there).
- The package built from a tagged commit with one documented command.
- Store listing: name, short and long description (English; Tibetan if the store supports the
  locale), 128 px icon, at least one 1280 × 800 screenshot, privacy policy URL, the data
  disclosure form (§7.6), permission justifications.
- The manual real-site checklist, attached to the release PR.
- First release: published to **trusted testers / unlisted** only. Public listing after a week of
  use without a blocking bug.

### 13.4 Signing and the extension ID

- The stores sign the published package. There is no keystore to manage for v1.
- The extension's ID must be stable, because the website's sign-in page lists the allowed IDs.
  Chrome and Edge store IDs are fixed once the item is created (they differ from each other). For
  local development, a `key` in the dev manifest pins a third ID. The dev key is not a secret
  that protects users, but it stays out of the repo anyway and the dev ID is accepted by the
  website only in non-production builds.
- Create the store items early (Phase 3) as empty drafts to learn the IDs.

### 13.5 Rollback

A bad release is fixed by publishing a new, higher version (Chrome also has a rollback to the
previous published version **[unverified]**). Both go through store processing, so a rollback is
hours, not seconds. That is why the first release is testers-only and why "Pause Yigly" and
per-site off exist from v1. A backend problem is rolled back on the backend as today.

### 13.6 Later automation

A manual `workflow_dispatch` workflow that builds the zip and attaches it to a GitHub release.
Uploading through store APIs needs store secrets in GitHub; not in v1.

---

## 14. Build phases

Sizes: S = 1 PR of about 150–300 lines, M = 2–3 PRs, L = 4–5 PRs. Every PR follows the rules:
branch, draft, local gate, `/pr-check`, tests, human approval.

| # | Phase | What is done at the end | Size | Depends on |
|---|---|---|---|---|
| 0 | **Spike** (throwaway branch, no merge) | Answers, with screenshots: card as extension frame vs shadow DOM (incl. Tibetan font under strict-CSP sites); underline accuracy for Tibetan in textarea and contenteditable; `execCommand` replacement on Gmail and Slack; whether `spellcheck=false` can be a skip rule. A one-page note appended to this plan | S | Approval of this plan |
| 1 | **Skeleton + gate** | `Extension/` with WXT, TypeScript, Vitest, Playwright, an empty content script and worker; PR Gate area, job and tests; dependabot entry; PR-RULES row. Needs `gate-change` | M (2 PRs: skeleton, gate) | 0 |
| 2 | **Core rules** | `core/` ported from Desktop with unit tests and `shared/review-fixtures/` | M (3 PRs: offsets + issue; window + session; placement) | 1 |
| 3 | **Sign-in + account** | Website `/extension-signin` page; worker token store, API client, refresh; popup with name, email, plan, words used, sign out; store items created as drafts for the IDs | M (3 PRs: website, worker, popup) | 1, decisions 4–5 |
| 4 | **Textarea: check end to end** | Field policy; pill; textarea adapter with mirror; underlines; card frame with Accept / Dismiss / Accept all / Undo / possible issues; plan-limit states. First version usable on real sites with plain textareas | L (4 PRs) | 2, 3 |
| 5 | **Contenteditable + tested sites** | Generic contenteditable adapter; fixture pages for the five editor libraries; site overrides and manual checklist for the tested list; kept results across focus changes | L (4 PRs) | 4 |
| 6 | **Controls + privacy + Tibetan UI** | Per-site off, pause, auto-check switch (3 s); built-in site list; options page; welcome page; English + Tibetan strings; dark pages | M (3 PRs) | 4 |
| 7 | **Rewrite, Translate, feedback** | Tabs in the card; thumbs, "Wrong suggestion?", report form; optional backend `extension` platform value | M (2–3 PRs) | 5 |
| 8 | **Release** | Privacy page section; store listings and forms; real-site checklist run; testers-only release on Chrome and Edge; then public | S + waiting for review | 6, 7, store accounts |
| 9+ | **Later** | Firefox; Humanize; side panel; right-click check; single-line inputs; Google Docs application; Safari | each S–M | 8 |

A first internal build that checks Gmail and plain forms exists after Phase 5. Phases 6 and 7 can
run in parallel with each other. Total for v1: about 16–20 PRs.

---

## 15. Things not verified

To confirm before the phase that depends on each:

| Item | Needed by |
|---|---|
| Chrome registration fee amount; Edge and AMO being free; Apple's yearly fee | Phase 8 |
| Whether a page's `frame-src` / `font-src` CSP can block an extension's own frame or font in current Chrome and Edge | Phase 0 spike |
| `execCommand('insertText')` behaviour and undo on each tested site | Phase 0 spike, Phase 5 |
| Closed vs open shadow root trade-offs; `adoptedStyleSheets` under page CSP | Phase 0 spike |
| Per-site details for Gmail, Slack, Notion, Facebook, WhatsApp Web (no primary sources found) | Phase 5 |
| Current state of Google's allow-list for Docs canvas annotation | Before promising Docs |
| Whether Mozilla's data-consent keys are now required for all extensions | Firefox phase |
| Licences of `webextension-polyfill`, CRXJS, `vite-plugin-web-extension` (none are planned dependencies) | Only if adopted |
| Chrome's rollback feature and "verified uploads" details | Phase 8 |
| LanguageTool going paid-only (press reports) | Marketing only |
| Bundle sizes of Preact vs React | Phase 1 |

---

## 16. Risks

| Risk | Likelihood | What reduces it |
|---|---|---|
| Rich editors break: wrong underline positions, the cursor jumps, a fix does not apply | High; this is where every grammar extension struggles | Overlay only, never edit the page's DOM; verify every replacement and keep the fix in the list if it failed; a tested-sites list instead of "works everywhere"; per-site off; "report this site" link |
| Chrome review is slow or pushes back on all-sites access | Medium | Minimal permissions; clear justification; welcome-tab disclosure; fallback to per-site permission requested on first use (optional host permissions) |
| Users see it as a keylogger | Medium | Click-to-check by default; fixed never-check lists; no inputs; visible checking state; plain privacy page |
| Typing lag on heavy pages | Medium | Small content script; nothing runs until a field has focus; throttled measuring; 40-underline cap; performance check in the release checklist |
| Free plan's 500 characters feels too small in a browser | Medium | Decision 6; check around the caret; clear message with the plan link |
| Rate limit (20 a minute) hit by auto-check | Low–medium | One check in flight; 3 s wait; client cap of 10 a minute |
| Ported rules drift from Desktop's | Medium over time | Shared fixtures run by both |
| Clash with another checker (Grammarly installed too) | Medium | Detect the other's markers, show a one-time hint; never fight over the same field |
| A store-published bug cannot be pulled back quickly | Low, high impact | Testers-only first; pause and per-site off; staged rollout |
| Tibetan font does not load on strict-CSP sites | Unknown until the spike | Card as extension frame; fallback to the system font stack |
| Sign-out ends sessions on other devices | Certain (existing behaviour) | Say so in the sign-out confirmation; per-device sessions later |

---

## 17. Decisions only Tashi can make

| # | Decision | Recommendation | If the other way | Status |
|---|---|---|---|---|
| 1 | Browsers in v1 | Chrome + Edge | Adding Firefox to v1 adds about one phase and manual testing | **Approved 2026-11-17** |
| 2 | Site access at install | All sites, so the pill appears in any text field | Per-site: the user must click the toolbar icon on each new site first; easier review, weaker product | **Approved 2026-11-17** |
| 3 | "Check while I type" default | Off, as on Desktop; the welcome tab offers to turn it on | On: closer to Grammarly, but sends text without a click and uses quota faster | **Approved 2026-11-17** |
| 4 | Sign-in required to use it | Yes | Free try without an account is 300 characters, 5 a day per IP: a later extra | **Approved 2026-11-17** |
| 5 | Stay signed in after the browser restarts | Yes (refresh token in extension storage, 30 days) | No: sign in again every browser session | **Approved 2026-11-17** |
| 6 | Free plan in the extension | Keep 500 characters per check and 5,000 words a day as they are | Raising it is a server-side plan change that affects every app | **Approved 2026-11-17** |
| 7 | Underline colours | Follow `COLORS.md` (red for mistakes, blue for style, no purple) and fix Desktop to match in its own PR | Copy Desktop exactly, purple honorific included | **Approved 2026-11-17** |
| 8 | Store accounts and publisher | Create a Chrome Web Store account and a Partner Center account on a company Google / Microsoft account; publisher name "Kharag Edition" | – | Open: needed before Phase 3 (stable extension IDs) |
| 9 | Name and listing languages | "Yigly Checker" — English listing, Tibetan added if the store supports the locale | – | Open: needed before Phase 8 |
| 10 | Tested-sites list for v1 | Gmail, Outlook web, Slack, WhatsApp Web, Facebook, LinkedIn, X | Add or remove sites your users actually write Tibetan on | Open: needed before Phase 5 |
| 11 | Analytics in v1 | None | With analytics: needs a consent screen and another disclosure | Open: needed before Phase 8 |
| 12 | Google Docs | Not in v1; decide after release whether to apply to Google | – | Open: after release |

Decisions 1–7 are answered, so Phase 0 can start. Decisions 8–12 keep their recommendations until
Tashi says otherwise; each is needed only by the phase named in its row.

---

## 18. Phase 0 spike results

Run on 2026-11-17 with Playwright's bundled Chromium (headless), the built extension, local fixture
pages and a mock backend. **Real sites (Gmail, Slack and the rest of the tested list) were not
tried**: they need accounts. They stay on the manual release checklist (§12.1).

| Question | Answer | What changed in the plan |
|---|---|---|
| Card as an extension frame or in shadow DOM? | **Closed shadow DOM** for v1. The card, pill and underlines share one closed shadow root created by the content script. Page CSS cannot reach it, and page scripts cannot open a closed root made from the content script's isolated world. It needs no extra messaging and is fully testable. | §5.2: the extension-frame card is no longer the default. `web_accessible_resources` is dropped from the manifest, so pages cannot detect the extension by probing its files (§11 "Fingerprinting" is closed). Revisit only if a tested site's CSS or CSP breaks the card. |
| Tibetan font in the card | System stack as on Desktop: Microsoft Himalaya, Noto Serif Tibetan, Jomolhari. Not bundled yet. | §8: the bundled font moves to Phase 6, after checking on Windows and macOS without a Tibetan font installed. |
| Tibetan underline accuracy | Underlines stay inside the field and under the right line for wrapping 24 px Tibetan in both a `<textarea>` (mirror element) and a contenteditable (`Range.getClientRects`), including non-NFC text (U+0F73). | None. A by-eye check with real fonts is on the release checklist. |
| Applying a fix in rich editors | `execCommand("insertText")` fires no `beforeinput`, so an editor with its own model can undo it. The order that works everywhere tested is: (1) `beforeinput` `insertReplacementText`, the event the browser's own spellchecker sends; (2) `execCommand("insertText")`; (3) a synthetic paste. Each step is checked one frame later. Verified with real **Lexical 0.53**, **ProseMirror 1.42** and **Quill 2.0**, a model-backed editor, a React-style controlled textarea and a bare contenteditable. | §5.4: replacement order updated; `replace()` is now asynchronous. Slate and Draft.js fixtures (they need React) are a follow-up. |
| `spellcheck="false"` as a skip rule | **Not used.** Without real sites it cannot be shown that no main editor sets it, and skipping wrongly would break the product on that site. | §7.3: removed from the never-check list. |
| 38 px minimum height | Applies to `<textarea>` only. Rich composers (Slack, WhatsApp, ProseMirror) start one line high and grow, so the rule would skip them. | §7.3 and §5.4: "fields under about 38 px" now means textareas only. |
| Finding the shadow root in tests | e2e builds (`YIGLY_E2E=1`, never a store build) use an open shadow root so Playwright can read the overlay; every other build uses a closed one. | §12.1. |

---

## 19. Phases 6 and 7: what was built

Built on 2026-11-17 and tested the same way as §18 (bundled Chromium, fixture pages, mock backend).
Real sites were not tried.

| Area | What was built | Differs from the plan |
|---|---|---|
| Settings | One `settings` object in `storage.local`: pause, sites turned off, "Check while I type" (off by default), UI language, translate-to language. Content scripts follow changes at once, without a reload. A site that is off also covers its subdomains and the iframes inside it. | – |
| Popup | "Check writing on <site>", "Pause Yigly everywhere", "Check while I type", account, Settings link. A built-in site shows "always off" and why. | The popup learns the site by asking the tab's own content script, so **no `tabs` or `activeTab` permission** was added. On a page opened before install it says to reload. |
| Options page | Language, translate-to, pause, auto-check, sites turned off (remove and add), the built-in list read-only, privacy policy, a mail link to report a site. | Sign-out stays in the popup only. |
| Tibetan UI | `src/i18n/en.ts` and `bo.ts`. The language follows the browser, with an override in options. 36 entries reused from the website; the rest are drafts **that need a native speaker's review before release**. | The feedback form (`fb.*`, `issue.*`) stays in English in Tibetan mode, as on the website, whose feedback text says not to machine-translate it. |
| Tibetan font | Noto Serif Tibetan (OFL 1.1, Tibetan block, 730 KB) bundled in `public/fonts/`. Extension pages use it through `@font-face`. | The card cannot point a CSS `url()` at the package without exposing files to pages (§18), and `@font-face` is ignored inside a shadow root. So the content script asks the worker for the font's bytes **once per page, only when a card shows Tibetan or the UI is Tibetan**, and registers them with the FontFace API under a **random family name per page**, so a page cannot replace the face by name or look for a fixed name. A page that lists `document.fonts` can still see that an extra Tibetan face was added after such a card has shown. Not checked by eye on Windows or macOS without a Tibetan font installed (release checklist). |
| Dark pages | The overlay follows the background behind the field (first solid colour up the tree, else the page's `color-scheme`), not the system setting. | A plain `<textarea>` has a white background by default, so its overlay is light even on a dark page, which matches what the user sees. |
| Rewrite | Tab in the card opened from the pill: 7 styles, 3 versions, pick one, "Use this", Copy, "3 more" (`fresh: true`). | **Works on the selected text when there is a selection**, else the whole text (Desktop always uses the whole text). The selected part is replaced and the rest kept. |
| Translate | Desktop's 6 language chips. Default: the options choice, else Tibetan text → English and other text → Tibetan. | – |
| Shared rules for both | Up to 3,000 characters, checked before sending. "Use this" is one Undo step and refuses if the text changed since the versions were made. Rewrites and translations share the checks' 10-a-minute budget. | – |
| Feedback | Thumbs (once per check), "Wrong suggestion?" on every card, "Report a problem with this check" (comment required, sends every suggestion and what happened to it). Cancelling after 👎 still sends the bare rating. Same rules as Desktop, except that **a bare rating (👍, or 👎 then Cancel) carries no text**: only the rating, the check's request id, model and provider. Desktop also sends the text; in a browser a rating is one click with no notice on screen. | Each check, rewrite and translation now sends a random `X-Request-ID`, which feedback points at. The worker sends `platform: "web"`, `screen: "browser_extension"` and `appVersion: "extension-<version>"` until the backend has an `extension` value (§10.2, still open). No anonymous id is sent. |
| Typing in the feedback form | The form is in the closed shadow root. Key and input events stop at the form, so the page's own shortcuts (bubbling listeners) do not react. A page's synthetic Escape cannot close the card or the form. | **Not isolated:** key and input events are composed, so a page listening in the capture phase sees each key and could rebuild what is typed in the form. Real isolation needs the form in an extension-origin frame, which means a `web_accessible_resources` entry that §18 chose to avoid. Accepted for v1: the form is about text the page already holds, and its notice says not to include private information. Revisit if the form grows. |

New places user text goes, all to the existing Yigly API over HTTPS and only on a click:
`POST /v1/tone/adjust` and `POST /v1/translation/translate` (the text or the selection), and
`POST /v1/feedback` (only when the user presses Send in the form: the checked text, the suggestions, and what the user typed; a bare rating sends no text). The
welcome tab says so (`welcome.sends5`). The store forms in §7.6 already list website content.

## 20. Basic check on this device (2026-11-18)

Built after the research in [`docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md`](../ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md)
(PR #246): open-source rules cannot replace the AI check, but a precise subset of them can underline
common mistakes instantly, offline and free.

- **What:** Harper 3.2.0 (Automattic, Apache-2.0) runs as WebAssembly in the service worker
  (`src/bg/basic.ts`). Only the rule groups that were right 75–100% of the time on the benchmark's
  354 English cases are shown: Grammar, Miscellaneous, Redundancy, Usage, BoundaryError. Spelling is
  left out: its dictionary flags Tibetan names, foods and places. British English.
- **Tibetan (2026-11-22):** mostly-Tibetan text (the server's own `isTibetan` test) gets the backend's
  Tibetan rule engine instead (`src/bg/tibetan.ts`): its sure fixes as corrections and its flags as
  possible issues, the rules alone with no AI. The engine is not copied: `src/bg/tibetan-engine.js`
  imports `backend/src/utils/tibetan/engine.ts`, `grammar-diff.ts` and `language.detector.ts`, and the
  bundler compiles them in (types in `tibetan-engine.d.ts`; a backend test checks they still fit). Each
  sure fix maps back to the user's text from the engine's own findings, so a long text keeps one
  underline per fix (the server's word diff gives up above about 2,000 changed characters). Other text
  with Tibetan in it is left to the full check. Harper is not loaded for Tibetan.
  Speed (Node 24 / V8, 5,000 characters of benchmark Tibetan, 141 fixes and 16 possible issues): about
  115 ms on the first run, then 52 ms median, 81 ms p90. The worker bundle grows by 279 KB (70 KB
  gzipped); the package by 1.3%. Rules a native reviewer has not checked ship too
  ([`TIBETAN-RULE-ENGINE.md`](../ai-models/TIBETAN-RULE-ENGINE.md) §5).
- **When:** 0.5 s after typing stops, in any field Yigly checks, signed in or out, whether or not
  "Check while I type" is on. It needs no account, sends nothing and uses no words from the plan.
  The first use after the worker starts loads Harper (about 1 s).
- **How it mixes with the full check:** its underlines are dashed (a full check's are solid) and its
  cards say "Basic check" and have no "Wrong?" link (the server never saw them, and they never go into
  a feedback report). Clicking the pill while only basic underlines show opens the card and runs
  the full check, whose answer replaces them. A failed full check (offline, signed out, out of
  words) keeps them. Accepting a basic fix does not count the text as checked.
- **Setting:** "Basic check on this device (English and Tibetan)", on by default, in the popup and
  options.
- **Cost:** the package grows from under 1 MB to 9.3 MB zipped (Harper's WebAssembly is 20.6 MB
  unzipped). The file is copied from `node_modules` at build time (`wxt.config.ts`), not kept in git.
- **Privacy:** no new place user text goes. The text goes from the content script to the
  extension's own service worker, as it already did for the full check, and stays in the browser.
- **Expected quality** (research run, same cases): Harper's safe groups alone were right 88% of the
  time, caught 16% of errors, and changed 1 of 32 correct texts. Spelling, word order, prepositions
  and missing words stay with the full check.
- **Not done:** the Tibetan strings (`card.basic*`, `popup.basicCheck*`) are new drafts that need a
  native speaker's review, like the other drafts in `bo.ts`. The Tibetan basic check in the web
  editor, the desktop app and the mobile keyboards (follow-ups).
