# How stored user texts are encrypted, and how to read them

For the owner. Plain English first; the exact technical details are at the end.

The short version: the text people check in Yigly is stored **locked** (encrypted) in Google
BigQuery. One secret key opens it. The key lives on the backend server (Heroku) and in your own
offline backup. Without the key nobody can read the texts, not Google, not a staff member with
BigQuery access, and not us. If the key is lost, the texts are gone for good.

To read the texts for analytics or to train Yigly's own models, you run a small tool on your own
computer (section 6). It writes a file of readable text that you must keep private and delete when
you are done.

## 1. What is encrypted and what is not

**Encrypted** (only readable with the key), in BigQuery dataset `safety`, table `texts`:

| Column | What it holds once decrypted |
| --- | --- |
| `input_enc` | What the user sent: the text and the options, as JSON |
| `output_enc` | Yigly's answer (corrected text, tone rewrite, translation, …) |
| `rules_enc` | The rule fixes (the on-device rules), with positions |
| `ai_enc` | The AI fixes, with positions |

**Not encrypted** (readable by anyone with access to the dataset), in the same row: `request_id`,
`ts` (time), `uid` (account id), `feature`, `language`, `key_version`, `research_ok`, `under_18`,
`superseded`. These say *who* and *when*, never *what was written*.

**Not covered by this key at all:**

- `safety.requests` and `safety.signins`: one row per API call and per sign-in, with the **raw IP
  address**, place, network and browser. Stored in plain form, protected only by who may open the
  dataset. `text_hash` and `ip_hash` there are one-way fingerprints made with `SAFETY_HASH_KEY`
  (section 8): they cannot be turned back into the text or the address.
- The user's saved documents and personal dictionary (Firestore), feedback text (Firestore and
  `analytics.feedback`), analytics events (no text). Google encrypts all of these on its disks, but
  anyone with access to the project can read them. Retention for each is in
  [RETENTION.md](RETENTION.md).

## 2. The key

The key is one line of text, set on the backend as the config var **`SAFETY_TEXT_KEY`**:

```
v1:3q2+7wJm…(44 characters in all after "v1:")…=
```

- **`v1:` is part of the key.** It is the key's name (its version). Every stored row records which
  version locked it (`key_version`). When you copy the key anywhere, copy the **whole value
  including `v1:`**. Without it the backend treats the key as invalid and stops storing texts, and
  the export tool refuses to run.
- After `v1:` comes the key itself: 32 random bytes written in base64 (44 characters, ending
  in `=`).
- No quotes, no spaces, no line break inside the value.
- After a rotation (section 4) the value holds several keys, newest first:
  `v2:<new key>,v1:<old key>`. Keep it as one line.

Check a value without showing it: set it in your shell (section 6, step 3) and run
`npm run texts:check-key` in `backend/`. It prints only the version names, e.g.
"new rows use v1; it can read v1".

### Where the key lives

1. **Heroku**, config var `SAFETY_TEXT_KEY` on app `yiglychecker-api` (Settings → Config Vars).
   This is the working copy.
2. **Your offline backup.** Keep a copy in your password manager and one more copy offline (for
   example printed or on a USB stick, in a safe place). Update both after every rotation.

Never put the key in the git repository, a `.env` file that could be committed, email, chat
(including AI chats), a ticket, a screenshot, or a shared drive. If it ever lands in one of those,
treat it as leaked (section 4).

### Making a new key

On a trusted computer, in a terminal:

```
node -e "console.log('v1:'+require('crypto').randomBytes(32).toString('base64'))"
```

Use the next unused version name instead of `v1` (`v2`, `v3`, …) when it is a rotation. Copy the
printed line straight into the password manager and Heroku, then clear the terminal.

## 3. Setting the key on a new backend server

Every backend server that stores or reads texts must have **exactly the same `SAFETY_TEXT_KEY`
value** (all versions, same order). A server with a different key would write rows the others cannot
read.

On Heroku the easiest safe way is the dashboard: app → **Settings → Reveal Config Vars** → add
`SAFETY_TEXT_KEY`, paste the whole value (with `v1:`), **Add**. The app restarts by itself.

From a terminal instead (the value lands in your shell history, so clear it afterwards):

```
npx --yes heroku@latest config:set "SAFETY_TEXT_KEY=v1:…" -a <app name>
```

For text storage to work the server also needs `SAFETY_SINK=bigquery` (and the BigQuery service
account it already uses for analytics). Optional: `SAFETY_DATASET` (default `safety`) and
`SAFETY_HASH_KEY` (section 8, same value on every server).

On a server that is not Heroku, set the same variables in its secret settings. Check the value with
`npm run texts:check-key` (section 6, steps 3–4) before you paste it: a missing or wrong key does not
crash the backend, it silently turns text storage off (logged once as
`Safety text store is off: <reason>`, the reason only, never the key, and only when logging is on).

## 4. Rotating the key

Rotate when you think the key may have leaked, when someone who saw it leaves, or simply every year
or two.

1. Make a new key with the next version name, e.g. `v2:…` (section 2).
2. Set `SAFETY_TEXT_KEY` to **new first, old after**, one line: `v2:<new>,v1:<old>`.
3. Save the new full value in your password manager and offline backup.

From then on new rows are locked with `v2`; old rows still open with `v1`, because the old key is
still in the list. **Do not remove an old key** while rows locked with it still exist: those rows
would become unreadable. (No tool re-encrypts old rows with the new key yet. If a key really leaked,
the old rows stay readable to whoever has it until such a re-encryption is built; rotating protects
new rows.)

Never give a different key a version name that was already used: rows record only the name.

## 5. If the key is lost

There is no recovery: nobody, including Google, can open the stored texts without it. The rest of
Yigly keeps working (checks, accounts, analytics). To keep storing texts, make a new key with a
**new version name** (e.g. `v2`) and set it; new rows will be readable, old rows stay locked forever.
This is why the offline backup matters.

## 6. Reading the texts for analytics or training (the export tool)

The tool is `backend/scripts/export-texts.ts`. It runs on **your own computer**, never on the server.
It reads rows from BigQuery for the days you choose, unlocks them with the key, and writes a new file
with one JSON object per line (JSONL). It prints only counts, never text or the key.

### One-time setup

1. Node.js 20+ and this repository checked out; in `backend/` run `npm ci`.
2. Google Cloud CLI (`gcloud`), then sign in with **your own** Google account:
   `gcloud auth application-default login`. Your account needs BigQuery read access to the
   `safety` dataset and permission to run queries in the project (project owner has both). Do not
   give other people access to `safety`.

### Each time

3. Put the key in **this terminal window only** (it disappears when the window closes):

   PowerShell, copying it from Heroku without showing it:

   ```powershell
   $env:SAFETY_TEXT_KEY = (npx --yes heroku@latest config:get SAFETY_TEXT_KEY -a yiglychecker-api)
   ```

   Or Git Bash, pasting it from your password manager (nothing is shown while you paste):

   ```bash
   read -rs SAFETY_TEXT_KEY && export SAFETY_TEXT_KEY
   ```

4. Check it: `npm run texts:check-key` (in `backend/`).
5. Export, choosing a **local folder outside the repository and outside OneDrive / Dropbox /
   Google Drive / iCloud**, and a new file name:

   ```
   npm run texts:export -- --from 2026-12-01 --to 2026-12-31 --project <firebase project id> --out D:\yigly-private\texts-2026-12.jsonl
   ```

   Options: `--feature grammar` (one feature only), `--limit 1000` (a sample), `--with-uid` (add the
   account id; training does not need it, so it is left out by default), `--dataset`, `--location`.
   `npm run texts:export -- --help` lists them.

   The tool refuses to write inside a git repository or a synced cloud folder, refuses to overwrite
   an existing file, and deletes its file if the read fails halfway. If you stop it with Ctrl+C,
   delete the half-written file yourself.

6. It prints counts like
   `{"rows":1200,"written":1198,"unknown_key":0,"unreadable":2,"skipped":0,"by_feature":{…}}`.
   `unknown_key` > 0 means the key list is missing an old version; `unreadable` rows were changed or
   moved in BigQuery and are left out.
7. Close the terminal (or `Remove-Item Env:SAFETY_TEXT_KEY` / `unset SAFETY_TEXT_KEY`).

### What is in the file

One line per row:

```json
{"request_id":"…","ts":"2026-12-02T10:00:00.000Z","feature":"grammar","language":"en","research_ok":true,"under_18":false,"superseded":3,"input":"{\"text\":\"…\",…}","output":"{\"corrected\":\"…\"}","rules":null,"ai":"[…]"}
```

`input`, `output`, `rules` and `ai` are the decrypted columns, each itself a JSON string (or null).
For a training pair, the user's text is in `input` and Yigly's answer in `output`.

## 7. Rules for using the texts

1. **Training, analytics and improving the rules use only rows with `research_ok = true`** (an adult
   who had research consent on at the time). The tool does this by default and also leaves out every
   `under_18` row. Under-18 text is never used for research.
2. `--include-non-research` adds everyone's rows. That is for **safety and abuse work only** (a
   specific incident), never for training or analytics. The tool prints a warning when it is used.
3. **Drafts:** only the final text of a draft is ever stored; the earlier versions typed on the way
   ("i", "i wnat", …) are dropped before storage. `superseded` is the number of drafts a row
   replaced, not a "this row is old" flag, so every row is a final text and no extra filter is
   needed.
4. **The decrypted file is users' private writing.** Keep it on your own computer (ideally an
   encrypted disk, e.g. BitLocker), never in the repository, never in OneDrive / Dropbox / Google
   Drive / iCloud or any shared folder, never in email or chat, and never upload it to an outside
   service (including AI tools or cloud GPUs) unless you have decided that and the privacy policy
   covers it.
5. **Delete it when done.** Export again next time instead of keeping old files: when a user deletes
   their account, their rows are erased from BigQuery, but an old export file would still hold them.
6. Each export queries BigQuery and costs a little (the table is split by day, so a shorter date
   range scans less).

## 8. `SAFETY_HASH_KEY`

A different secret with a different job: it makes the fingerprints `ip_hash` and `text_hash` in
`safety.requests` (so we can spot the same IP or the same text across many accounts without
reading them). Fingerprints cannot be reversed, so this key never "decrypts" anything.

- Format: any 32+ random characters (no version prefix).
- Unset: it is derived from `JWT_SECRET`, so changing `JWT_SECRET` silently changes every new
  fingerprint and old and new rows stop matching. Setting it keeps them stable.
- Back it up with the other secrets and use the same value on every backend server. Losing it only
  means new fingerprints will not match old ones; no data becomes unreadable.

## 9. Technical details

- Code: `backend/src/safety/text-crypto-core.ts` (pure functions), `text-crypto.ts` (backend
  wrapper, reads the config var), `safety.service.ts` (`decryptTextRow`), `safety.sink.ts` (table
  schema), export tool `src/safety/text-export.ts` + `scripts/export-texts.ts`, tests
  `tests/unit/safety.texts.test.ts`, `tests/unit/text-export.test.ts`.
- Cipher: AES-256-GCM in the backend; BigQuery only ever receives ciphertext.
- Stored value: `base64( iv (12 random bytes) | ciphertext | auth tag (16 bytes) )`, a fresh IV for
  every value.
- Additional authenticated data: `yigly-safety-text \0 <request_id> \0 <column name>`. A value copied
  to another row or column fails to decrypt instead of showing the wrong text (counted as
  `unreadable` by the export).
- Key value: `<version>:<base64 of 32 bytes>[,<version>:<base64>…]`; version = 1–16 of
  `A–Z a–z 0–9 _ -`; the first key encrypts, all keys decrypt by the row's `key_version`.
- Missing or invalid key on the backend: the text store is off (nothing written), logged once with
  the reason; the app never crashes over it.
- Plan and owner decisions: [ANALYTICS-PLAN.md §4.2](../analytics/ANALYTICS-PLAN.md) (D2, D4).
