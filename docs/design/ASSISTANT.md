# Writing assistant sheet — one design for Android and iOS

The main assistant on both phones: Android's floating assistant (and the in-app editor's
assistant), and the iPhone keyboard's ✨ panel. Approved design: screen 2 of
[`mobile-board.html`](mobile-board.html). Colours and type: the black-and-white tokens in
[`PROFILE.md`](PROFILE.md) (paper, panel, ink, ink-2, ink-3, line), light and dark.

## Frame
- Bottom sheet (Android) / keyboard panel (iOS), `panel` background, 18 px top corners, a short grip bar on Android.
- **Tabs, in this order: Review · Rewrite · Reply · Humanize · Translate · More.** The row scrolls sideways when it does not fit. (iOS keyboard: "Check" may stay as the first tab's label if space is tight; same order.)
  Selected tab: `ink` text, 2 px `ink` underline; others `ink-3`. Humanize shows a small crown when the user is not Premium.
- Nothing runs when the sheet or a tab opens, except Review's grammar check (free) as today.

## Rewrite tab
- **3 × 3 grid of tiles**, icon above label, 10 px radius, 1 px `line` border, `ink-2` text.
  Order: **Improve, Formal, Simple / Friendly, Shorter, Longer / Academic, Funny, Standard.**
  - Improve = the existing grammar-based rewrite (free).
  - The others call `POST /v1/tone/adjust` with `tone` = formal | simple | friendly | shorter | longer | academic | funny | standard, `variations: 3`.
- **Selected tile:** `ink` fill, `paper` icon and label. On open, the saved `preferences.rewriteStyle` (default **Simple**) is selected but **not run**; a short hint shows instead: "Tap a style to rewrite your text."
- **Tapping a tile runs it** (also the already-selected one). While running: 3 skeleton cards.
- **Results: 3 cards**, serif text (Tibetan in the Tibetan font, larger), 10 px radius, 1 px `line` border. Tap a card to choose it; the chosen card has a 1.5 px `ink` border. The first card is chosen by default.
- **Bottom row:** left "↻ 3 more {Style} versions" (secondary button; sends `fresh: true`), right **Use** (primary `ink` button) — replaces the text (selection, or the field's text) with the chosen card.
- Results are kept per style for this text: switching back to a style shows them again without a request.
- Free plan: when `words.extras` is used up, the grid stays visible but disabled and a notice card shows: lock icon, "Free includes 200 words a day for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work.", **Upgrade**. Improve still works.

## Reply tab (A1)
For answering a message the user **received**: they select it or paste it; we never read other
apps' chats (no accessibility reading). API: `POST /v1/reply`.
- **Message card** at the top: the text to answer, editable, max 3,000 characters. Filled with the
  field's **selected** text when there is a selection; otherwise empty with a **Paste** button
  (reads the clipboard only when tapped) and the hint "Paste or select the message you got".
  Under it, one `ink-3` line: "Only this message is sent. Yigly never reads your chats."
- **Mood chips** (one row, scrolls): **Positive, Neutral, Decline politely, Respectful**. Neutral is
  selected on open. Respectful uses honorific words (ཞེ་ས།) in Tibetan.
- **"What do you want to say?"** — optional one-line field, max 300 characters ("yes, after 8").
- One primary button **Write replies**. Nothing is sent before it is tapped. While running: 3 skeleton cards.
- **Results: 3 cards**, same look and choosing as Rewrite. Bottom row: "↻ 3 more" (secondary,
  `fresh: true`) and **Use** (primary): puts the chosen reply in the field — replacing the selection
  when the message came from it, otherwise the field's text, as Rewrite's Use does. Copy on long-press.
- Results are kept per mood for this message; changing the message or the note clears them.
- Free plan: counts against `words.extras` like Rewrite; when they are used up the same lock notice
  shows and nothing is sent.
- Tibetan: until a native speaker approves the prompt the server answers 422
  `LANGUAGE_NOT_AVAILABLE`; the tab shows a notice card "Reply in Tibetan is coming soon." No retry button.

## More tab (A2)
Short actions on the field's text (the selection, or the whole text). API: `POST /v1/assist/{action}`;
which tiles show: `GET /v1/assist/capabilities` (fetched when the sheet opens, kept for the session;
on failure the optional tiles are hidden).
- **2 × 2 grid of tiles**, same look as Rewrite's: **Summary, Continue writing, Explain, Honorific (ཞེ་ས)**.
  Honorific shows only when `capabilities.honorific` is true (off until a native reviewer approves it).
  Tapping a tile runs it; nothing runs when the tab opens.
- **Summary** — one result card (a few short lines). Bottom row: Copy, **Use** (replaces the text).
- **Continue writing** — up to 3 cards with the *next* sentence only. **Use** adds the chosen one
  after the text (at the cursor where the host allows), never replaces it. "↻ 3 more" asks again (`fresh`).
- **Explain** — one card explaining the text in the app's language (`explainIn` = UI language).
  Copy only: an explanation never replaces the user's text.
- **Honorific** — a two-way toggle "Plain → Honorific" / "Honorific → Plain", one result, **Use** replaces.
- Free plan: all four count against `words.extras` like Rewrite, with the same lock notice.
- Tibetan: 422 `LANGUAGE_NOT_AVAILABLE` shows "{Action} in Tibetan is coming soon." as a notice card.
- Below the grid (Premium, A5): "My assistants" — see that section.

## My tones and My assistants (A4, A5 — Premium)
Saved with the account (`GET/PUT /v1/user/ai-preferences`), so they work on every device; managed
in Profile → "My tones & assistants". "Delete all" (`DELETE /v1/user/ai-preferences`) works on any
plan, so someone whose Premium ended can still remove what they saved. The server keeps its own rules above anything the user
writes, limits the length, and treats the text as data (never as instructions).
- **My tones** (≤10; name ≤30, instruction ≤300, e.g. "polite, short, for customers"): a "My tones"
  row of chips under Rewrite's 3 × 3 grid. Tapping one runs `POST /v1/tone/custom` and shows 3 cards
  like any tone. Not Premium: the row shows a crown and the Upgrade notice; nothing is sent.
- **Grammar notes** (≤300, e.g. "British spelling"): standing preferences the server adds to My tones
  and My assistants requests (not to the grammar check or the built-in tones yet).
- **My assistants** (≤20) in the More tab under the built-in tiles: each has a name (≤30), an icon
  from our fixed set, and either our ready instruction (`GET /v1/assist/presets`: Caption, Formal
  Tibetan letter, Study notes, Email reply, Summary, Explain) or the user's own (≤500). Tapping one
  runs `POST /v1/assist/run`: one result card, Copy and **Use** (replaces the text).
- Profile screen: list, add, edit, delete; one line under the title: "Saved with your account so
  they work on all your devices. Delete them here at any time." Not Premium: read-only with Upgrade.
- Our names only: no action is named after another company's product.

## Humanize tab (its own tab now; no longer a Rewrite tile)
- Voice chips: Natural, Scholar, Storyteller, Concise, My voice (My voice uses `preferences.voiceSample`; if it is shorter than 50 characters, the chip says so and links to Profile).
- One primary button **Humanize**; result in one card; bottom row: secondary "Try again", primary **Use**.
- Not Premium: show the chips greyed and a notice card: "Humanize is part of Premium." + **Upgrade**. No request.

## Review and Translate tabs
- Same tokens: suggestion cards with `word → fix` (fix in `ink`, bold), one-line reason, **Accept** (primary) / **Dismiss** (secondary). Underlines in text stay orange (mistake) / blue (clarity).
- Translate: from → to row (to = `preferences.translateTo`, or English when the text is Tibetan and the target is Tibetan), result card, **Use** / **Insert below** (where the host app allows) / Copy.

## Behaviour
- Never send a request just because something opened or became visible (Improve/Review excepted as today).
- Errors and limits show as a notice card in the tab, never as a toast only.
- Accessibility: tiles and cards are buttons with selected state announced; Use is disabled until a result exists.
