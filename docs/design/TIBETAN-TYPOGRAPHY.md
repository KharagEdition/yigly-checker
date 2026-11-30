# Tibetan typography: one rule for every Yigly screen

Applies to the website (`Web/landing`), the desktop app (`Desktop/`) and the browser extension
(`Extension/`); Android and iOS follow the same numbers in their own units (sp / pt). Written
2026-11-30 after Tashi found the Tibetan interface "uneasy to read": cramped lines, labels touching
inputs and pills, small grey hints, and Latin text far bigger than the Tibetan next to it.

## Why Tibetan needs its own numbers

Tibetan letters stack vertically (head letter, subscripts, vowel signs above and below). A stack is
much taller than a Latin letter of the same font size, so line heights and paddings tuned for English
(1.2–1.5) make stacks touch the line above, the border of a button or the label under them. Small
sizes (11–13 px) turn the vowel signs into dots. Letter-spacing breaks the shapes.

## The rule

1. **Font.** Bundle **Noto Serif Tibetan** (SIL OFL 1.1) and put it in every font stack that can show
   Tibetan, *after* the Latin face: `<latin ui font>, "Noto Serif Tibetan", system-ui, sans-serif`. A
   character is drawn by the first font that has it, so Latin keeps the UI face and Tibetan always gets
   Noto. Never let Tibetan fall through to the system (Windows "Microsoft Himalaya" is tiny; macOS
   Kailasa is a different design).
2. **Mark the language.** The Tibetan interface sets `lang="bo"` on `<html>` (or on the app root).
   Tibetan inside an English screen (a language toggle, a demo, a document title) gets `lang="bo"` on
   its own element. All Tibetan sizing hangs off `[lang="bo"]`, as CSS custom properties (tokens), not
   one-off rules per component.
3. **Size scale.** Tibetan = English + about 1–2 px, never below **14 px**. Large headings do *not*
   grow (stacks are already tall); from 28 px up they shrink about 10 %.

   | Token | English | Tibetan | Used for |
   |---|---|---|---|
   | `--ui-fs-xs` | 12 px | 14 px | hints, captions, badges, counters |
   | `--ui-fs-sm` | 13 px | 15 px | secondary text, labels |
   | `--ui-fs-md` | 14 px | 16 px | buttons, chips, nav, menus |
   | `--ui-fs-base` | 15 px | 17 px | body text of app screens |
   | `--ui-fs-lg` | 16 px | 18 px | small headings |
   | heading 28–60 px | as designed | × 0.9 | page and section titles |

4. **Line height.** Body and paragraphs **1.75** (`--ui-lh`), single-line controls (buttons, chips,
   inputs, tabs) **1.6** (`--ui-lh-control`), headings **1.5** (`--ui-lh-heading`). English keeps 1.5 /
   1.4 / 1.25. Never `line-height: 1` on Tibetan.
5. **No letter-spacing, no uppercase transforms** on Tibetan (`letter-spacing: 0`).
6. **Room around stacks.** Padding grows with the line height, and a control is never shorter than
   its text: buttons and inputs at least **40 px** tall (`--ui-control-min-h`; English 34 px), chips
   and pills **34 px** (`--ui-chip-min-h`; English 28 px), touch targets 44 px on phones. A label sits
   **8 px** above its field (`--ui-label-gap`; English 6 px); helper text **6 px** below it.
7. **Hints stay readable.** Helper text uses the secondary ink (`--foreground-secondary`, ≥ 4.5:1), not
   the faintest grey, and is at least 14 px in Tibetan.
8. **Mixed Latin + Tibetan on one line** (brand names, numbers, emails): both faces at the same font
   size; the line height above keeps the Tibetan stacks clear; align rows with `align-items: center`
   (not `baseline`) when a row mixes a Tibetan label with a Latin value.
9. **Numbers and dates.** Western digits, as everywhere else in the apps (`5,000`, `2026`). Dates in
   Tibetan read `ཟླ་ 11 ཚེས་ 30` (day), `སྤྱི་ལོ་ 2026 ཟླ་ 11` (month and year) and
   `སྤྱི་ལོ་ 2026 ཟླ་ 11 ཚེས་ 30` (full date); never an English month name. Times stay `14:05`.

## Where it lives

- Website: `Web/landing/src/app/typography.css` (tokens, plus the Tailwind `--text-*`,
  `--leading-*` and `--tracking-*` overrides under `[lang="bo"]`), dates in
  `Web/landing/src/lib/dates.ts`. Tests: `src/app/typography.test.ts`, `src/lib/dates.test.ts`.
- Desktop: `Desktop/src/styles.css` (same token names).
- Extension: `Extension/` content card and options page (same token names).
