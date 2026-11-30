# Tibetan typography

One rule for Tibetan text in every Yigly surface that is styled with CSS: the desktop app
(`Desktop/src/styles.css`), the website (`Web/landing`) and the browser extension. Mobile apps follow
the same numbers in their own units. The aim: a Tibetan screen looks as calm as the English one, with
the same sizes, the same rhythm and nothing touching a border.

Write it as tokens (CSS custom properties) applied by `[lang="bo"]` / `:lang(bo)` and a `.bo` class,
never as Tibetan font sizes on single components.

## 1. Font

| Token | Value |
|---|---|
| Face | **Noto Serif Tibetan** (SIL OFL 1.1), bundled as a woff2 subset of the Tibetan block, declared once as `"Yigly Tibetan"` with `unicode-range: U+0F00-0FFF, U+200C-200D, U+25CC` |
| `--font-bo` | `"Yigly Tibetan", var(--font-ui), "Microsoft Himalaya"` |

- Because the face covers only Tibetan code points, Latin words, digits and punctuation inside a
  Tibetan line fall through to the UI font (Segoe UI on Windows, the site's sans on the web). They
  share the alphabetic baseline, so there is no baseline jump.
- **Microsoft Himalaya goes last**, never before the UI font: it has its own small Latin glyphs and
  turns every English word in a Tibetan line into tiny serif text.
- Form controls (`button, input, select, textarea`) must say `font: inherit`; otherwise the browser
  draws them in its default font, where Tibetan falls back to a tiny face (placeholders looked like
  this on the desktop).

## 2. Size: scale 1.0 (no size-adjust)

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
(`size-adjust: 125%`, plus `font-size: 1.35em` on `.bo`) made Tibetan about a quarter too big and was
the main reason it looked "ugly".

So: never set a different `font-size` for Tibetan. Tibetan uses the size of the element it is in.

## 3. Line height and spacing

The ink of a Tibetan line runs from 1.08 em above the baseline (vowels) to 0.70 em below (stacks):
1.78 em in all, against about 0.94 em for English.

| Token | Value | Use |
|---|---|---|
| `--bo-line` | `1.7` | running text, labels, paragraphs |
| `--bo-line-control` | `1.45` | one-line controls: buttons, tabs, inputs, selects |
| headings | `1.4` | `h1`–`h3` (one or two lines) |
| letter-spacing | `0` | everywhere in Tibetan, also where English labels use tracking (it breaks stacks apart) |

## 4. Padding and heights

- Buttons and chips in Tibetan: padding **5 px top, 7 px bottom** (English 6/6): the stacks below
  the baseline need the extra room, so vowels and stacks never touch the border.
- Inputs and selects: **min-height 32 px** (as tall as the buttons beside them).
- Click/tap targets keep the English minimums (desktop 32 px, touch 44 px); Tibetan never makes a
  control smaller.
- Links: `text-underline-offset: var(--bo-underline-offset)` = **0.62 em**, thickness 1 px, so the
  underline runs below the stacks instead of striking through them.
- Do not fix a width on a Tibetan label. Let it wrap; check the window or column fits the longest
  Tibetan string without horizontal overflow.
- A checkbox beside a label that wraps sits on the label's **first line** (`align-items:
  flex-start`, with the box centred on the first line), not in the middle of three lines.

## 5. Mixed English + Tibetan

- One element, one `lang`: the UI sets `<html lang="bo">` when the app language is Tibetan; a single
  Tibetan item inside English UI gets `lang="bo"` or the `.bo` class.
- Put the tokens on the element that carries `lang`/`.bo` and let children inherit. Do not write
  `:lang(bo) { line-height: … }` on its own: `:lang()` matches every descendant and overrides
  components that need their own line-height (an icon, a badge).
- Numbers inside a Tibetan sentence use Tibetan digits (`localNumber`), without thousands commas.
- Names stay as they are (Yigly, Windows, PIN, terminal, Escape, Premium, email addresses).

## 6. Wording

Tibetan labels are often longer than English. When one is far longer in a tight place (a tab, a
button, a pill), shorten it while keeping the meaning, and list the change in the PR for native
review. Longer sentences in a paragraph are fine: they wrap.

## Where it is implemented

- Desktop: `Desktop/src/styles.css` (tokens in `:root`, Tibetan section at the end), pinned by
  `Desktop/src/styles.test.ts` ("Tibetan typography").
- Website: see the website's own stylesheet (same tokens).
