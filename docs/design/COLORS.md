# Colors and type

One palette on every platform: Android, iOS, the keyboard, web and desktop. Approved 2026-11-04
(preview: [`colors-preview.html`](colors-preview.html), open it in a browser; also published at
https://claude.ai/artifact/Fkibn8WQjFZxm2a4cDLLeJ).

**Black, white and blue for the interface. Red and green only for writing.** Red marks a mistake,
green marks its fix, so people learn what those two colors mean.

## Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| Ink | `#111418` | `#ECEEF1` | Text, primary buttons |
| Paper | `#FFFFFF` | `#0E1013` | Screens, sheets |
| Wash | `#F6F7F9` | `#17191D` | Page ground, fields, chat bubbles |
| Line | `#E3E6EA` | `#2C3036` | Borders, dividers |
| Mute | `#5F6670` | `#9AA1AB` | Secondary text |
| Hint | `#8A9099` | `#6E757F` | Captions, placeholders |
| Blue | `#1155CC` | `#8AB4F8` | Switches, links, selected tabs, ✨, "on" states |
| Blue soft | `#E8F0FE` | `#1A2A44` | Icon tiles, selected rows |
| Red | `#D93025` | `#F28B82` | Writing: mistake underline, issue count |
| Red soft | `#FCE8E6` | `#3A2321` | Writing: wash behind a mistake |
| Green | `#1E8E3E` | `#81C995` | Writing: suggested word, "Fixed", "All good" |
| Green soft | `#E6F4EA` | `#1E3A28` | Writing: wash behind the fix |

Where they live: `Android/.../ui/theme/Theme.kt` and `BlackWhite.kt`, `iOS/Shared/Palette.swift`,
`Web/landing/src/app/globals.css` (plus the `--yg-`, `--pf-`, `--fb-` sets in the editor, profile
and feedback CSS), `Desktop/src/styles.css`.

## Rules

- Primary buttons are Ink. Blue is for switches, links, selected tabs and the ✨ button.
- "On" states (assistant on, keyboard on, a finished setup step) are blue, never green.
- Red and green appear only on text being checked, with one exception: **Delete account** is red
  (red outline and text) and asks you to type DELETE before it goes ahead. App errors ("No
  connection") use Ink or Mute with an icon.
- No purple, orange or yellow. One blue per theme.
- One sans face: system sans on Android and iOS, Geist on the web, Segoe UI on Windows. Headings
  too. Tibetan text uses Noto Serif Tibetan.

## Settings

One Settings screen on every platform: who you are at the top, then short groups of rows. Each
row opens its own page (on the web, a section of the one page):

- **Writing**: assistant in other apps (floating button, check while I type, blocked apps), the
  Yigly keyboard, writing preferences.
- **App**: language and theme, notifications (history on iOS).
- **Account**: plan, about you, privacy and data, help and feedback, sign out.

## Keyboard themes

The keyboard's own colour sets (plan item L1 in [`KEYBOARD-FEATURE-PLAN.md`](KEYBOARD-FEATURE-PLAN.md)).
Draft 2026-12-07, waiting for Tashi's look; preview:
[`keyboard-themes-preview.html`](keyboard-themes-preview.html) (open it in a browser: every theme on a
Tibetan and an English keyboard, the picker, and a contrast table worked out from the values).

Colour themes are free. "Use my photo" (L2) is Premium: the photo replaces `ground`, with a dimming
layer of `ground` at the chosen strength over it; keys keep the theme's values.

**Rules**

- Each theme has a light and a dark set. "Follow the app" (today's behaviour) picks the set: the
  app's own theme setting first, System follows the phone.
- The keyboard theme changes only the keys, the ground and the suggestion bar. The ✨ panel keeps the
  app palette above, so **mistake Red and fix Green never change**, and nothing in a theme uses them.
- The accent (return key, chosen long-press letter) is a blue in every theme, tuned for its ground:
  "one blue per theme" still holds. The keyboard ground and keys may be tinted (saffron, maroon,
  turquoise, juniper): the "no orange or yellow" rule is for the interface, and themes are the one
  place the user chooses colour.
- Contrast: key text on the key, the function key, the pressed key, the long-press popup and the
  suggestion bar is at least **4.5 : 1** (WCAG AA), and so are the bar icons and the return key's
  text. Checked with Tibetan stacks (བསྒྲུབས, ཕྱོགས, ྐྱ), whose subjoined letters are the thinnest
  strokes we draw. Lowest today: Paper dark key text, 5.3 : 1 (unchanged from today's keyboard).
- Our own colours. Never copy another keyboard's theme pictures or colour sets.

**Tokens**

| Token | Use |
|---|---|
| `ground` | Behind the keys |
| `bar` | Behind the suggestion bar (today the same as `ground`; kept apart so a photo can sit under the keys only) |
| `key` | Letter keys, the long-press popup frame |
| `keyFn` | Shift, ⌫, 123, language |
| `keyText` | Letters on every key, suggestions |
| `keySub` | Bar icons (📋 😊 ⚙), Wylie Latin in the bar |
| `pressed` | A letter key while held (a held function key shows `key`) |
| `accent` / `onAccent` | Return key, chosen long-press letter / their text |
| `popup` | Key preview and long-press strip |

Key shadow stays `#4D000000` light, `#99000000` dark in every theme.

**Light sets**

| Theme | ground = bar | key | keyFn = pressed | keyText | keySub | accent | onAccent | popup |
|---|---|---|---|---|---|---|---|---|
| Paper (today) | `#D1D4D9` | `#FFFFFF` | `#ABB0BA` | `#000000` | `#555557` | `#1155CC` | `#FFFFFF` | `#FFFFFF` |
| Night | `#C9CEE0` | `#F1F3FA` | `#A9B0CC` | `#14182B` | `#434A66` | `#1F4FB8` | `#FFFFFF` | `#F1F3FA` |
| Snow | `#DCE7EE` | `#FFFFFF` | `#B9CBD8` | `#0E1A24` | `#45596A` | `#1155CC` | `#FFFFFF` | `#FFFFFF` |
| Saffron | `#F0D49C` | `#FFF8EA` | `#DDB461` | `#2A1A05` | `#5E4313` | `#1150C0` | `#FFFFFF` | `#FFF8EA` |
| Maroon | `#E6CFCF` | `#FFF7F6` | `#C79797` | `#2B0D10` | `#62323A` | `#1155CC` | `#FFFFFF` | `#FFF7F6` |
| Turquoise | `#BFE3DF` | `#F4FBFA` | `#8CC9C2` | `#06231F` | `#2A5550` | `#1150C0` | `#FFFFFF` | `#F4FBFA` |
| Juniper | `#CFDCCB` | `#F7FAF5` | `#A6BDA0` | `#13200F` | `#3A5034` | `#1155CC` | `#FFFFFF` | `#F7FAF5` |

**Dark sets**

| Theme | ground = bar | key | keyFn = pressed | keyText | keySub | accent | onAccent | popup |
|---|---|---|---|---|---|---|---|---|
| Paper (today) | `#2B2B2D` | `#6B6B6D` | `#464648` | `#FFFFFF` | `#B0B0B0` | `#8AB4F8` | `#062E6F` | `#717174` |
| Night | `#0B1020` | `#28304C` | `#181E33` | `#E8ECF8` | `#9AA3C0` | `#8AB4F8` | `#0B1F4A` | `#323B5C` |
| Snow | `#1A2229` | `#3A4853` | `#27323B` | `#F2F7FA` | `#A9BAC6` | `#9CC2FA` | `#0B2550` | `#45545F` |
| Saffron | `#2A1C0A` | `#5A3E14` | `#3D2A0D` | `#FFF1D6` | `#D9B98A` | `#9CC2FA` | `#0B2550` | `#6A4A1A` |
| Maroon | `#2A0E12` | `#5C1F27` | `#40141A` | `#FBEDEE` | `#D7A9AE` | `#9CC2FA` | `#0B2550` | `#6B2731` |
| Turquoise | `#0C2624` | `#1E4A46` | `#143532` | `#E6F7F5` | `#9CCFC8` | `#9CC2FA` | `#0B2550` | `#285A55` |
| Juniper | `#141E13` | `#2F432C` | `#1F2D1D` | `#EEF5EC` | `#A9C2A3` | `#9CC2FA` | `#0B2550` | `#3A5236` |

Paper changes two values from the old keyboard, both for contrast: `keySub` light `#6B6B6D` →
`#555557` (bar icons were 3.5 : 1) and `popup` dark `#77777A` → `#717174` (white was 4.5 : 1 exactly).

Where they will live (L1 pull request): `KeyboardTheme` in `Android/.../keyboard/core/KeyboardTheme.kt` (with a test that
every set keeps these contrasts). iOS has no theme hook yet; see [`MOBILE-PARITY.md`](MOBILE-PARITY.md).
