# Personal dictionary ("Add to dictionary"): plan

Status: **approved by the owner 2026-11-26** with the recommendations in §6, plus two points from the
owner: the list is stored in the database so every app with the same sign-in shares the same words
(§3.1), and repeated Dismiss on a word leads to an offer to add it (§3.4).

**Changed 2026-12-02 (owner):** the list size depends on the plan (Free 100, Starter 5,000, Premium
50,000), the server stores it in shards, and devices sync only what changed (§3.1, §3.5, §3.8).

## 1. Goal

A user can add their own words (names, places, terms, Tibetan words) to a personal dictionary, like
Grammarly's. A word in it is **never flagged and never replaced** by:

- the instant check on the device: Harper for English, the Tibetan rule engine for Tibetan;
- the rules-only quick check on the server (`POST /v1/grammar/quick`, and the "AI is down" rules answer);
- the AI check (`POST /v1/grammar/check-v2`).

The user can see the list and remove words in every app.

**Why now.** PR #266 adds about 5,600 Tibetan, Himalayan and Nepali names to Harper's dictionary, and had
to drop 35 that sit one letter away from a common English word (`Samye` ~ same, `Som` ~ some, `Sher` ~
her). Shipping those to everyone would hide real typos for everyone. A personal dictionary solves the
clash: the user who writes about Samye monastery adds `Samye`, and only their checks change. #266
keeps its list as it is (the 35 stay out).

## 2. What exists today (read on the open stack #256 → #280, and `main`)

| Area | Today |
|---|---|
| Any user word list | **None** in any client or the backend. Dismissed cards are remembered only in memory for the current text (extension `session.ts:366`, web `useReview.ts:348`, desktop `session.rs:188`, Android `CheckSession.kt:124`; iOS not at all). |
| Harper | Created with `importWords(himalayanWords())` in the extension (`entrypoints/background.ts:24`), web (`src/lib/basic-check/index.ts:35`) and desktop (`src/windows/Rules.tsx:20`). Android and iOS have no Harper. Spelling lints are **off** (`BASIC_KINDS`), so Harper's dictionary matters only for other lints today. |
| Tibetan rules | `shared/basic-check/tibetan.ts` (extension, web, desktop); Android runs `tibetanQuickCheck` in QuickJS (`tools/rules-bundle`, PR #274), one string in, one string out. iOS: none (the keyboard calls check-v2). |
| AI check | check-v2: zod body `text, language, selection, allowRulesFallback` (`grammar.schema.ts:20-65`), not `.strict()`. Post-filter precedent: `restrictToSelection` (`grammar-v2.service.ts:50-71`) drops corrections and rebuilds `corrected`. The AI answer cache key is **shared by all users** (`grammar.service.ts:197-210`, `utils/cache.ts`), so anything personal in the prompt would have to be in the key; this is why the words stay out of the prompt (§3.3). |
| Storage | Firestore through the backend only (client rules deny all). Profile `user_profiles/{uid}` with `PUT /v1/user/profile` (`profile.schema.ts`, `.strict()`). Sub-collections under `users/{uid}` are removed on account deletion by `recursiveDelete` (`account.service.ts:61`). |
| Settings on devices | Extension `browser.storage.local` (`src/settings.ts`), web `localStorage` + profile sync, desktop `settings.json` (`settings.rs`), Android SharedPreferences (IME is in the same process, `KeyboardAssistant.kt:57`), iOS App Group defaults (keyboard reads them only with Full Access). |
| iOS word stores | `Predict/PersonalLexicon.swift` (Tibetan syllables the user refused to have corrected) and `YiglyEnglish/LearnedWords.swift` (keyboard-only). Neither is used by grammar checking. |

## 3. Design

### 3.1 One list per account, kept on the server, cached on every device

- **Source of truth:** Firestore, a head document `users/{uid}/settings/dictionary`
  `{ format: 2, version, count, shards, log, logFrom, updatedAt }` and shard documents
  `users/{uid}/settings/dictionary/shards/{0…n-1}` `{ words: string[] }` of at most 5,000 words each
  (§3.8). Being under `users/{uid}`, all of it is **deleted with the account** by the recursive delete
  (the deletion test covers the head and a shard).
- **Every device keeps a copy** (extension storage, web `localStorage`, desktop `dictionary.json`, Android
  prefs, iOS App Group), so the instant check works offline and with no request.
- **Signed out:** the list works on that device only. On sign-in, the device's words are added to the
  account's list (a union; nothing is removed).
- **Sync** is by operations, not by overwriting the list, so two devices never undo each other:
  - `GET /v1/user/dictionary[?since=N]` → `{ full: true, words, version, count, limit }`, or with
    `since` (the version the device has) `{ full: false, changes: { add, remove }, version, count, limit }`
    (clients fetch on start, on sign-in, and when the window gets focus if the copy is older than 10
    minutes; §3.8).
  - `POST /v1/user/dictionary` with `{ add?: string[], remove?: string[], since?: number }` (each ≤ 100)
    → the same answer plus `rejected: [{ word, problem }]`. Applied in a Firestore transaction as set
    operations; adding a word that is there, or removing one that is not, does nothing. A device that is
    offline queues its operations and sends them later.
  - `limit` is the most words the user's plan allows (§3.5). Clients use it; they never have their own number.
  - Behind `authMiddleware` + `blocklistMiddleware` + `userRateLimiter` (20/min per user), zod `.strict()`.
- Not in `PUT /v1/user/profile`: that replaces `preferences` whole, and a list edited from several devices
  needs add/remove, not replace.

### 3.2 What a dictionary word is, and how it matches

One pure module, the only copy: `backend/src/utils/basic-check/dictionary.ts` (the backend builds only
`backend/`; clients import it through `shared/basic-check/dictionary.ts`, the same pattern as
`harper-lints.ts`). It has `normalizeWord`, `validateWord`, `findWords(text, words)` and
`filterAnswer(answer, words)`. A fixtures file, `shared/rule-fixtures/dictionary.json`, is the contract
for the ports that cannot run TypeScript (desktop Rust, iOS Swift); Android runs the TypeScript in its
QuickJS bundle.

**Normalise:** Unicode NFC, trim, drop a trailing tsheg (`་`) or shad.

**English (Latin script) entry:** one word, 1–40 characters: letters (with accents), digits, and `'` `’`
`-` `.` inside the word (`O'Brien`, `Thimphu-based`, `Ph.D`). No spaces in v1 (phrases later).
- Case: an all-lowercase entry matches any case (`momo` → `Momo`, `MOMO`). An entry with a capital
  matches that spelling or ALL CAPS (`Samye` → `Samye`, `SAMYE`, not `samye`), as Grammarly does.
- A possessive is part of the match: `Samye's`, `Samye’s`.
- Boundaries: no letter or digit right before or after.

**Tibetan entry:** 1–8 syllables of the Tibetan block, at most 64 characters (`བསམ་ཡས`).
- Matches on syllable boundaries: before it is the start, a tsheg, a shad, a space or a non-Tibetan
  character; after it the same, **or** a particle joined to the last syllable (`ར`, `ས`, `འི`, `འམ`,
  `འང`, `འོ`; the list the engine already uses), so `ལྷ་སར` still counts as `ལྷ་ས`.
- An entry is one script. Mixed entries are refused.

**A suggestion "touches" a dictionary word** when its span in the user's text overlaps a match **and**
its replacement does not keep that word unchanged. So a rewrite of a whole sentence that keeps `Samye`
stays; `Samye → same` goes. When one correction of a `group_id` is dropped, the whole group is dropped
(groups are applied together). Possible issues (Tibetan flags) are dropped on overlap.

### 3.3 How each check applies it

| Check | How |
|---|---|
| **Harper (English instant)** | `importWords(userWords)` after `importWords(himalayanWords())`, again when the list changes. If harper.js 3.2 cannot remove a word, a removal makes a fresh linter on next use (it is lazy already). With spelling off, this matters once Spelling is turned on; the filter below is what protects words today. |
| **Instant check answer (English + Tibetan)** | `basicCheck(linter, text, words)`: `filterAnswer` on the whole answer, after both engines, in the shared code. Every client that uses `basicCheck` gets it. Android: the QuickJS bundle takes the words as a second argument. |
| **AI check** | The client sends `dictionary: string[]` in the check-v2 body: only the words that occur in this text (`findWords`), at most 200. The server validates them and runs `filterAnswer` on the answer, which drops every suggestion that changes one of them. The words are **not** sent to the model (owner decision 2026-11-27: no extra prompt tokens, and the cache stays shared). Also on the rules fallback answer. Trade-off: when the model rewrites a sentence around a word, that whole rewrite is dropped; if this turns out to be common, a prompt line can be added later for clarity mode only. |
| **AI cache** | Unchanged: the words are not in the key. The cached answer for a text is the same for every user, and each request filters it with that user's words after it is read, so no extra AI calls. |
| **Quick check** | `POST /v1/grammar/quick` takes the same optional `dictionary` and filters. |
| **Public `/v1/try`** | No user, no dictionary. Unchanged. |

**Why the client sends the words, not the server reading the stored list on each check:** no extra
Firestore read on the hottest path, it works with the device's offline queue (a word added a second ago
already counts), and only words that are in the text leave the device with that text. The server never
needs the whole list to check. (Alternative: server reads the list, cached per user in memory; one read
per user per few minutes. More code and a stale window. Not recommended.)

**Words already on screen.** Adding a word removes every card that touches it in the current text at
once, with the same matcher (TypeScript, or the Rust/Swift port), with no new check and no words charged.

### 3.4 UI in each app

Common to all:
- **Card action "Add to dictionary"** on any card whose span is one valid entry (English word or 1–8
  Tibetan syllables), whatever its type, because names get flagged as spelling, word choice or grammar.
  The word added is the span as the user typed it (possessive dropped). A short "Added `Samye` · Undo".
- **"Your dictionary" list** in settings: search, add a word by typing, remove (×), count `n / limit` (the server's `limit`),
  and the error text when a word is refused (too long, spaces, mixed script, list full).
- Localised strings in English and Tibetan, like the rest of each app.

**Offer to add after repeated Dismiss** (owner, 2026-11-26). When the user dismisses cards on the same
word **3 times** (in 3 different texts or fields; dismissing it again in the same text does not count),
the next card on that word shows a question instead of waiting for them to find the button:
"You often keep `Samye`. Add it to your dictionary?" with **Add** / **Not now** / **Never for this word**.
- *Add* adds the word (synced to every app, §3.1).
- *Not now* resets the count, so the question comes again only after 3 more dismissals.
- *Never for this word* stops the question for that word on that device.
- Only for cards on one valid entry (§3.2); Accept never counts; "Wrong suggestion" counts as a dismissal.
- The counts live **on the device only**, not on the server: they are words the user has not chosen to
  keep, so they stay local (privacy). Each entry `{ word, count, lastTextKey, lastSeen }`; at most 300
  words, the oldest dropped first, and entries unused for 60 days are dropped. Signing out clears them.
- The logic is one pure function in the core module (`noteDismissal`, `shouldOffer`), tested with the
  fixtures, so every app asks at the same moment. Built in each client PR with the card action.

| App | Card | List | Store / sync |
|---|---|---|---|
| Extension | `src/overlay/Cards.tsx` `SuggestionCard` and `PossibleCard`; session drops matching cards (`session.ts`) | Options page `src/ui/Options.tsx`, new section | `storage.local` key `dictionary` + op queue; the service worker owns sync (`src/bg/api.ts`), so content scripts never hold tokens |
| Web editor | `ReviewPanel.tsx` card actions; `useReview.ts` filters | `/writing/profile`, under Writing preferences (`ProfilePage.tsx:241`) | `localStorage` + `src/lib/api-client.ts` |
| Desktop | `SuggestionCard.tsx` → new Tauri command `dictionary_add`; `session.rs` drops matching cards (Rust port + fixtures) | `SettingsWindow.tsx`, new section | `settings.json` + op queue in Rust; the Rules window gets the list with each request |
| Android app + keyboard | `IssueCard` (`ReviewTab.kt:219`); `CheckSession.kt` drops matching cards | App settings (`AppSettingsScreen.kt`) | SharedPreferences, shared by the IME (same process) |
| iOS app + keyboard | `AssistantPanel.swift` card; `AssistantModel` drops matching cards (Swift port in `YiglyCore`, tested on Linux) | `App/SettingsView.swift`, new screen | App Group defaults (keyboard reads with Full Access; without it the keyboard cannot check online anyway) |

### 3.5 Limits

| Limit | Value | Why |
|---|---|---|
| Words per account | **By plan (owner, 2026-12-02): Free 100, Starter 5,000, Premium 50,000** | Was 1,000 on every plan. Plans as named in `backend/src/domain/plans.ts`; Premium is the plan with unlimited words. `DICTIONARY_WORDS_BY_PLAN` in the core module, `dictionaryWordLimit(plan)` in `domain/plans.ts`. Roles that get Premium (tester, admin, owner) get 50,000; a group whose `tier` is higher than the member's gives that plan's number; group `limits` and per-user overrides (word quotas) do not change it. 50,000 is also the most a device copy holds. Before the server has said (and signed out) a device uses Free's 100. |
| After a downgrade | Every word is kept | A list over the new limit is not cut. Adds are refused (`list_full`) until removals bring it under the limit; removes always work. The count shows e.g. `120 / 100`. |
| Word length | English 40 characters; Tibetan 8 syllables / 64 characters | Longer is a phrase, not a word. |
| Words sent with one check | 200 (only those in the text) | A 5,000-character text has fewer distinct words than that in practice; bounds the filter's work. |
| One sync call | 100 adds + 100 removes | Bounds a request; first sign-in with a bigger local list sends in batches. |
| Rate | `userRateLimiter`, 20/min per user | Same as other user writes. |

A word is checked the same way on the device and on the server (one module), so a word the app accepts
is never refused by the server.

### 3.6 Security

- Only the signed-in user can read or change their list (uid from the token; no uid in the URL).
- The words never go into the AI prompt, so they cannot carry instructions to the model. They are
  limited to letters, digits and a few marks (§3.2), at most 200 × 64 characters. The filter does not
  depend on the model.
- No new Firestore client rule (clients have no direct access); the rules test stays as it is.
- Tests cover: someone else's list is unreachable, oversize and invalid words are refused, the prompt and the
  cache key are the same with and without words.

### 3.7 Privacy (for each PR's privacy section)

The words are **user data**, and can be personal data (people's names). State in every PR that touches it:

- **Stored:** in Firestore under the user's account, and on each of the user's signed-in devices. Until
  the user removes a word or deletes the account; account deletion removes it (`users/{uid}` recursive
  delete). A new row in `docs/privacy/RETENTION.md`.
- **Sent:** to our backend to sync; with a check, only the dictionary words that occur in the text being
  checked, to our backend only, as part of the same request as that text. They are **not** sent to the
  AI provider.
- **Not logged** (production logs are off; development logs only counts), not used for anything else,
  not shared. Not in analytics events (the "word added" event, if any, has no word in it).
- The privacy policy page needs one sentence about it before release (owner to approve the wording).

### 3.8 Storage in shards, and incremental sync (2026-12-02)

**Why.** 50,000 words do not fit one Firestore document: a Tibetan entry is up to 64 UTF-16 units, about
193 bytes in Firestore, and a document is at most 1 MiB. Sending 50,000 words to every device on every
start would also be slow and costly.

**Shards** (`backend/src/repositories/dictionary.repository.ts`):
- The head document holds `version`, `count`, `shards` (how many) and the change log; each shard holds
  at most 5,000 words (worst case ~965 KB).
- Every change runs in one transaction that reads the head and all shards (at most 11 documents), so two
  devices changing the list at once never lose a word (Firestore runs the transaction again on a
  conflict). Only the shards that changed are written. Removed words leave their shard; new words fill
  the first shard with room, then a new one; empty shards at the end are deleted. The worst case (100
  removes spread over all ten full shards of 64-unit Tibetan words) writes about 9.7 MB, under
  Firestore's 10 MiB per transaction; the log is kept small (1,000 words) for that reason too.
- **Old lists** (one document `{ words, version }` at the same path, before 2026-12-02) are read as they
  are. The first change turns them into the new format in the same transaction, keeping every word and
  the version; no migration job is needed. A read never writes.

**Incremental sync:**
- The head keeps a log of the last changes (`{ v, add, remove }` per version, at most 1,000 words in all).
- A device sends `since` = the version it has. If the log covers it, the answer is only the net changes
  (`full: false`, `changes`; the last change to each word wins), and an up-to-date device costs one small
  read. Otherwise (too old, or a version the server does not know) the answer is the whole list
  (`full: true`, `words`).
- The device removes `changes.remove`, adds `changes.add` (`applyListChanges` in the core module, no limit
  and no validation: the server's list is the truth), then applies its unsent operations on top. Adds
  this call sent that come back in `rejected` are removed too, because the device had added them already
  and the log never mentions them.
- Clients of the older shape (no `since`) still get `{ words, version }` plus the new fields.

**Client status** (PR for this change): web, extension, desktop (Rust store + TS), Android (prefs) and iOS
(`YiglyCore`) keep the server's `limit`, send `since`, and show `n / limit` and the plan's number in the
"full" message. iOS app views and Android/iOS devices are not tested on a device yet.

## 4. Tibetan as well as English

- The matcher, limits and UI handle Tibetan from the first PR (§3.2), with fixtures for: a word followed
  by tsheg, shad, space, a joined particle (`ར`, `འི`), at the end of the text, inside a longer word
  (must **not** match: an entry never matches part of a syllable, only whole syllables), and mixed
  Tibetan–English text.
- The Tibetan rules' sure fixes are edits on the original text (`tibetan.ts` `editsOnOriginal`); dropping
  the ones that touch a word keeps "Accept all" correct, because the others do not overlap.
- The iOS `PersonalLexicon` (refused Tibetan syllables) stays separate in v1. Later we could offer to
  add those syllables to the dictionary (owner decision).

## 5. Build order (small PRs, one concern each, tests in each)

| # | PR (draft) | Base | Contents |
|---|---|---|---|
| 0 | #284 `docs/personal-dictionary-plan` | main | This plan. |
| 1 | #286 `feat/dictionary-core` | main | `backend/src/utils/basic-check/dictionary.ts` (normalise, validate, find, filter, dismissal counts) + `shared/rule-fixtures/dictionary.json` + unit tests (English, Tibetan, groups, possessives, boundaries, offer-to-add). No behaviour change. |
| 2 | #303 `feat/dictionary-api` | 1 | Firestore repository, `GET`/`POST /v1/user/dictionary`, zod, rate limit, Swagger, deletion test case, `RETENTION.md` row. |
| 3 | #301 `feat/dictionary-check` | 1 | check-v2 + quick + rules fallback accept `dictionary`; `filterAnswer` (words not in the prompt or cache key); route and service tests. |
| 4 | #302 `feat/dictionary-basic-check` | 1 (the instant-check stack merged on 2026-11-26) | `shared/basic-check/dictionary.ts` re-export, `basicCheck(…, words)`, Harper `importWords`, rules-bundle argument (Android). |
| 5 | #316 `feat/extension-dictionary` | 4 | Store + sync in the service worker, card action, options list, send words with checks. Unit + e2e. |
| 6 | #310 `feat/web-dictionary` | 4 | Editor card action, profile list, sync. |
| 7 | #317 `feat/desktop-dictionary` | 4 | Rust port + fixtures, Tauri commands, card action, settings list. |
| 8 | #319 `feat/android-dictionary` | 4 (includes #285) | Prefs + sync, IME and app cards, settings screen. |
| 9 | #312 `feat/ios-dictionary` | 4 (includes #287) | Swift port in `YiglyCore` + fixtures, App Group store, keyboard card, settings screen (iOS has no instant check; filter + send words only). Needs a Mac for the app/keyboard parts. |

All ten are open as drafts (2026-11-27); none is merged. **Merge order:** 0 and 1 first; then 2, 3 and 4
(each based on 1; they merge together with no conflict); then the apps 5–9 (each based on 4), with #285
before 8 and #287 before 9. All eleven branches (with the test-timeout fix) were merged together in a
scratch branch with no conflict. **Deploy order:** the backend (2, 3) before any app release, so the
apps' sync has its API; until then the apps keep the words on the device and send them later. The
backend PRs (1–3) are useful alone: check-v2 ignores the new field until a client sends it.

Each PR: `bash .github/scripts/pr-gate.sh local`, `/pr-check`, the security review prompt, draft first,
the privacy section filled in. No merging by the AI.

## 6. Decisions for the owner

| # | Question | Recommendation |
|---|---|---|
| 1 | Words per account | 1,000 on every plan (not a paid feature). **Changed 2026-12-02:** Free 100, Starter 5,000, Premium 50,000 (§3.5). |
| 2 | Allow a list when signed out (device only, merged on sign-in)? | Yes. |
| 3 | Which cards show "Add to dictionary"? | Any card on a single word, not only spelling. |
| 4 | Client sends the words in the text with each check, or server reads the stored list? | Client sends (§3.3). |
| 5 | Multi-word phrases (`Dalai Lama`)? | Not in v1; names in two words are usually each fine on their own. |
| 6 | Privacy policy sentence | Owner approves wording before the first client release. |
| 7 | iOS `PersonalLexicon` | Keep separate in v1. |
| 8 | Offer to add after repeated Dismiss (owner) | After 3 dismissals in different texts; counts on the device only (§3.4). |

All approved by the owner on 2026-11-26.
