# Selection assist

Select some text, click the small Yigly button that appears at the end of the selection, and get a
popup that works **only on the selected text**: Fix, Rewrite, Translate, Humanize. On the website
editor, the browser extension and the Windows desktop app; Mac later; not on mobile.

It is a **Premium** feature. This document is the shared design for all clients and the server
contract. Phase 1 (this document, the server and the shared test vectors) is done; phases 2–4 can
be built in parallel from it.

- Server code: `backend/src/utils/selection-range.ts`, `backend/src/modules/grammar/`
  (`grammar.schema.ts`, `grammar.router.ts`, `grammar-v2.service.ts`),
  `backend/src/middleware/tier.middleware.ts`, `backend/src/middleware/word-quota.middleware.ts`.
- Test vectors for every client: [`shared/selection-fixtures/`](../../shared/selection-fixtures/README.md).

## 1. What the user sees

### 1.1 The button

- When the user selects text in a place Yigly works in, a small round Yigly button (24 px) appears
  just after the **end** of the selection (the end the user dragged to; below the line if there is
  no room to the right). Nothing else happens: no popup, no request, no text leaves the device.
- It appears about 300 ms after the selection stops changing (mouse button up, or the last
  Shift+arrow key), so it does not flicker while dragging.
- No button when: the selection is empty or only whitespace; it is longer than 3,000 characters
  (§5.4); the field is a password or other secret field (§5.6); Yigly is paused or off for this
  site or app.
- The button goes away when the selection collapses, the field loses focus, or the user types.
- For Free and Starter users the button carries a small crown.

### 1.2 The popup

Clicking the button opens the popup, anchored to the selection (below it; above if there is no
room). The selected text gets a soft highlight for as long as the popup is open, also when focus
moves into the popup.

Four tabs, each working on the selection only:

| Tab | What it does | Endpoint |
|---|---|---|
| **Fix** (opens first) | Grammar and spelling fixes inside the selection. One card per fix with **Accept** and **Dismiss**; **Accept all** at the top. "No mistakes in the selection" when there are none. | `POST /v1/grammar/check-v2` with `selection` (§3) |
| **Rewrite** | The 8 styles (`formal`, `simple`, `standard`, `friendly`, `longer`, `shorter`, `academic`, `funny`) as chips inside this tab; there is no separate Tone tab. Shows the versions; **Replace** puts the chosen one in place of the selection; "3 more" asks again with `fresh: true`. | `POST /v1/tone/adjust` with the selected text |
| **Translate** | Language chips as today; **Replace** or **Copy**. | `POST /v1/translation/translate` with the selected text |
| **Humanize** | Voice chips as today (`natural`, `scholar`, `storyteller`, `concise`; `custom` only where the client already has the voice-sample UI); **Replace**. | `POST /v1/humanize` with the selected text |

Rules that are the same on every client:

1. **A tab runs when it is first opened**, not before (Fix runs when the popup opens). Rewrite,
   Translate and Humanize run when a chip is clicked.
2. **Each tab keeps its result** while the popup stays on the same text. Switching tabs never
   re-asks and never loses a result.
3. **After applying** (Accept, Accept all, Replace), the popup stays open and follows the new
   text: its range becomes the text that was just written, the highlight moves to it, and the
   *other* tabs are cleared (their results were for the old text). The tab that applied shows
   "Applied" and an **Undo** button. So tabs can be chained: Fix → Accept all → Translate.
4. **Undo** in the popup puts back the text from before the last apply and restores that tab's
   result. One level per apply, kept as a stack for the life of the popup. It uses the host's own
   undo where that is reliable (TipTap's history) and otherwise writes the remembered text back
   over the range, but only if the range still holds exactly what Yigly wrote (§5.3).
5. **Closing.** By default only **✕** and **Escape** close it. A new setting, **"Close when I
   click outside"**, off by default, also closes it on a click outside the popup and the selection.
   The setting is per client (website: profile preferences; extension: `Settings` in
   `Extension/src/settings.ts`; desktop: `Settings` in `Desktop/src-tauri/src/settings.rs`); name
   it `closeSelectionPopupOnOutsideClick` / `close_selection_popup_on_outside_click`.
6. **Selecting other text** while the popup is open moves the popup to the new selection and
   clears all tabs (Fix runs again, because it is the open tab or when it is next opened). The
   popup does not close and reopen.
7. A click inside the popup never changes the host's selection (use `mousedown` +
   `preventDefault` on the web; a non-activating window on desktop).

### 1.3 Free and Starter

The button shows with a crown. Clicking it opens the popup with the four tab names visible but
disabled, and one message: **"Selection assist is part of Premium."** with a **See plans** link
(website: `/pricing`; extension and desktop: open the website's pricing page in the browser).
No request is sent. The clients know the plan from the profile they already load.

If the plan changed and the client did not know (a `403 PREMIUM_REQUIRED` from the server), show
the same view and refresh the plan.

Rewrite and Translate are open to every plan on the server and stay available in the side panel
and the extension's tools as they are today. Only the popup is Premium; for those two tabs that is
a client rule. The server enforces Premium for the ranged Fix (§3.5) and for Humanize (already).

## 2. Limits

| Limit | Value | Where |
|---|---|---|
| Selection length for the popup | 3,000 characters (after trimming) | client: no button above it; it is the tools' own maximum (`tone`, `translation`, `humanize` schemas) |
| Text sent with a ranged Fix (the context) | 5,000 characters (after trimming) | server: `text` of `/check-v2` |
| Requests | the usual per-user rate limit | server |

## 3. Server contract: a ranged grammar check

`POST /v1/grammar/check-v2` (signed in, as today).

### 3.1 Request

```json
{
  "text": "i has a apple and she dont know",
  "language": "auto",
  "selection": { "start": 2, "end": 13 }
}
```

- `text`: the whole text of the field, or a window of it (§4.1). Not trimmed by the server, as
  today. The model sees all of it, so it can judge the selection in context.
- `selection` (optional): the selected part, as **UTF-16 code-unit offsets into `text` exactly as
  sent**. Integers, `0 <= start < end <= text.length`, and at least one non-whitespace character
  between them. No other keys. **Leave the field out** for a normal check: `null` is refused.
- Invalid `selection` → `422 VALIDATION_ERROR` (for a Premium user; others get the 403 first, §3.5).

Without `selection` the endpoint behaves exactly as before (same response, same charge, every
plan). `/v1/grammar/check` (v1) has no ranged mode and ignores the field.

### 3.2 What the server does

1. Runs the same whole-text check as without a range: same cleaning, same prompt, same model,
   **same cache entry**. The range is not part of the model call. (So a second selection in the
   same text is usually answered from the cache.)
2. **Grows the range outward to whole words** (`snapSelection`). A range edge is moved while it
   sits: inside a word (letters, combining marks, digits, `'`, `’`, `-`: the same word the diff
   uses, so `don't` and `well-known` are one word); inside a Tibetan syllable (tsheg `་` and shad
   `།` are not word characters, so a syllable is a word; a subjoined letter or vowel sign is never
   cut from its stack); between a character and its combining mark or variation selector; inside
   a surrogate pair. The range never shrinks. Whitespace and punctuation at its edges stay in it.
   Multi-syllable Tibetan words are not known to this step (see 3).
3. **Keeps only the fixes that lie wholly inside the grown range** (`insideSelection`):
   - a replacement or deletion `[s, e)` is kept only when `start <= s` and `e <= end`;
   - a fix that **crosses an edge is dropped**, never cut in two: half of a reworded phrase or of
     a Tibetan word would garble the text. The user gets it by selecting a little more;
   - an **insertion** (`start_index == end_index`) is kept when its point is inside the range, or
     right before the first / right after the last selected non-whitespace character (so the
     missing full stop after the last selected word is kept; an insertion after the selection's
     trailing space belongs to the next word and is not).
   - fixes are returned in text order; one that overlaps an earlier kept fix is dropped, so the
     returned fixes can always be applied together.
   Tibetan `possibleIssues` are filtered by the same rule.
4. Builds the answer from the kept fixes only.

### 3.3 Response

The same shape as today, plus `selection`. For the request above:

```json
{
  "success": true,
  "data": {
    "original": "i has a apple and she dont know",
    "corrected": "i have an apple and she dont know",
    "isCorrect": false,
    "language": "en",
    "honorificRegister": "unknown",
    "corrections": [
      { "error_type": "spelling", "original": "has", "replacement": "have", "start_index": 2, "end_index": 5, "explanation": "Spelling correction.", "confidence": 0.9, "group_id": "has" },
      { "error_type": "spelling", "original": "a", "replacement": "an", "start_index": 6, "end_index": 7, "explanation": "Spelling correction.", "confidence": 0.9, "group_id": "a" }
    ],
    "correctionGroups": [ "…for the returned corrections only…" ],
    "possibleIssues": [],
    "suggestions": [],
    "engine": "llm+diff",
    "summary": { "total": 2, "byType": { "spelling": 2, "grammar": 0, "punctuation": 0, "honorific": 0, "word_choice": 0 } },
    "selection": { "start": 2, "end": 13, "original": "has a apple", "corrected": "have an apple" },
    "meta": { "…": "as today" }
  }
}
```

| Field | On a ranged check |
|---|---|
| `original` | The sent `text`, unchanged. Every offset in the response is a UTF-16 offset into it, and `original.slice(start_index, end_index) === correction.original`, as today. |
| `selection.start`, `selection.end` | The range **actually used** (the requested one, grown). Clients place the popup, the highlight and "Accept all" on this range, not on the one they sent. |
| `selection.original` | `original.slice(selection.start, selection.end)`. |
| `selection.corrected` | That part with every returned correction applied. **Accept all** = replace `[selection.start, selection.end)` with it. |
| `corrections`, `correctionGroups`, `possibleIssues`, `summary` | Only what is inside the range. |
| `isCorrect` | True when no correction is inside the range (the rest of the text may still have mistakes). |
| `corrected` | `original` with only the returned corrections applied. Text outside the range is exactly as sent. |
| `language`, `honorificRegister`, `engine`, `meta` | Of the whole text, as today. |

### 3.4 Words charged

A ranged check is charged the words **of the range used** (after growing), not of the context:
English words as usual, Tibetan syllables × 3. Two floors: at least 1 word, and at least **one
tenth of the whole `text`'s words** (`SELECTION_CONTEXT_SHARE`). The charge is made in
`wordsForRequest` (`word-quota.middleware.ts`) from the validated body, with the same
`snapSelection` the service uses.

Why the one-tenth floor: only Premium can make a ranged check, and Premium has no visible word
limit, so the charge only matters for the hidden daily fair-use cap, which exists to bound model
cost. The model reads the whole context on a ranged check. Charging the selection alone would let
one account spend that cap on hundreds of times more full-size model calls than normal checks
allow; with the floor it is at most ten times. A user never sees the difference.

Otherwise safe: the response gives nothing outside the range (so a one-word selection cannot be
used to get a whole text corrected cheaply); the model call is the cached whole-text call, bounded
by the 5,000-character limit and the per-user rate limit. The plan's characters-per-request limit
(none on Premium by default) is still measured on the whole `text`.

Rewrite, Translate and Humanize on a selection are charged as today: the words of the text sent,
which is the selection.

### 3.5 Premium gate

- A body that **has a `selection` field at all**, with any value (`null`, a string, a malformed
  object), is a ranged check and requires Premium: `403 PREMIUM_REQUIRED`
  ("Selection assist is available on the Premium plan."), from the existing `requirePaidTier`
  logic (`requirePaidTierWhen` in `tier.middleware.ts`). Premium = the `paid` feature tier:
  Premium (`premium`, or the old `paid`), a group that grants it, or a tester/admin role. Starter
  is not Premium. An expired temporary tier counts as the default tier.
- The gate runs **before** validation, the word charge and the model. So a malformed range cannot
  skip it, and a refused request costs nothing. The only code path to a ranged answer is a
  `selection` that passed the schema, and such a body has passed the gate.
- It fails closed: if the tier cannot be read, the user is treated as Free.
- A body without the field is not gated.

### 3.6 Errors a client must handle

| Status, code | Meaning | Popup shows |
|---|---|---|
| 403 `PREMIUM_REQUIRED` | Not Premium | The upgrade view (§1.3) |
| 422 `VALIDATION_ERROR` | Bad range or text (a client bug, or the text changed: §5.3) | "Something went wrong. Select the text again." |
| 400 `UNINTELLIGIBLE_INPUT` | The text is not readable | The existing message |
| 413 `TEXT_TOO_LONG_FOR_PLAN`, 429 `WORD_LIMIT_REACHED` | Plan limits (fair use on Premium) | The existing messages |
| 502 / 504 | Model failed or was too slow | "Try again" button in the tab |

## 4. How each client uses it

Shared client logic, the same on all three:

### 4.1 What to send for Fix

- Offsets are **UTF-16 code units into the exact string sent as `text`**. JavaScript strings
  already are. In Rust, convert from the field's own units (`Desktop/src-tauri/src/offsets.rs`
  already converts for corrections).
- If the field's text is at most 5,000 characters: send all of it and the selection's offsets.
- If it is longer: send a **window** of at most 5,000 characters that contains the whole selection
  with about equal context before and after, cut at whitespace (reuse the existing window code:
  `Extension/src/core/window.ts`, `check_window` in `Desktop/src-tauri/src/session.rs`, with the
  selection's midpoint as the caret and a check that the selection is inside). Send
  `selection.start - windowStart`, `selection.end - windowStart`; add `windowStart` back to every
  offset in the response.
- Do not trim `text` before sending. Do not send the selection alone as `text` (the model would
  lose the context; a selected sentence fragment would be "fixed" into a full sentence).
- Remember the text sent. Apply the response through the client's existing "place the server's
  fixes on the field" code (`Extension/src/core/offsets.ts`, `Desktop` `offsets.rs` / `issue.rs`,
  the website's `useReview.ts`), which already drops unsafe fixes and follows edits. Fix in the
  popup is the normal review, limited to a range; do not write a second apply path.

### 4.2 Website (`Web/landing`, the TipTap editor at `/writing`): phase 2

- **Button and popup:** a TipTap floating element positioned from
  `editor.view.coordsAtPos(selection.to)` (button) and the selection's rectangle (popup); the
  `BubbleMenu` extension or a plugin with a decoration for the highlight. Show on
  `selectionUpdate` when `!selection.empty`, debounced 300 ms; hide on `blur` unless focus went
  into the popup.
- **Offsets:** the editor already maps between document positions and the plain text it sends
  (`doc-text.ts`, `Scope` / `currentScope(editor)` in `EditorApp.tsx`; the text is
  `editor.getText({ blockSeparator: "\n\n" })`). Use that mapping for `selection`, and the
  existing highlight/apply mapping in `useReview.ts` for the answer. A selection across
  paragraphs includes the `\n\n` separators in its offsets.
- **Tabs:** reuse the logic of `ReviewPanel`, `RewritePanel`, `TranslatePanel`, `HumanizePanel`
  (they already take a `Scope` with a range). The side panels stay as they are.
- **Apply / Undo:** one ProseMirror transaction per apply; Undo = `editor.commands.undo()` if the
  last history step is Yigly's, else the remembered-text rule (§1.2 rule 4).
- **Plan:** `PanelContext.isPremium`; the upgrade view reuses the paywall pieces in
  `common.tsx` (`markPaywallTrigger`, the `PREMIUM_REQUIRED` handling there).
- **Setting:** `closeSelectionPopupOnOutsideClick` in the profile preferences
  (`ProfilePreferences`); if that needs a backend field, add it in the phase 2 PR.
  *Phase 2 as built:* the profile schema on the server is strict
  (`backend/src/modules/user/profile.schema.ts`), so the switch on the profile page is kept on the
  device for now (`Web/landing/src/lib/selection-prefs.ts`, localStorage); moving it into
  `ProfilePreferences` needs the backend field first. "See plans" goes to `/#pricing`, the site's
  pricing section (there is no `/pricing` page).
- **Code:** `Web/landing/src/components/editor/selection/` (`useSelectionAssist.ts` for the editor
  side, `state.ts` for the tab state machine, `snap.ts`, `text-map.ts`, `fix-window.ts`,
  `fix-response.ts`); the Fix apply path is `applyIssues` in `useReview.ts`, shared with Review.
  Browser harness with a local mock API: `Web/landing/e2e/selection-assist/README.md`.

### 4.3 Browser extension (`Extension/`): phase 3

- **Selection:** `adapter.getSelection()` (`Extension/src/adapters/types.ts`) gives offsets into
  `getText()` for textareas and contenteditables; `controller.ts` already listens to
  `selectionchange`. Add to the adapter a `getSelectionRects()` (textarea: the mirror-element
  technique the overlay already uses for underlines; contenteditable:
  `Range.getClientRects()`), and place the button at the last rectangle's end.
- **Overlay:** the button and popup live in the existing shadow-DOM overlay
  (`Extension/src/overlay/`). The popup reuses `Tools.tsx` (Rewrite and Translate already work on
  the selection: `runTool` in `controller.ts`) and the issue cards for Fix.
- **New in this phase:** a **Humanize** tab (the extension has none: add the `humanize` action to
  `bg/api.ts`, `bg/wire.ts`, `core/api-types.ts`), and **`PREMIUM_REQUIRED` handling** (the
  extension does not handle it today: map it to the upgrade view, for Humanize and for the ranged
  Fix). The plan comes from the profile the worker already loads (`Plan` in `api-types.ts`).
- **Fix request:** `bg/api.ts` grammar call gets an optional `selection`; the worker's response
  cache key must include the selection (or cache the ranged answer under text + range).
- **Setting:** `closeSelectionPopupOnOutsideClick: boolean` in `Settings`
  (`Extension/src/settings.ts`, default `false`, validated in `parseSettings`), with a switch in
  the options page.
- **Not in iframes the extension cannot script, not on off-sites, not when paused**: the existing
  rules of the pill apply to the button.
- Rich editors (Google Docs, Notion and similar) that the extension does not support today stay
  unsupported.

### 4.4 Windows desktop (`Desktop/`): phase 4

- **Selection:** UI Automation `TextPattern.GetSelection()` on the focused element
  (`Desktop/src-tauri/src/text_access/windows.rs` already calls it for the caret). A non-empty
  first range is the selection. Its offsets in the field's text: clone the document range, move
  its end to the selection's start and take that text's length in UTF-16 (the way `caret_offset`
  is found today), then add the selection text's length.
- **Where to draw:** `GetBoundingRectangles()` of the selection range (`range_rects` exists):
  one rectangle per visual line. The button goes at the right end of the last rectangle; the
  popup below the union, above if there is no room, kept on the same monitor
  (`placement.rs`). A selection scrolled out of view returns no rectangles: hide the button.
- **Windows:** the button is a tiny always-on-top, non-activating window like the pill; the
  popup is a non-activating window, so the host app keeps focus and its selection.
- **When to look:** on the UIA text-selection-changed event where the app raises it, and on mouse
  button up / Shift+arrow key up with a 300 ms debounce elsewhere (`mouse_button_down()` exists).
- **Apply:** the existing write paths (`WriteMethod`: UIA value, typed keystrokes, paste over the
  selection with the clipboard put back). Before writing, re-read the field and check that the
  range still holds the text the answer was made for (`same_text`); select the range, then write.
  **Undo** sends the app's own undo (Ctrl+Z) only where the write was one undo step (paste);
  otherwise it writes the remembered text back. If neither is safe, Undo is disabled with
  "Use Ctrl+Z in the app".
- **Apps without TextPattern** (no selection range): no button. Do not fall back to copying the
  selection with Ctrl+C: it would overwrite the clipboard and read text the user did not ask
  Yigly to read.
- **Setting:** `close_selection_popup_on_outside_click: bool` in `Settings` (`settings.rs`,
  `#[serde(default)]`, default `false`), with a switch in the settings window.

### 4.5 Mac: phase 5

The macOS adapter (`text_access/macos.rs`) is a stub, so this is the whole Mac port and a separate
project. Selection assist needs from it: the focused element's `AXSelectedTextRange` (offsets),
`AXBoundsForRange` (rectangles), `AXSecureTextField` detection (§5.6), and a non-activating panel
for the popup. The rest is shared with Windows.

## 5. Edge cases, the same everywhere

### 5.1 A selection that cuts a word, a Tibetan syllable or a surrogate pair

The client sends the offsets as they are (never inside a surrogate pair if it can help it, but the
server copes). The server grows the range (§3.2) and returns it. The client then **moves its
highlight and its notion of "the selection" to the returned range**; Accept all replaces the
returned range. For Rewrite, Translate and Humanize, which have no range parameter, the client
grows the selection itself before sending the text, by the same rule: port `snapSelection`
(40 lines) and test it against `shared/selection-fixtures/snap.json`. This is the only place a
client needs the rule.

A Tibetan fix that covers a multi-syllable word only half selected is dropped (§3.2 step 3); the
Fix tab then shows the fixes that are inside, or "No mistakes in the selection".

### 5.2 A selection across paragraphs

Allowed. The text sent keeps the paragraph separators the client's text model uses (`\n\n` on the
website, the field's own line breaks elsewhere) and the offsets count them. Fixes are per word,
so they apply normally. A Rewrite / Translate / Humanize result replaces the whole range as plain
text with the same separators; on the website, split it back into paragraphs on `\n\n` so block
structure survives. If the selection covers things that are not text (an image, a table cell
boundary), the website does not show the button.

### 5.3 The text changes while the popup is open

- The popup remembers the text it sent and the range. Every apply first checks that the range
  still holds exactly that text (after following edits elsewhere in the field with the existing
  follow-edits logic: `shared/review-fixtures/follow-edits.json`).
- Edits **outside** the range: the range's offsets shift; results stay valid.
- Edits **inside** the range (the user typed, or another tool changed it): all tabs are marked
  out of date ("The text changed") with a **Check again** button; nothing can be applied until
  then. Undo is cleared for anything it can no longer put back safely.
- An answer that arrives for a selection the user has since left is dropped (compare a request
  counter, as `runTool` does today).
- The field goes away (navigation, the app closes, focus moves to another field): the popup
  closes.

### 5.4 Very long selections

- Over 3,000 characters: no button. (If the client prefers a visible hint: a disabled button with
  "Select up to 3,000 characters".)
- A field longer than 5,000 characters: Fix sends a window (§4.1).

### 5.5 Text Yigly should not replace blindly

Unchanged from the normal review: fixes that fail the safety filters
(`shared/review-fixtures/safety-filters.json`) are not offered. Rewrite / Translate / Humanize
results are inserted as plain text.

### 5.6 Password and secret fields

Never read, never shown a button, on any client:

- Website: only the Yigly editor is involved.
- Extension: the existing field policy (`Extension/src/policy/`): no `input[type=password]`, no
  fields marked as one-time codes or card numbers, no off-sites.
- Windows: `is_password()` and the `Focus` secret-field rule in `text_access/mod.rs`, checked
  **before** `GetSelection()` is called, and again before writing.
- Mac: `AXSecureTextField`.

### 5.7 Privacy

Nothing is sent until the user clicks the button (the selection alone triggers nothing). Clicking
it sends the same text a normal check of that field would send, to the same endpoints. The server
stores and logs nothing new: the range is two numbers, used in memory and not logged; user text
is not logged, as before.

## 6. Phases

Each phase is one PR. Phases 2, 3 and 4 do not depend on each other.

| # | Phase | Delivers | Must test |
|---|---|---|---|
| 1 | **Server + design** (done) | This document; `selection` on `/check-v2`; the Premium gate; the word charge; `shared/selection-fixtures`; Swagger | `backend/tests/unit/selection-range.test.ts`, `grammar-v2.selection.test.ts`, `grammar.selection.route.test.ts` |
| 2 | **Website** | Button + popup in the TipTap editor; four tabs; apply / follow / Undo; the outside-click preference; the upgrade view | Unit: offsets ↔ document positions against `selection-fixtures` (including a selection across paragraphs); `snapSelection` port against `snap.json`; tab state machine (keep results, clear on apply, out-of-date on edit). Browser: select → button → Fix → Accept all → Translate → Undo; Free user sees the upgrade view and no request is sent; Escape and ✕ close, outside click only with the setting |
| 3 | **Extension** | The same in the overlay for textareas and contenteditables; the new Humanize tab; `PREMIUM_REQUIRED` handling; the setting | Unit: both fixture files; `getSelectionRects` for textarea and contenteditable; worker cache key with a range; settings parsing. E2E (the existing Playwright setup): the website flow on a textarea and a contenteditable; password field shows nothing; off-site and paused show nothing; 403 shows the upgrade view |
| 4 | **Windows** | Selection range + rectangles via UI Automation; button and popup windows; apply with re-check; Undo; the setting | Rust unit: UTF-16 offset conversion and window mapping against both fixture files; `snapSelection` port against `snap.json`; "range still holds the text" check. Manual on Notepad, Word, a Chromium text area and a password box (the list in `docs/desktop/`): button position on one-line and multi-line selections, apply, Undo, no button on the password box |
| 5 | **Mac** | The macOS text-access adapter, then selection assist on it | As phase 4, on macOS |

Every client phase also checks: no request before the button is clicked; nothing new is logged or
stored; the button never appears on a secret field.

## 7. Decisions taken here, for review

- Field name `selection: { start, end }`; response `selection: { start, end, original, corrected }`.
- Grow to whole words first, then drop what still crosses an edge (no partial fixes).
- Insertions at the edges of the selected words count as inside.
- A whitespace-only selection is a validation error; clients show no button for it.
- A ranged check charges the range's words, at least 1 and at least a tenth of the whole text's words.
- Any `selection` field, valid or not, needs Premium; `null` is not "no selection".
- The popup is Premium as a whole, but the server gates only Fix-with-range and Humanize; Rewrite
  and Translate stay open on the server because Free and Starter users use them in the side panel.
- One selection limit for all tabs: 3,000 characters.
