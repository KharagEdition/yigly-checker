# Mobile design: one look for Android and iOS

Both apps (and both keyboards) follow this page. It builds on [`COLORS.md`](COLORS.md) (palette,
approved 2026-11-04), [`PROFILE.md`](PROFILE.md) (Settings) and [`ASSISTANT.md`](ASSISTANT.md)
(the ✨ sheet / panel). What the apps do today and where they still differ:
[`MOBILE-PARITY.md`](MOBILE-PARITY.md).

**Rule of thumb:** same tokens, same words, same order of things on screen. Navigation chrome,
system sheets, pickers and permissions stay native to each platform.

If `docs/design/TIBETAN-TYPOGRAPHY.md` lands (written for desktop and web), its Tibetan rules win
over the Tibetan rows below; update this page to point at it.

## 1. Colour tokens

One palette, light / dark. Names in code differ; the values must not.

| Token (COLORS.md) | Light | Dark | Android | iOS (`Shared/Palette.swift`) | Use |
|---|---|---|---|---|---|
| Ink | `#111418` | `#ECEEF1` | `bw.ink`, `YiglyPalette.Ink` / `DarkInk` | `ink` | Text, primary buttons |
| Paper | `#FFFFFF` | `#0E1013` | `colorScheme.background`, `bw.panel` (light) | `panel` (light) | Cards, sheets |
| Wash | `#F6F7F9` | `#17191D` | `bw.paper` | `paper` | Page ground behind cards, fields |
| Line | `#E3E6EA` | `#2C3036` | `bw.line`, `outline` | `line` | Card borders, dividers |
| Mute | `#5F6670` | `#9AA1AB` | `bw.ink2` | `ink2` | Secondary text, row descriptions |
| Hint | `#8A9099` | `#6E757F` | `bw.ink3` | `ink3` | Captions, group labels, version line |
| Blue | `#1155CC` | `#8AB4F8` | `colorScheme.primary` | `blue` | Switches, links, selected tab, ✨, "on" |
| Blue soft | `#E8F0FE` | `#1A2A44` | `primaryContainer` | `blueSoft` | Selected rows, icon tiles |
| Red / Red soft | `#D93025` / `#FCE8E6` | `#F28B82` / `#3A2321` | `error` / `errorContainer` | `red` / `redSoft` | Writing mistakes only (+ Delete account) |
| Green / Green soft | `#1E8E3E` / `#E6F4EA` | `#81C995` / `#1E3A28` | `extra.success` | `green` / `greenSoft` | Writing fixes only |

Naming trap: iOS `paper` is the page ground (Wash) and `panel` is the card (Paper). Android `bw` uses
the same names as iOS. Keep them; just don't map by name.

Rules from COLORS.md that the apps must keep: primary buttons are Ink; blue only for switches, links,
selected tabs, ✨ and "on" states; red/green only on text being checked (Delete account is the one red
button); no purple/orange/yellow; no shadows on cards (1 dp/pt Line border instead).

## 2. Type

System sans on both (Roboto / SF). Headings SemiBold. Sizes in sp / pt:

| Role | Size / line | Android | iOS |
|---|---|---|---|
| Screen title (top bar) | 22 / 28 | `TopBar` (`HeadingStyle` 22) | `.navigationTitle` (native large/inline title) |
| Card heading | 20 / 26 | `HeadingStyle` | `.heading(19–20)` |
| Row title / body | 15 / 21 | `LinkRow`, `BodyStyle` | `.body` (17 native in lists, allowed) |
| Row description | 13 / 18 | `LinkRow` description | `.footnote` |
| Group label | 12, SemiBold, +0.8 tracking, UPPERCASE, Hint | `GroupLabel` | `Section` header (native uppercase grey) |
| Caption / version line | 13 / 18, Hint | `bw.ink3` | `.footnote`, `.secondary` |
| Big number (stat card) | 24, monospaced digits | `StatCard` | `StatCardView` |

**Tibetan:** one step larger than the Latin text it sits beside (×1.15), line height ≈ 2× the font
size, so stacks and vowel signs never touch. Android: `textStyleFor` / `tibetanAware` (serif →
Noto Serif Tibetan). iOS today: system Tibetan (Kailasa), `oneStepLarger` + `lineSpacing(6)`.
Target for both: **Noto Serif Tibetan** (OFL 1.1, allowed), bundled on iOS (follow-up F9 in
MOBILE-PARITY.md). Digits stay Latin in Tibetan mode (as web and desktop); dates are `YYYY-MM-DD`.
Tibetan has no case: `uppercase()` / `textCase(.uppercase)` leave it as is, which is fine.

## 3. Spacing and shape

| Token | Value | Where |
|---|---|---|
| Screen side padding | 16 | every scrolling screen |
| Gap between cards / groups | 12 | Settings, Help, Dictionary |
| Card inner padding | 16 (rows: 16 horizontal, 10 vertical, min height 52) | `LinksCard` / `LinkRow`, iOS `Card` |
| Card corner | 14 | `CardShape`, iOS `Card` |
| Button / tile / result card corner | 10 | `BwSmallShape`, iOS `WideButtonStyle`, keyboard cards |
| Input corner | 10 | `FieldShape`, iOS `AuthField`, `FieldBox` (iOS app inputs and buttons were 8; set to 10 on 2026-11-30) |
| Sheet top corners | 18 | Android `AssistantSheet`; iOS uses the system sheet |
| Chip | capsule | both |
| Key corner (keyboard) | 6 | both |
| Min touch target | 48 dp / 44 pt | both; not the keyboard's own bar, whose icons are 28 wide so the suggestions have room (owner's decision, 2026-12-12) |

## 4. Components (same name, same look)

| Component | Look | Android | iOS |
|---|---|---|---|
| Primary button | Ink fill, Paper text, SemiBold 15, corner 10, min height 44 | `PrimaryButton`, `YiglyButton` | `PrimaryButtonStyle`, `.yiglyPrimary` |
| Secondary button | Paper fill, Line border, Ink text | `SecondaryButton` | `SecondaryButtonStyle`, `.yiglySecondary` |
| Danger button | Paper fill, Red border + text (Delete account only) | `DangerButton` | `SecondaryButtonStyle(danger)` |
| Group of rows | Hint uppercase label, then a white card with Line border, rows split by Line dividers | `GroupLabel` + `LinksCard` + `LinkRow` | inset-grouped `List` `Section` |
| Switch row | title, description under it, Blue switch | `InkSwitchRow`, `SettingSwitchRow` | `Toggle` with `SettingLabel` |
| Chip | capsule; selected = Ink fill | `InkChip` | `Chip` |
| Stat card | big number, label, 6-high bar of what is left, caption | `StatCard`, `UsageBar` | `StatCardView` |
| Plan badge | outlined capsule, UPPERCASE plan name | `PlanBadge` | `PlanBadge` |
| Review card | `old → new` (red strike, green new), one-line reason, Dismiss / Accept, "Wrong suggestion?", "Add to dictionary" | `ReviewTab` issue card | `CorrectionCard` |
| Thumbs | 👍 sends, 👎 opens "What went wrong?" | `FeedbackThumbs` | `FeedbackThumbs` |
| Version line | "Version 1.60 (60) · Updated 2026-11-30", Hint, footnote | Help and feedback, last line | Settings › About, last row |

Icons: Material Symbols on Android, SF Symbols on iOS, picked to mean the same thing (Rewrite tiles:
Improve ✨/`wand.and.stars`, Formal 💼, Simple, Friendly 👋, Shorter, Longer, Academic 🎓, Funny 🙂,
Standard). The ✨ button is the one icon that must look the same: Ink square, white sparkles.

## 5. Words

One English source string per meaning, same on both apps (and the same Tibetan). When a screen
title is opened from a row, the title is the row's text ("Help and feedback", "Language and theme",
"Your dictionary"). Shared Tibetan terms: see `docs/engineering/i18n-audit-2026-11-30-mobile.md`.
Plan names (Free / Starter / Premium) stay English.

## 6. What stays native

| Area | Android | iOS | Why |
|---|---|---|---|
| App navigation | One Home screen, Settings from the avatar, system back | Tab bar (Home, History, Account, Settings) | Platform habit; content inside must match |
| Top bar | Our `TopBar` (back arrow + title) | `NavigationStack` title + back chevron | |
| Sheets | `AssistantSheet` (custom, 18 corners, drag to close) | System `.sheet` / keyboard panel | |
| Pickers, dialogs, confirmations | Material `AlertDialog` | `confirmationDialog`, `Menu`, `Picker` | |
| Theme | System / Light / Dark setting | Follows the system | iOS users expect the system switch |
| Permissions and setup | Accessibility + IME settings | Settings › Keyboards › Full Access | |
| Floating button over other apps | Yes (Accessibility) | Impossible on iOS | |
| Keyboard globe / switcher | Android IME switcher | 🌐 only when `needsInputModeSwitchKey` | |
| Keyboard key colours | Copy the stock keyboard of each platform | same | People expect their platform's keys |
