# Desktop app: UI language and links audit (2026-11-30)

Scope: the Windows desktop app (`Desktop/`, Tauri 2 + React) on `main` at `1dcc38bf`. Goal: the whole UI
in Tibetan when Tibetan is chosen and in English when English is chosen, and every link correct.
Links were checked read-only (plain GET) against the live site on 2026-11-30.

## 1. Is there a UI-language setting?

**No.** Before this change the desktop UI was English only. The only language choice was the
Translate target picker (PR #258), which picks the language to translate *into*, not the language of
the app. Tibetan appeared only in user text (`.bo` class) and in the language list's native names.

The backend profile has no interface-language field either (`backend/src/domain/profile.ts` stores
only the Translate default), and the website keeps its language in the browser's `localStorage`
(`yigly.locale`). So "follow the signed-in profile" is not possible yet; the desktop default follows
the Windows display language instead (see §5, follow-ups).

## 2. Every user-visible string, and whether it could show in Tibetan (before this change)

| Where | Strings | Tibetan before? |
|---|---|---|
| Pill (`windows/Pill.tsx`, `lib/labels.ts`) | Check, Checking, N fixes, All good, Retry, Sign in; tooltip "Click to check, drag to move." | No |
| Suggestion card (`windows/CardWindow.tsx`) | header (Checking…, N suggestions, No suggestions), tabs, Sign in prompt, Changed · Undo · Redo, Try again, "AI check unavailable — showing basic fixes.", empty states, Accept all N, 👍/👎 labels, Thanks!, Report a problem, Send 👍 / Cancel, "See all N suggestions", "Open Yigly", "Added X to your dictionary · Undo", "Thanks — we got your feedback." | No |
| One suggestion (`components/SuggestionCard.tsx`) | issue types (Spelling, Grammar, Punctuation, Honorific, Word choice), Possible issue, Basic check (+ tooltip), Add / Remove, Accept, Dismiss, Keep as is, Wrong suggestion?, Add to dictionary, "You often keep X…", Add / Not now / Never for this word | No |
| Feedback form (`components/FeedbackForm.tsx`, `lib/feedback.ts`) | titles, 6 issue chips, field labels and placeholders, both privacy notices, Couldn't send, Tell us what happened, Send/Sending…/Cancel | No |
| Tool tabs (`components/Tools.tsx`) | Review / Rewrite / Humanize / Translate, 8 tones, 4 voices, intros, Writing…, Use this, Copy, 3 more, Done. Undo is on the Review tab., Copied., Humanize, Translate | No |
| Language picker (`components/LanguagePicker.tsx`) | Search N languages…, No language found, aria labels; language names (English) | No (native names only in the list) |
| Selection button and popup (`windows/SelectionButton.tsx`, `windows/SelectionPopup.tsx`) | Fix / Rewrite / Translate / Humanize, "Selection assist is part of Premium.", See plans, The text changed. · Check again, Applied · Undo, Checking the selection…, No mistakes in the selection., intros, Replace, Copy, 3 more, Try again, Accept all N | No |
| Settings (`windows/SettingsWindow.tsx`) | tagline, 4 tabs, account lines (Signed in as, Plan, Words used…), 2 account buttons, sign-out note, sign-in text and buttons, Apps tab, General tab (5 switches, dock text, privacy note), footer links, version line | No |
| Dictionary (`SettingsWindow.tsx` `DictionarySection`, `lib/dictionary.ts`) | title, caption, Add a word, Add, Search, empty / no match, Remove X, pending note, 8 refusal sentences | No |
| Errors from the Rust core (shown in card / popup / Settings) | ~45 sentences in `lib.rs`, `popup.rs`, `assistant.rs`, `api.rs`, `auth.rs`, `text_access/` (e.g. "Nothing to undo.", "The text changed. Check again.", "Select up to 3,000 characters.", "Can't reach Yigly. Check your connection.", "Sign-in timed out. Try again.") | No |
| Errors from the server (`session.error`) | the backend's English message (WORD_LIMIT_REACHED, TEXT_TOO_LONG_FOR_PLAN, UNINTELLIGIBLE_INPUT, AI errors…) | No |
| Tray menu (`lib.rs::create_tray`) | Open Yigly, Pause Yigly, Quit Yigly; tooltip "Yigly" | No |
| Window titles (`lib.rs`) | "Yigly", "Yigly suggestions", "Yigly selection"… (not shown in the taskbar; screen readers only) | No (left as the brand name) |
| Sign-in loopback page (`auth.rs`) | "You're signed in to Yigly…" (answer to the website's POST; the website shows its own text) | No (not seen by users) |
| Notifications / toasts | none in the desktop app | — |
| Installer (NSIS, `tauri.conf.json`) | Tauri's default NSIS English pages | No (NSIS has no Tibetan language file) |

## 3. Every link the app opens, and its live target

| Link (button) | URL before | Live check | Verdict |
|---|---|---|---|
| Settings → Account → "Your account and plan on the website" (`website`) | `https://yiglychecker.kharagedition.com` (home page) | 200, but it is the marketing home page, not the account | **Wrong**: the account and plan page is `/writing/profile` (200) |
| Selection popup → "See plans" (`pricing`) | `https://yiglychecker.kharagedition.com/#pricing` | 200; `id="pricing"` present | OK |
| Card: plan limit reached (out of words / text too long for the plan) | none | — | **Missing**: the error showed with no way to upgrade (Try again was hidden) |
| Footer → "Help & feedback" (`support`) | `mailto:support@kharagedition.com?subject=Yigly%20Desktop` | — | **Wrong address**: every other app and the website use `support@yiglychecker.com` |
| Footer → "Privacy Policy" (`privacy`) | `https://kharagedition.github.io/privacy-policy/yigly-checker.html` | 200 after a redirect to `privacy.kharagedition.com/yigly-checker.html` | OK (same URL as the website and Android) |
| Footer → "Terms of Service" (`terms`) | `https://kharagedition.github.io/term-and-condition/yigly-checker.html` | 200 | OK (same as the website and Android) |
| Sign in with your browser (`config::signin_url`) | `https://yiglychecker.kharagedition.com/desktop-signin?port=…&state=…` | 200 | OK |

Not reachable from the app (checked because one might expect them): `/profile`, `/privacy`, `/terms` on
the website are 404, so the app must not link there.

## 4. Issue list

| # | Severity | Issue | Fix in this PR |
|---|---|---|---|
| D1 | High | No app-language setting; the whole UI is English only. | `lib/i18n.tsx` (English + Tibetan, typed so every English key has a Tibetan one), Settings → General → **App language** (Same as Windows / English / བོད་ཡིག), switches every window and the tray at once, no restart. |
| D2 | High | Every React string hard-coded in English (§2). | All strings go through `t()`. |
| D3 | Medium | Tray menu English only. | Tray items relabelled on every language change (`ui_language.rs`). |
| D4 | Medium | Core (Rust) error sentences English only. | The windows translate the known core sentences (`coreText`, exact text and a few patterns); unknown text shows as sent. Rust strings unchanged (keeps the diff away from the open desktop PRs). |
| D5 | Medium | Server error messages English only. | Plan-limit and sign-in codes get Tibetan text; any other server message shows as the server sent it (see follow-up F2). |
| D6 | High | "Your account and plan on the website" opens the home page. | Opens `/writing/profile`. |
| D7 | Medium | Help & feedback writes to `support@kharagedition.com`; everywhere else it is `support@yiglychecker.com`. | Fixed to `support@yiglychecker.com`. |
| D8 | Medium | Plan limit reached in the card: no upgrade link. | "See plans" button (opens `/#pricing`). |
| D9 | Low | Tibetan UI text would render in Segoe UI's fallback at 14 px (too small). | The bundled Noto Serif Tibetan is first in the UI font stack (Tibetan code points only) and scaled like the `.bo` text. |
| D10 | Low | Language chips name Tibetan and English in English in a Tibetan UI. | In Tibetan: བོད་ཡིག / དབྱིན་ཡིག. Other language names stay in English (as on the website). |
| D11 | Info | Installer pages are English (NSIS has no Tibetan). | Not fixed; would need a custom NSIS language file. |
| D12 | Info | Window titles and the loopback sign-in page are English. | Not fixed (brand name / not shown to users). |

## 5. Follow-ups for other areas

- **F1 (backend + all apps):** no interface language in the profile, so apps cannot follow the
  signed-in account. Adding `uiLanguage` to the profile would let the desktop default follow it.
- **F2 (backend):** error messages are English only. An `Accept-Language`/`lang` field on requests,
  or stable codes + `details` for every user-facing error, would let every app show them in Tibetan.
- **F3 (website):** the links the desktop opens cannot pass the app's language (the site reads only
  `localStorage`). A `?lang=bo` query parameter on the site would let the desktop open the account and
  pricing pages in Tibetan.
- **F4 (website):** the `/desktop-signin` page's Tibetan text quotes the desktop button in English
  ("Sign in with your browser"); with the desktop in Tibetan it should quote the Tibetan label
  (`ཁྱེད་ཀྱི་དྲ་བཤར་ཆས་ནས་ནང་འཛུལ།`).
- **F5 (web + Android):** the feedback strings are still English placeholders in Tibetan on both;
  this PR's Tibetan feedback text is an AI draft (below) that the same native review can settle for
  all three.

## 6. Translations that need a native speaker's review

Wording reused word for word from the website (`Web/landing/src/lib/i18n/messages/editor.ts`,
`dictionary.ts`, `profile.ts`) is listed in `BO_FROM_WEBSITE` in `Desktop/src/lib/i18n.tsx` (about 85
keys: issue types, tabs, tones, voices, Accept/Dismiss, the selection popup, dictionary refusals).
**Every other Tibetan value in `i18n.tsx` (about 200 keys) and the three tray labels in
`Desktop/src-tauri/src/ui_language.rs` were written for this change and are an AI draft that needs a
native speaker's review**, in particular:

- the feedback form (`fb.*`): no Tibetan exists yet on the web or Android to align with (F5);
- Settings (`set.*`): the long General-tab sentences (`set.autoCheck`, `set.neverReads`);
- core and server sentences (`core.*`), e.g. `core.unwritable`, `core.partial`, `core.outOfWords`;
- the pill (`pill.*`) and tray (`Yigly ཁ་ཕྱེ།`, `Yigly མཚམས་འཇོག`, `Yigly ཁ་རྒྱག`).

Counts in Tibetan sentences use Tibetan digits (`localNumber`).
