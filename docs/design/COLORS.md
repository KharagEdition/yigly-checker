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
