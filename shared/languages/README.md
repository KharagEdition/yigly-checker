# Translation languages

`languages.json` is the one list of languages the apps offer for translation: 95 languages, each
`{ code, name, nativeName, rtl? }`, plus `suggested`, the ones shown first (as chips) before the
searchable "all languages" list.

- `code` is what clients send as `targetLang`: the lower-case English name ("french",
  "chinese (traditional)"). The server accepts it (`backend/src/utils/language-names.ts`) and uses
  `name` in the prompt.
- Clients: the website (`Web/landing/src/lib/languages.ts`), the browser extension and the
  desktop app each keep a copy (or import this file) and have a test that it matches this file.
  The Android app's list (`LanguageRepository.kt`) is the same list.
- To add a language: add it here, to `language-names.ts` and to the clients' copies together;
  `backend/tests/unit/language-names.test.ts` fails if the server does not know a code listed here.

Used by the selection popup's and the card's Translate tab: a few chips for `suggested`, and a
search box over all of `languages` (matching `name` and `nativeName`).
