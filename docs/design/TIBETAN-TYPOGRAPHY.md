# Tibetan typography

One rule for Tibetan text in every Yigly surface that is styled with CSS: the desktop app
(`Desktop/src/styles.css`), the website (`Web/landing`) and the browser extension. Mobile apps follow
the same numbers in their own units. The aim: a Tibetan screen looks as calm as the English one, with
the same sizes, the same rhythm and nothing touching a border.

Write it as tokens (CSS custom properties) applied by `[lang="bo"]` / `:lang(bo)` and a `.bo` class,
never as Tibetan font sizes on single components.

This file merges the desktop session's rule (#344, measured on WebView2) with the website session's
(#348). Where the two differed, the choice and the reason are in **§8 Decisions**.

## 1. Font

| Token | Value |
|---|---|
| Face | **Noto Serif Tibetan** (SIL OFL 1.1), bundled as a woff2 subset of the Tibetan block, `unicode-range: U+0F00-0FFF, U+200C-200D, U+25CC` (desktop: `"Yigly Tibetan"`; website: `next/font/local`, `--font-tibetan`; extension: `"Yigly Noto Serif Tibetan"`) |
| Desktop `--font-bo` | `"Yigly Tibetan", var(--font-ui), "Microsoft Himalaya"` |
| Website stacks | `var(--font-ui), var(--font-tibetan), system-ui, sans-serif` |

- Because the face covers only Tibetan code points, Latin words, digits and punctuation inside a
  Tibetan line fall through to the UI font (Segoe UI on Windows, Geist on the web). They share the
  alphabetic baseline, so there is no baseline jump.
- **The Tibetan face goes before `system-ui`**, and **Microsoft Himalaya goes last**, never before the
  UI font. Chrome resolves `system-ui` with its own fallback list, which on Windows draws Tibetan in
  Himalaya (tiny); Himalaya also has small Latin glyphs of its own. Both bugs were live: the website
  editor's stack had no Tibetan face at all, and the extension's pages never loaded theirs.
- Extension pages: Chrome injects `body { font-family: "Segoe UI", Tahoma; font-size: 75% }`, so the
  stack must be set on `body`, not only on `:root`.
- Form controls (`button, input, select, textarea`) must say `font: inherit`; otherwise the browser
  draws them in its default font, where Tibetan falls back to a tiny face.

## 2. Size: scale 1.0, never below 14 px

Measured at 100 px (canvas `measureText`, Chromium/WebView2, 2026-11-30):

| | Ascent above baseline | Descent below |
|---|---|---|
| Segoe UI `x` (x-height) | 50 | 0 |
| Segoe UI `H` (cap height) | 70 | 0 |
| Segoe UI `g` | | 24 |
| Noto Serif Tibetan `ང མ ས` (consonant body, headline) | **68** | 0 to −8 (sits on the baseline) |
| `ཀི ཀོ` (vowel above) | 106–108 | |
| `ཀ ད ། ཀུ` (long leg / vowel below) | | 48 |
| `སྐྱ སྒྲུ` (stacks) | | 55–70 |

The Tibetan headline (0.68 em) sits level with the Latin cap height (0.70 em), and the consonant
body (≈0.6 em) is a little taller than the Latin x-height (0.5 em). At the **same px** the two
scripts already read as the same size, so the Tibetan scale is **1.0**. The old desktop value
(`size-adjust: 125%`, plus `font-size: 1.35em` on `.bo`) and the old website editor (19 px against
English 15 px) made Tibetan about a quarter too big; that was the "characters much bigger" complaint.

**One exception, a floor: Tibetan text is never smaller than 14 px.** Below that the vowel signs and
the subscribed letters turn into dots (the "small grey helper text" complaint: website hints were
12–13 px, home-page demo labels 10–11 px). So a Tibetan hint that is 12 px in English is 14 px in
Tibetan; everything 14 px and up keeps the English size.

| Website token | English | Tibetan |
|---|---|---|
| `--ui-fs-3xs`, `--ui-fs-2xs` | 10, 11 px | 14 px |
| `--ui-fs-xs` | 12 px | 14 px |
| `--ui-fs-sm` | 13 px | 14 px |
| `--ui-fs-md` / `--ui-fs-base` / `--ui-fs-lg` | 14 / 15 / 16 px | same |
| Tailwind `text-xs` | 12 px | 14 px (`text-sm` and up unchanged) |

## 3. Line height and spacing

The ink of a Tibetan line runs from 1.08 em above the baseline (vowels) to 0.70 em below (stacks):
1.78 em in all, against about 0.94 em for English.

| Desktop token | Website token | Value | Use |
|---|---|---|---|
| `--bo-line` | `--ui-lh` | `1.7` | running text, labels, paragraphs |
| `--bo-line-control` | `--ui-lh-control` | `1.45` | one-line controls: buttons, tabs, chips, inputs, selects |
| (h1–h3 rule) | `--ui-lh-heading` | `1.4` | headings (one or two lines); Tailwind `text-2xl` and up |
| | | letter-spacing `0` | everywhere in Tibetan, also where English labels use tracking; no uppercase transforms either |

On the website the Tailwind `text-*` utilities each set their own line height (1.0–1.43), which beat
the body's line height; under `[lang="bo"]` their `--text-*--line-height`, `--leading-*` and
`--tracking-*` variables are redefined to the values above.

## 4. Padding and heights

- Buttons and chips in Tibetan get **2 px more room below** than in English (desktop: padding 5 px
  top, 7 px bottom instead of 6/6), so vowels and stacks never touch the border.
- A Tibetan control is never shorter than the English one. Website: `--ui-control-min-h` 38 px and
  `--ui-chip-min-h` 34 px in Tibetan (English 34 / 28, which the English paddings already exceed).
  Desktop inputs and selects: min-height 32 px (as tall as the buttons beside them).
- A label sits `--ui-label-gap` above its field (Tibetan 8 px, English 6 px); helper text
  `--ui-hint-gap` below it (6 px / 4 px).
- Click/tap targets keep the English minimums (desktop 32 px, touch 44 px).
- Links: `text-underline-offset: var(--bo-underline-offset)` = **0.62 em**, thickness 1 px, so the
  underline runs below the stacks instead of striking through them.
- Do not fix a width on a Tibetan label. Let it wrap; check the window or column fits the longest
  Tibetan string without horizontal overflow (website editor tabs: 15 px, `--ui-tab-pad-x` 5 px).
- A checkbox beside a label that wraps sits on the label's **first line** (`align-items:
  flex-start`, with the box centred on the first line), not in the middle of three lines.
- Helper text uses the secondary ink, not the faintest grey (thin Tibetan marks fade first).

## 5. Mixed English + Tibetan

- One element, one `lang`: the UI sets `<html lang="bo">` when the app language is Tibetan; a single
  Tibetan item inside English UI gets `lang="bo"` or the `.bo` class.
- Put the tokens on the element that carries `lang`/`.bo` and let children inherit. Do not write
  `:lang(bo) { line-height: … }` on its own: `:lang()` matches every descendant and overrides
  components that need their own line-height (an icon, a badge).
- Rows that mix a Tibetan label with a Latin value align on the centre, not the baseline.

## 6. Numbers, dates and names

- **Numbers the interface writes in Tibetan mode use Tibetan digits** (༠-༩), without thousands
  commas: counts, limits, prices (`$༢.༥༠`), times, dates, sizes, and numbers written inside Tibetan
  strings. All clients do this (desktop `localNumber`, Android `NumberLocalizationTest`, website
  `src/lib/numbers.ts`, extension `src/i18n`). In the website's and extension's `t()`, a placeholder
  given as a **number** is converted; a **string** is inserted as it is.
- **Western digits stay** in: text the user typed; names with a number (Windows 10, SHA-256, 64-bit,
  A4); email addresses and URLs; version strings that identify a build (`0.1.0`, as on the desktop
  Settings line); checksums; values code reads (attributes such as `dateTime`, payloads, analytics);
  English content shown in Tibetan mode (English-only pages such as the tool pages and
  `/delete-account`, server error messages); and everything in English mode.
- **Dates** never show an English month name. Tibetan: `ཟླ་ ༡༡ ཚེས་ ༣༠` (day), `སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡`
  (month and year), `སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠` (full); times 24-hour (`༡༤:༠༥`, no AM/PM). A build
  date ("Last updated", "Updated", version lines) is the built commit's date in UTC, never the
  user's clock.
- Brand and product names stay as they are (Yigly, Windows, Google, PIN, Escape, email addresses).
  **Plan names are translated** in Tibetan: རིན་མེད། (Free), འགོ་རྩོམ། (Starter), མཐོ་རིམ། (Premium),
  ཚོགས་པ། (Enterprise), AI draft for native review.

## 7. Wording

Tibetan labels are often longer than English. When one is far longer in a tight place (a tab, a
button, a pill), shorten it while keeping the meaning, and list the change in the PR for native
review. Longer sentences in a paragraph are fine: they wrap.

## 8. Decisions where desktop (#344) and website (#348) differed

| Topic | Desktop said | Website said | Chosen | Why |
|---|---|---|---|---|
| Size | same px (1.0) | +1–2 px, min 14 px | **1.0 with a 14 px floor** | Desktop's measurement shows equal px reads equal; the floor fixes the 10–13 px hints Tashi could not read. |
| Line heights | 1.7 / 1.45 / 1.4 | 1.75 / 1.6 / 1.5 | **1.7 / 1.45 / 1.4** | Measured (ink 1.78 em); the extra room on the web was making up for the missing font. |
| Big headings | same size | ×0.9 | **same size** | Scale 1.0; line height 1.4 already keeps stacks apart. |
| Control room | padding 5/7 | min-heights 40/34 | **+2 px below; never shorter than English** | Same intent; the web keeps min-heights (38/34) because its controls use several paddings. |
| Digits | Tibetan digits | Western digits | **Tibetan digits** (rule) | Desktop and Android already did; the web and extension were converted after (done). |
| Plan names | kept ("Premium") | translated | **translated** | Tashi listed "Premium" as leftover English in Tibetan mode (2026-11-30). |

Changes the desktop needs to match (not done in #348, which only touches the website):
- Tibetan text below 14 px: `Desktop/src/styles.css` has 10–13 px text (11× 12 px, 4× 13 px and
  others); under `[lang="bo"]` / `.bo` those need 14 px.
- Plan names in `Desktop/src/lib/i18n.tsx` (Tibetan) to the translated names above.
- Dates: nothing to do; `buildDateLabel` already writes `སྤྱི་ལོ་ … ཟླ་ … ཚེས་ …` (with Tibetan digits).

## Where it is implemented

- Desktop: `Desktop/src/styles.css` (tokens in `:root`, Tibetan section at the end), pinned by
  `Desktop/src/styles.test.ts` ("Tibetan typography").
- Website: `Web/landing/src/app/typography.css` (tokens on `:root` and `[lang="bo"]`, imported by
  `globals.css`), digits in `src/lib/numbers.ts` and `t()` (`src/lib/i18n`), dates in
  `src/lib/dates.ts`; pinned by `src/app/typography.test.ts`, `src/lib/numbers.test.tsx`,
  `src/lib/dates.test.ts` and "Tibetan digits" in `src/lib/i18n/messages.test.ts`.
- Extension: `Extension/src/ui/pages.css` (stack on body, Tibetan at least 14 px), pinned by
  `tests/unit/ui/pages-css.test.ts` (paragraph line height 1.7). Digits: `num` / `localDigits` in
  `src/i18n/index.ts`, pinned by `tests/unit/i18n.test.ts` and `tests/unit/ui/version.test.tsx`.
