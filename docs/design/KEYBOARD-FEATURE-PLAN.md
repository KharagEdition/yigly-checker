# Keyboard and app feature plan (from the competitor study, December 2026)

**Status:** plan only. Nothing here is built. Each item becomes its own pull request when Tashi
says to start it.

**Source:** 52 screenshots of another AI keyboard app (CleverType, Android), read on
2026-12-07 and compared with the Yigly Android code on `main`.

**How we use the study:** as a list of ideas. We do not copy their name, drawings, photos,
videos, texts, numbers or layouts. Every screen we build follows our own design pages:
[`MOBILE-DESIGN.md`](MOBILE-DESIGN.md), [`ASSISTANT.md`](ASSISTANT.md),
[`PROFILE.md`](PROFILE.md), [`COLORS.md`](COLORS.md) and
[`TIBETAN-TYPOGRAPHY.md`](TIBETAN-TYPOGRAPHY.md).

**Scope:** Android first, because that is where the keyboard is furthest along. Each item says
what iOS, the backend or the website must do too. When an item ships on Android, add its iOS gap
to [`MOBILE-PARITY.md`](MOBILE-PARITY.md).

---

## 1. Summary

| Phase | What | Why it comes here | Items |
|---|---|---|---|
| 0 | Paying for Premium inside the Android app | Store-policy risk today; everything about Premium depends on it | P0 |
| 1 | Keyboard quick wins | Small, no backend, users feel them on day one | K1–K7 |
| 2 | Help and first-run | Fewer support emails, more people finish setup | H1–H4 |
| 3 | Look | The most visible change; needs design work first | L1–L2 |
| 4 | AI features | Needs backend work and privacy statements | A1–A5 |
| 5 | Bigger bets | High value, high cost; each needs a decision first | B1–B3 |

Sizes: **S** = about a day, **M** = a few days, **L** = a week or more. They are rough guesses.

---

## 2. What Yigly has today (Android, on `main`)

| Area | Today | Where |
|---|---|---|
| Keyboard | Tibetan (standard and Wylie) and English, suggestions, autocorrect with backspace undo, double-space full stop, long-press alternates, number-row switch, key sound, haptics, key preview | `keyboard/core/`, `keyboard/ime/` |
| Size | Three heights only: Short 0.88, Normal 1.0, Tall 1.12 | `KeyboardHeight` in `keyboard/core/KeyValueStore.kt`, chips in `KeyboardSetupScreen.kt` |
| Look | Light, dark, or follow the app being typed in | `KeyboardTheme` in `KeyValueStore.kt` |
| Emoji | Emoji panel with 32 recents | `keyboard/ime/EmojiPanel.kt` |
| Clipboard | History kept on the phone only; an item is removed 1 hour after copying unless pinned; clips marked sensitive are skipped | `keyboard/core/ClipboardHistory.kt`, `keyboard/ime/ClipboardPanel.kt` |
| ✨ assistant | Review, Rewrite (9 styles, 3 results), Humanize (Premium), Translate; undo chip; plan-limit notice with Upgrade | `presentation/assistant/` |
| Personal dictionary | Add and remove words; learned English words exist in code | `DictionaryScreen.kt`, `keyboard/core/english/LearnedWords.kt` |
| Setup | Setup screen and a tutorial | `presentation/screens/setup/` |
| Help | FAQ, email, website, privacy policy, terms | `presentation/screens/profile/help/HelpSupportScreen.kt` |
| Premium | **No price page in the app.** Every Upgrade button opens the website pricing page. No Google Play Billing code. | `presentation/navigation/AppNavigation.kt` (`openPlansFrom`) |
| Voice typing | None | — |
| Floating button | Accessibility service with a consent dialog | `service/GrammarAccessibilityService.kt` |

---

## 3. Phase 0 — paying for Premium inside the app

### P0. Price page with Google Play Billing — **L**

- **Problem today:** Upgrade sends the user to our website to pay. Google Play's payments policy
  generally requires digital subscriptions sold in an Android app to use Play Billing. Linking
  out can get the app flagged in review. **Check the current policy for our countries before
  Premium is promoted in the Android app.**
- **What to add:** a price page inside the app that buys through Google Play.
- **Benefit:** removes the policy risk; one-tap purchase converts far better than a website
  visit; "Restore purchase" works after reinstall.
- **Design:**
  - Two plan cards side by side: Yearly (with the per-month price and the real saving) and
    Monthly. The selected card has the `Blue` border.
  - Three feature rows; tapping one opens a bottom sheet with 3–5 plain lines about it.
  - One plain billing line above the button: what is charged today, how often, and "Cancel any
    time in Google Play".
  - Primary button with the price in it. Terms and Privacy links under it. A **?** at the top
    right opens Subscription help (H3).
- **Words we must not use:** "Unlimited". Premium has a fair-use limit (25,000 AI words per
  5 hours, then rules-only). Say what is true: "25,000 AI words every 5 hours".
- **Not doing:** user counts or star ratings until they are real and current; countdown timers;
  a "before you go" discount shown when the user tries to leave.
- **Work:**
  - Android: Play Billing library (Apache-2.0), products in Play Console, price page, Restore
    purchase, replace `openPlansFrom` (keep the `paywall_viewed` event and its `trigger`).
  - Backend: an endpoint that verifies the purchase token with Google and sets the plan; handle
    renewals, cancellations and refunds from Google's notifications.
  - Website: keep web payments for the web app; the plan must be one plan per account wherever
    it was bought.
  - iOS: the same page with StoreKit when the iOS app is built.
- **Security and privacy:** purchase tokens are verified on the server only, never trusted from
  the app. No new user text is handled.
- **Decision needed from Tashi:** prices in ₹ and $, yearly discount, and whether there is an
  introductory price (Play supports this as an official offer).

---

## 4. Phase 1 — keyboard quick wins (no backend)

### K1. One-tap AI buttons in the suggestion bar — **M**

- **What:** two or three small icon buttons at the left of the suggestion bar (for example
  Check, Rewrite, Translate). They share the bar with the word suggestions; no second row.
- **Benefit:** the AI is one tap away while typing. Today the user must open the ✨ panel first.
  This is the single biggest "feels like an AI keyboard" change.
- **Design:** icons in `Mute`, the active one in `Blue`; 40 dp touch targets; when the field is
  empty the buttons can spread out, when words are suggested they shrink to icons only. The user
  chooses which buttons show (see A3).
- **Work:** `keyboard/ime/KeyboardView.kt` (suggestion bar), `KeyboardAssistant.kt` (open the
  panel on the right tab). Tests in the keyboard model tests.
- **Rule kept:** nothing is sent until the user taps a button. Buttons are hidden in password
  and other private fields (`keyboard/core/FieldPrivacy.kt`).

### K2. Size and fit — **S–M**

- **What:**
  - Height slider from about 80% to 130% in place of the three chips.
  - Key-text size slider.
  - A separate height for landscape.
  - "Borderless keys" switch (letters without key outlines).
- **Benefit:** people with large fingers, small phones or weak eyesight can make the keyboard
  fit. Tibetan stacks are tall, so a bigger key-text size helps Tibetan most.
- **Design:** a "Size" card in keyboard settings with a live preview strip of one key row above
  the sliders.
- **Work:** `KeyboardHeight` becomes a number (migrate the three saved values to 88, 100, 112);
  `KeyboardModel.heightScale`; `KeyboardView` row height and label size;
  `KeyboardSetupScreen.kt`. Add the new keys to `KeyValueStore`. Tests for the migration and the
  limits.
- **Depends on:** the landscape work in the open keyboard pull requests.

### K3. Clipboard choices — **S**

- **What:** let the user choose how long a clip is kept (1 hour, 1 day, until deleted) and how
  many are kept (10, 25, 50). Add "Clear all".
- **Benefit:** today 1 hour is fixed; some people want yesterday's address, others want nothing
  kept.
- **Design:** two rows and one button in keyboard settings under Clipboard.
- **Work:** `ClipboardHistory.kt` (`MAX_ITEMS`, expiry), settings rows, tests for expiry and
  the limit.
- **Privacy:** still on the phone only; sensitive clips are still skipped. Default stays 1 hour.
- **Not doing:** our own clipboard that syncs between devices.

### K4. Typing switches — **S**

- **What:** switches for things that are always on today: "Double space adds a full stop",
  "Backspace undoes autocorrect", "Capitalise the first word" (English).
- **Benefit:** fewer "the keyboard keeps changing my text" complaints.
- **Work:** `TypingEngine.kt` (read the settings), `KeyValueStore` keys, settings rows, tests
  for each switch in both positions.

### K5. "Paste what you copied" chip — **S**

- **What:** right after the user copies something, show it once as a chip in the suggestion bar;
  tap to paste.
- **Benefit:** saves a long-press; very common action.
- **Privacy rules:** never in password or private fields; never for clips marked sensitive; the
  chip shows the first few characters only; it goes away after one use or 1 minute.
- **Work:** `ClipboardHistory`, `KeyboardModel`, `FieldPrivacy`. Tests for each rule above.

### K6. Emoji skin tone — **S**

- **What:** long-press a hand or person emoji to choose a skin tone; remember the choice.
- **Work:** `EmojiPanel.kt`, one saved setting.

### K7. Undo key and voice key — **S**

- **What:**
  - An undo button in the toolbar after an AI change replaces text (the ✨ sheet already has
    `UndoChip`).
  - A microphone key that switches to the phone's own voice keyboard.
- **Benefit:** undo makes people brave enough to try AI changes. The mic key gives English
  voice typing with no cost to us. Tibetan voice typing is B1.
- **Work:** `KeyboardView.kt`, `YiglyInputMethodService.kt` (switch input method). The mic key
  is hidden when the phone has no voice keyboard.

---

## 5. Phase 2 — help and first-run

### H1. Setup questions — **M**

- **What:** three or four short questions during setup, with a progress bar and Skip:
  1. Which do you write: Tibetan, English, or both?
  2. Tibetan layout: standard or Wylie? (only if Tibetan was chosen)
  3. What do you want help with most: spelling, tone, translation? (sets the K1 buttons)
  4. Default rewrite style (sets `preferences.rewriteStyle`).
  Then one summary card: "Your keyboard is ready", listing what was set, each line with a
  Change link.
- **Benefit:** the keyboard starts in the right script and layout. Wrong layout is the first
  reason people give up on a new keyboard.
- **Honesty rule:** every question changes a real setting. No "building your profile" animation.
- **Privacy:** answers are stored as settings on the phone. Nothing new is sent.
- **Work:** `presentation/screens/setup/SetupScreen.kt`, strings in English and Tibetan.

### H2. Guides page — **S** code, **M** content

- **What:** a Guides page in Profile: one main video and four to six short ones (set up the
  keyboard, fix a sentence, change tone, translate, Tibetan Wylie typing, desktop app).
- **Benefit:** shows features people do not find alone; Tibetan-language guides do not exist
  for any other keyboard.
- **Design:** list of cards with a still image, title and length. Opens the video in the
  browser or a simple player.
- **Work:** the screen is small; the real work is recording our own videos in English and
  Tibetan and hosting them. Extends `TutorialScreen.kt`.

### H3. Subscription help — **S**

- **What:** add these questions to the FAQ, with a Contact support button at the bottom:
  what Premium includes; payment did not go through (payments are by Google Play); how to get
  the desktop app; what happens when I change from monthly to yearly; I paid but Premium is not
  on after reinstall (sign in with the same account, then Restore purchase).
- **Benefit:** answers the most common paid-user emails before they are sent.
- **Work:** `HelpSupportScreen.kt`, strings in both languages. Answers must match P0 exactly.
- **Depends on:** P0 for the billing answers.

### H4. "Get Yigly on your computer" card — **S**

- **What:** a card in Profile and on the price page with Copy link and Share. It lists Windows
  today; Mac is added only when the Mac app exists.
- **Benefit:** moves phone users to the desktop app and the browser extension.
- **Honesty rule:** say "your account, plan and personal dictionary are the same everywhere".
  Do not say settings or history sync, because they do not.

---

## 6. Phase 3 — look

### L1. Colour themes — **M–L**

- **What:** a theme picker with a small set of our own themes on top of Light and Dark, for
  example Paper (today's), Night, Snow, Saffron, Maroon, Turquoise, Juniper.
- **Benefit:** the most visible way to make the keyboard feel personal; Tibetan-inspired
  colours are something only we would make.
- **Design work needed first:** each theme is a full token set (ground, key, key text, accent,
  pressed) in light and dark, checked for contrast with Tibetan text. Add them to `COLORS.md`.
  Mistake red and fix green do not change with the theme.
- **Design:** a grid of small keyboard previews; the chosen one has the `Blue` ring. A live
  keyboard preview at the bottom.
- **Work:** `KeyboardTheme` becomes a data class of tokens; `KeyboardView` reads tokens only;
  theme picker screen. iOS uses the same token table.
- **Not doing:** copying anyone's theme pictures.

### L2. "Use my photo" background — **M**

- **What:** choose a photo from the gallery as the keyboard background, with a dimming slider.
- **Benefit:** very popular in keyboards; no content cost for us.
- **Privacy:** the photo is copied into the app's private storage and never uploaded. Use the
  system photo picker so no storage permission is needed.
- **Decision needed:** free or Premium.

---

## 7. Phase 4 — AI features

Every item here sends text to our backend, as Rewrite does today. Each pull request must state
in its privacy section what text is sent, whether it is stored, and for how long. Tibetan
prompts wait for native review before they are switched on, as agreed for the benchmark.

### A1. Reply — **M**

- **What:** a Reply tab or tile in the ✨ panel. The user selects or pastes the message they
  received, picks a mood, and gets three replies.
- **Moods:** Positive, Neutral, Decline politely, and **Respectful** for Tibetan (uses
  honorific words).
- **Benefit:** the hardest part of chatting in a second language is the first sentence of a
  reply.
- **Where the message comes from:** text the user selected or copied. **We do not read other
  apps' chats through the accessibility service** (see section 9).
- **Work:** backend `reply` module with its prompt next to `tone`, `grammar`, `humanize`;
  counts against `words.extras`; Android tab; iOS panel; design added to `ASSISTANT.md`.

### A2. More actions: Summary, Continue, Explain, Honorific — **M each**

- **Summary:** shorten a long message to a few lines.
- **Continue writing:** suggest the next sentence.
- **Explain:** explain a word or sentence simply, in the user's language.
- **Honorific (ཞེ་ས):** turn plain Tibetan into respectful Tibetan and back. No other keyboard
  has this. Needs native review of the prompt and a test set first.
- **Benefit:** more reasons to open the ✨ panel each day; the honorific converter is a reason
  to choose Yigly.
- **Work:** one backend prompt and one tile each; tests with fixed cases per action.

### A3. Choose your AI buttons — **S–M**

- **What:** a screen where the user picks and orders which actions show in the suggestion bar
  (K1) and at the top of the ✨ panel.
- **Benefit:** the keyboard fits how each person writes.
- **Work:** a saved ordered list in `KeyValueStore`; an edit screen with drag handles.
- **Depends on:** K1.

### A4. My tones and my grammar notes (Premium) — **M–L**

- **What:** the user writes a short instruction, for example "polite, short, for customers",
  and it appears as a tone in Rewrite. A second box for standing grammar notes, for example
  "British spelling".
- **Benefit:** a clear Premium reason for people who write the same kind of message daily.
- **Safety:** the backend puts its own rules above the user's instruction, limits the length,
  and treats the instruction as data. Add injection tests.
- **Privacy:** the instruction is stored with the account. State it in the privacy policy.

### A5. My assistants (Premium) — **L**

- **What:** the user creates an action with a name, an icon and an instruction, or picks one
  from our ready list (Caption, Formal Tibetan letter, Study notes, Email reply). It can be
  pinned to the bar (A3).
- **Benefit:** the Premium feature that keeps people subscribed.
- **Safety and privacy:** same as A4.
- **Naming rule:** our own names only. No action is named after another company's product.

---

## 8. Phase 5 — bigger bets

### B1. Tibetan voice typing — **L**

- **What:** speak Tibetan, get Tibetan text.
- **Benefit:** no mainstream keyboard does this well. It could be the feature Yigly is known
  for.
- **Open points:** which model (OpenPecha wav2vec2 was best in our benchmark); licence check
  for commercial use; server cost per minute; audio is sent to our server, which is new
  handling of user data and needs a privacy statement and consent.
- **Decision needed:** whether to run a small paid test first.

### B2. Introductory price — **S** after P0

- **What:** a lower price for the first one or two months, set up as an official Play offer.
- **Decision needed:** prices. No fake deadlines.

### B3. Referral — **M–L**

- **What:** invite a friend, both get Premium days.
- **Decision needed:** whether to do it at all, and the reward.

---

## 9. Decisions and things we will not do

**Decided by Tashi on 2026-12-07: build all phases.**

1. P0 in-app purchase with Play Billing: yes. Introductory price (B2): yes. Prices themselves
   are set in Play Console; the app shows whatever Play returns and hard-codes no price.
2. Free or Premium, using the plan's proposal: Light, Dark and the colour themes are free;
   "Use my photo" (L2) is Premium.
3. Reply, Summary, Explain, Continue and Honorific (A1, A2) count against the free daily AI
   words like Rewrite does; My tones and My assistants (A4, A5) are Premium.
4. Voice typing: English first, through the phone's own voice keyboard (K7). For Tibetan,
   research the open models again before building: in our 2026-11-01 benchmark OpenPecha's
   `op-wav2vec2-ft-v17` was the best Tibetan speech-to-text model (see
   `docs/ai-models/TIBETAN-SPEECH-PLAN.md`); its commercial licence must be confirmed in writing.
   Speech features are free (decided 2026-11-02).
5. Referral program (B3): yes.

**Recommended: do not build**

- **Reading the other person's messages from WhatsApp, Telegram and other apps through the
  accessibility permission.** It sends a third person's text to our server without their
  knowledge, and Google restricts what the accessibility service may be used for; a review
  problem could also put our floating button at risk. Reply (A1) works on text the user selects
  or copies.
- A second toolbar row above the keys (it makes the keyboard too tall).
- Fancy Unicode "fonts" (they break screen readers and search).
- Clipboard sync between devices.
- Fake numbers, countdowns or exit discounts on the price page.

---

## 10. Order and pull requests

One concern per pull request, each with tests and the local gate.

| # | Pull request | Phase | Size |
|---|---|---|---|
| 1 | Policy check and decision note for P0 (docs) | 0 | S |
| 2 | Backend: verify Play purchases | 0 | M |
| 3 | Android: price page with Play Billing | 0 | L |
| 4 | K4 typing switches | 1 | S |
| 5 | K3 clipboard choices | 1 | S |
| 6 | K2 size and fit | 1 | S–M |
| 7 | K1 AI buttons in the suggestion bar | 1 | M |
| 8 | K7 undo key and voice key | 1 | S |
| 9 | K5 paste chip, K6 emoji skin tone (two PRs) | 1 | S |
| 10 | H3 subscription help, H4 computer card | 2 | S |
| 11 | H1 setup questions | 2 | M |
| 12 | H2 Guides page | 2 | S + videos |
| 13 | L1 theme tokens in `COLORS.md`, then the picker | 3 | M–L |
| 14 | L2 photo background | 3 | M |
| 15 | A1 Reply (backend, then Android, then iOS) | 4 | M |
| 16 | A2 actions, one PR each; Honorific after native review | 4 | M each |
| 17 | A3 choose your buttons | 4 | S–M |
| 18 | A4 and A5 (Premium) | 4 | L |

Phases 1 and 2 do not depend on Phase 0 (except H3) and can start while the pricing decisions
are being made.
