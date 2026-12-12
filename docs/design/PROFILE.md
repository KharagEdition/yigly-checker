# Settings — one design for web, Android and iOS

Mockup: [`profile-mockup.html`](profile-mockup.html) (open in a browser; "Preview as" switches plans).
Every platform follows this document. When it changes, change all three.

## Look: black and white

| Token | Light | Dark | Use |
|---|---|---|---|
| paper | `#FAFAFA` | `#141414` | page background |
| panel | `#FFFFFF` | `#1C1C1C` | cards |
| ink | `#111111` | `#F2F2F2` | text, primary buttons, selected chips, switches on, bars |
| ink-2 | `#555555` | `#B0B0B0` | secondary text |
| ink-3 | `#8A8A8A` | `#7A7A7A` | hints, captions |
| line | `#E4E4E4` | `#2E2E2E` | card borders, inputs |

- No other colours on this screen: no blue buttons, no gold, no gradients, no emoji.
- Type: headings in a serif (web: Literata; Android: `FontFamily.Serif`; iOS: `.serif` design), everything else in the system sans. Tibetan text uses Noto Serif Tibetan (web/Android) or the system Tibetan font (iOS), one step larger than Latin.
- Cards: 14 px corner radius, 1 px `line` border, 22 px padding (16 on phones). Chips and the plan badge are fully rounded.
- Primary button: `ink` fill, `paper` text. Secondary: `panel` fill, `line` border, `ink` text. The one destructive action (Delete account) is a secondary button with an `ink` border, never red.
- Switches: off = `line` track; on = `ink` track.

## Structure

Opened from the avatar (web editor top bar; Android Account tab; iOS app home). Sections, in this order:

### 1. Account
- Photo (from Google; else first initial on an `ink` circle), name, plan badge (`FREE` / `STARTER` / `PREMIUM`, outlined), email, "Signed in with Google", "Member since {Month Year}" (`/v1/user/me` → `memberSince`).
- Buttons: Sign out.

### 2. Plan & usage
Three stat cards (stacked on phones). Values from `GET /v1/user/quota` → `quota.words`.

| Plan | Card 1 | Card 2 | Card 3 | Buttons |
|---|---|---|---|---|
| Free | words left today + bar, "of 5,000 a day" | Rewrite/Translate/Write words left (`words.extras`) + bar, "of 200 a day" | "500 characters per check", "Starter: 2,000" | **Upgrade** (primary), Compare plans |
| Starter | words left this month + bar, "of 200,000 · resets {date}" | "2,000 characters per check", "Premium: 5,000" | price/renewal (when payments exist; until then hide) | Upgrade |
| Premium | "Unlimited words", "{used} used this month" | "5,000 characters per check", "Humanize: 3,000" | price/renewal (when payments exist; until then hide) | — |

Bars show what is **left** (full = nothing used). Caption under the title: "Resets daily at {local time}" (Free) or "Resets on {date}" (Starter).
Until payments exist, Upgrade/Compare open the website's pricing (`/#pricing`).

### 3. About you (optional)
One line first: "Optional. It helps us improve Tibetan checks for people like you. We never show it to anyone or sell it."
Saves each field as soon as it changes (`PUT /v1/user/profile` with just that field); show "Saving…" then "All changes saved" in the section header.

| Field | Control | API field / values |
|---|---|---|
| Age group | select | `ageGroup`: under_18, 18_24, 25_34, 35_44, 45_54, 55_plus, undisclosed |
| Gender | select | `gender`: female, male, non_binary, undisclosed |
| Country | select (searchable on phones) | `country`: ISO alpha-2 (IN, NP, BT, CN, US, CA, CH, …) |
| City or region | text | `region` (≤ 80) |
| What you do | select | `occupation`: student, teacher, monastic, writer, translator, office, other |
| Your Tibetan | single-choice chips | `tibetanLevel`: beginner, learning, fluent, native |
| What you write in Tibetan | multi-choice chips | `writesFor`: school, work, social, religious, publishing, personal |
| How did you hear about us | select | `heardFrom` (free text ≤ 80; offer: friend, school, facebook_instagram, youtube, google, play_store, app_store, other) |

Labels (English): School & study, Work, Social media, Dharma & prayers, Books & articles, Personal & letters.

### 4. Writing preferences
Saved to the account (`preferences` in the profile), so they follow the user to every device. Caption: "Saved to your account — used on web, Android and iPhone".

| Setting | Control | `preferences.` | Default |
|---|---|---|---|
| Interface language | chips English / བོད་ཡིག | `interfaceLanguage`: en, bo | device language |
| Default Rewrite style | select | `rewriteStyle`: simple, formal, standard, friendly, shorter, longer, academic, funny | simple |
| Translate to | select | `translateTo`: lower-case English name ("tibetan") | tibetan (english if the text is Tibetan) |
| Check while I type | switch | `autoCheck` | on |
| My voice (Humanize) | multi-line text, "{n} / 1,500 · at least 50 characters · Premium" | `voiceSample` (≤ 1,500) | empty |

Each app must **apply** these: open Rewrite on `rewriteStyle`, Translate on `translateTo`, respect `autoCheck`, prefill My voice.

### 5. Privacy & data
- Switches (`consent.*`):
  - "Help improve the app" — `analytics` — "Anonymous usage, like which tools are used. Never your text."
  - "Research on Tibetan writing" — `research` — "Let us use corrections you accept (without your name) to make Tibetan checks better."
  - "News and offers by email" — `marketing` — "A few emails a year. Unsubscribe any time."
- Your devices: Web / Android / iPhone (show "this device"; others "—" until the server tracks devices).
- Download my data: until the server supports it, opens an email to support@kharagedition.com with the subject filled in ("Data export request"). Say so in a one-line hint.
- Delete account:
  - Web: the button goes to the public page `/delete-account`. There the user types DELETE, signs in again (Google popup, or the password for an email account) and the account is erased at once by `DELETE /v1/user`. The page also explains what is deleted and kept, and gives email to support@kharagedition.com ("Account deletion request") as the fallback.
  - Android and iOS: until the apps call `DELETE /v1/user`, the button opens that email, and users can delete the account themselves on the web page.

## Behaviour
- Never block the screen while saving; save each change on its own and show the result in the section header. On failure: "Couldn't save — check your connection" and keep the user's value.
- Every text has English and Tibetan (`bo`) versions; Tibetan needs native review.
- Phones: one column; the section list becomes a horizontal row of tabs (web) or the sections simply stack (apps).
- Accessibility: switches are real switches (role/trait), chips announce selected state, all controls have labels.

## API summary
- `GET /v1/user/me` → `{ uid, email, name, picture, plan, tier, unlimited, memberSince, role, needsOnboarding }`
- `GET /v1/user/quota` → `{ quota: { plan, unlimited, words: { period, used, limit, remaining, maxChars, resetAt, isExceeded, extras? } } }`
- `GET /v1/user/profile` → `{ profile: { ageGroup?, gender?, country?, region?, occupation?, tibetanLevel?, writesFor?, heardFrom?, preferences?, consent } | null }`
- `PUT /v1/user/profile` with any subset, e.g. `{ "preferences": { "autoCheck": false } }` → `{ profile }` (preferences merge field by field).
