# SEO changelog

## 2026-12-11 — Japanese, Chinese and Korean landing pages

**Added**
- 16 pages: `/ja`, `/zh-cn`, `/zh-tw`, `/ko`, each with `/tibetan-keyboard`, `/tibetan-translator`
  (free translator both ways, labelled Beta) and `/tibetan-grammar-checker` (free check). Content in
  `src/data/intl-pages.ts`, one template `src/components/intl/IntlPageView.tsx`. Titles, descriptions,
  FAQ (FAQPage) and breadcrumb (BreadcrumbList) in the page's language; `lang` on `<main>`; system
  CJK / Hangul fonts, no web font.
- hreflang between the four languages, the English equivalent and `x-default` (English), in the
  pages and the sitemap. English equivalents: `/`, `/tibetan-keyboard`, `/tibetan-grammar-checker`,
  and the translator page per language: `/translate/japanese-to-tibetan`, `/translate/korean-to-tibetan`,
  `/translate/chinese-to-tibetan` (zh-CN) and `/translate/chinese-traditional-to-tibetan` (zh-TW).
- The English pages answer: each of those emits the same set (`intlLanguagesForEnglishPath()`), in the
  page and the sitemap. hreflang only counts when both pages name each other.
- `<html lang>` is set to the page's language in the browser (`HtmlLang`); the served HTML still says `en`.
- Copy written by AI: needs a native review per language.

## 2026-12-11 — Keyboard, Wylie and download pages, and a Wylie to Tibetan converter

**Added** (data in `src/data/keyboard-pages.ts`, layout `src/components/keyboard/InfoPageView.tsx`)
- `/tibetan-keyboard`: the Yigly keyboard: Tibetan layout, Wylie, English, suggestions, themes,
  writing help (Beta), privacy. "Android: on Google Play", "iPhone: coming soon".
- `/tibetan-keyboard-android`: setup steps (from the app's own strings), Android-only extras (number
  pad, landscape split, key sounds, voice key), Android 8.0+.
- `/tibetan-keyboard-iphone`: what the built iPhone keyboard has, Allow Full Access, setup steps for
  when it is listed. Says "coming soon" and links to the web editor meanwhile.
- `/wylie-keyboard`: what Wylie and EWTS are, how typing Wylie gives Tibetan, an examples table.
- `/wylie-to-tibetan`: a free converter that runs in the browser (no API call, no text sent). The
  converter (`src/lib/wylie/`) is a TypeScript port of the Android keyboard's `WylieConverter.kt`
  (BDRC ewts-converter, Apache-2.0, credited in `public/THIRD-PARTY-NOTICES.txt`). It passes all 210
  vectors of `shared/keyboard-fixtures/ewts-test.txt` and every case in `wylie-extra.json`, and a test
  checks its tables against the Kotlin ones. Every Wylie example on the pages is converted in a test.
- `/download`: every version with its status: website and Android live; Windows live once the deploy
  sets the installer; iPhone, Mac and the Chrome extension "coming soon". iPhone turns live when
  `NEXT_PUBLIC_APP_STORE_URL` is an https link, the extension when the new
  `NEXT_PUBLIC_CHROME_EXTENSION_URL` is set (`src/data/apps.ts`).
- SoftwareApplication structured data for the Windows app on `/download`, only when it can be
  downloaded (version and size from the deploy). No store entries for unpublished apps.
- FAQ and breadcrumb structured data on all six pages; sitemap and `/llms.txt` list them.

**Claims left out on purpose (not built):** swipe/glide typing, one-handed mode, emoji search, Tibetan
voice typing, an App Store date. The iPhone page lists only what exists in the iOS code; number pad,
landscape split and the three key sounds are Android only.

## 2026-12-11 — Translator pages for all 93 languages, and Beta labels

**Decision (Tashi):** translate all 95 languages the translator supports, not 20, and label
translation Beta. This overrules the 20-language limit recorded below.

**Added**
- 146 translator pages: 73 more languages, both directions, so every language in
  `src/lib/languages.ts` except English and Tibetan now has `/translate/tibetan-to-<language>` and
  `/translate/<language>-to-tibetan` (186 in all). Language facts moved to
  `src/data/translate-languages.ts`: a true sentence about each language, its script, its region, and
  "hello" and "thank you" checked against Wiktionary. Where the usual greeting is not a plain hello
  (Czech "Dobrý den", Javanese "Sugeng enjing"), the page says what it literally means.
- Chinese (Traditional) uses the address `/translate/tibetan-to-chinese-traditional` (the API value
  stays `chinese (traditional)`).
- `/translate` groups the 93 languages by region (Himalaya and South Asia, East Asia, Southeast Asia,
  West and Central Asia, Europe, Africa) with a filter box. Every link is in the server HTML; the
  filter only hides cards.
- Every translator page says **Beta** next to its heading and answers "Is translation finished?" in
  its FAQ (and FAQPage schema).
- Beta pill (`src/components/BetaBadge.tsx`, existing colour tokens) on the tool pages for
  translation, rewrite, tone, honorific, humanize and write; on the free try for translate and tone;
  and on the editor's Rewrite, Humanize, Translate and Write tabs. Grammar and spelling have no label.
- `/llms.txt` lists the translators one line per language and says which features are in beta.

**Changed**
- Translator page copy comes in several wordings per field (title, description, heading, intro),
  picked per language, so the pages do not read as one template with the name swapped. Tests check
  that titles, descriptions, headings and intros are unique, that titles fit 60 characters with
  " | Yigly Checker", that descriptions are 110–160 characters, and that there are several wordings.
- "More tools" links on a translator page go to two languages of the same region.
- Sitemap: 58 → 204 URLs (built from the same data; no change to `sitemap.ts`).

**Not checked**
- Translation quality for the new languages was not tested against the live API from this PR (rule:
  no production calls from tests). Try a few pairs by hand after deploy; the FAQ already says that
  Tibetan with languages other than English is less tested.
- Tibetan strings added (`tool.beta`, `tool.betaHint`, `tool.translate.filter`, `noMatch`, region
  names) are drafts for the native review.

## 2026-12-11 — Phase 3: translator pages for 20 languages, and English writing tool pages

**Added**
- 40 translator pages, `/translate/tibetan-to-<language>` and `/translate/<language>-to-tibetan`, for
  Hindi, Nepali, Chinese, Dzongkha, Mongolian, Japanese, Korean, French, German, Spanish, Italian,
  Russian, Portuguese, Dutch, Vietnamese, Thai, Bengali, Arabic, Indonesian and Turkish
  (`src/data/translate-pairs.ts`, `src/app/translate/[pair]/page.tsx`). Each has the working free
  translator for that pair, a sentence on where the language and Tibetan meet, the script it is
  written in, "hello" and "thank you" in both languages, its own FAQ (FAQPage schema), a breadcrumb
  (Home / Translate / pair) and links to the reverse direction, the English pair and two more languages.
- `/translate`: one page listing every translator page in both directions.
- 4 English writing tool pages in `src/data/tools.ts`: `/english-grammar-checker`, `/ai-rewriter`,
  `/ai-tone-changer` (free try) and `/ai-humanizer` (Premium, no free try).
- All new pages are in the sitemap (13 → 58 URLs), the footer and `/llms.txt`.
- Tests: unique titles, descriptions and addresses; title ≤ 60 and description ≤ 160 characters; only
  languages the translator accepts; related links exist.

**Changed**
- The tool page layout moved to `src/components/tools/ToolPageView.tsx` so tool pages and translator
  pages share it.

**Limits kept on purpose (see "Principles" in PLAN.md)**
- 20 languages, not all 95: a language is added only with a true line of its own and checked phrases.
  Add more when Search Console shows people searching for them.
- No pairs without Tibetan (for example Hindi to Nepali): large translators own those searches.
- The translator pages were built and read as HTML but not run against the live API from this PR;
  check two or three pairs by hand after deploy. Translation between Tibetan and languages other
  than English is the model's weakest area, and the pages say so in their FAQ.
- Tibetan interface strings added here (`tool.translate.*`, the four tool names, `tool.phrases`)
  are drafts for the native review.

## 2026-12-11 — yigly.app is the address search engines are given

**Why:** yigly.app served the site, but its sitemap, robots.txt, canonical links, Open Graph URLs,
structured data and llms.txt all still named `yiglychecker.kharagedition.com` (the fallback in
`src/lib/site.ts`; no build set `NEXT_PUBLIC_SITE_URL`). Google was told the real page lives on the
old host, so yigly.app could not rank.

**Changed**
- `SITE_URL` defaults to `https://yigly.app`.
- The old host redirects each page to the same path on yigly.app with a permanent redirect
  (`src/lib/domain-redirect.ts`), except `/desktop-signin` and `/extension-signin`, which installed
  apps open on the old host and check by origin.
- `/llms.txt` is built from `site.ts` and `tools.ts` (`src/lib/llms.ts`), so it follows the domain
  and lists new pages by itself. Its contact was `support@yiglychecker.com`, a domain that is not
  registered; it is now the real support address.
- `deploy-web.ps1` finds the Netlify site by either domain and checks the deploy on its primary one.

## 2026-10-23 — Phase 2: tool pages + free try

**Added**
- Backend `POST /v1/try/{grammar,translate,tone}` (`backend/src/modules/try/`): public, no sign-in;
  max 300 characters; 5 calls per visitor (IP) per day (`TRY_DAILY_LIMIT_PER_IP`) and a site-wide
  cap of 1,000 per UTC day (`TRY_DAILY_GLOBAL_LIMIT`) so AI cost stays bounded.
- 10 tool pages from one template (`src/app/[tool]/page.tsx`) and one data file (`src/data/tools.ts`):
  `/tibetan-grammar-checker`, `/tibetan-spell-checker`, `/english-to-tibetan-translation`,
  `/tibetan-to-english-translation`, `/tibetan-honorific-converter`, `/tibetan-paraphrasing-tool`,
  `/tibetan-humanizer` (Premium, no free try), `/tibetan-ai-writer` (sign-in), `/tibetan-grammar-app`,
  `/grammarly-alternative-for-tibetan`. Each: unique title (≤ 60) and description (≤ 160), one H1,
  canonical, a live free-try widget where possible, highlights, steps, examples, FAQ (FAQPage schema),
  breadcrumb (BreadcrumbList schema), related links, app + editor CTA.
- Internal links: home "Free Tibetan writing tools" section, footer "Free tools" column, sitemap
  (12 URLs), llms.txt "Tools" list.

**Fixed (found by testing the pages against the real model)**
- English → Tibetan translation sometimes returned Wylie romanization: prompt now requires Tibetan
  script, and the service retries once if a Tibetan translation has no Tibetan characters.

**Known quality limits (model, not page code)**
- With `gemini-2.5-flash-lite`, the Tibetan grammar check can miss errors (e.g. the ང → ངས example)
  and over-edit; the paraphraser can drift in meaning. A stronger model for these tasks is a cost decision.

## 2026-10-23 — Phase 1: technical foundation

**Added**
- `src/lib/site.ts`: domain (`https://yiglychecker.kharagedition.com`, the live site; override with `NEXT_PUBLIC_SITE_URL`),
  names, publisher, legal links.
- Root metadata (`src/app/layout.tsx`): `metadataBase`, title template, description,
  canonical, Open Graph, Twitter card, robots, Search Console / Bing verification via
  `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION` env vars.
- `/writing` metadata (`src/app/writing/layout.tsx`).
- `src/app/sitemap.ts`, `robots.ts`, `manifest.ts`, `icon.png`, `apple-icon.png`,
  `opengraph-image.tsx`, `twitter-image.tsx` (generated 1200×630 card).
- JSON-LD (`src/components/seo/StructuredData.tsx`): Organization, WebSite,
  WebApplication, MobileApplication (Android; iOS when `NEXT_PUBLIC_APP_STORE_URL` is set),
  FAQPage on the home page.
- `public/llms.txt`.
- Play Store link is now the default store link (the listing is live).

**Changed**
- Home page: `src/app/page.tsx` is a server page (so metadata and JSON-LD work); the
  client UI moved to `src/app/component/HomePage.tsx`. Removed the dead `next/head` block.
- Hero is visible on first paint (it is the largest element; it used to start at opacity 0).
- Footer: only real links (product sections, editor, Play Store, Kharag Edition, contact,
  privacy, terms). Removed social icons and Resources/Company links that pointed to `#`.
- FAQ moved to `src/data/faq.ts` and rewritten to answers that are true today.

**Removed**
- "Trusted by institutions" section with placeholder `LOGO 1–5` boxes.
- FAQ claims that could not be verified (restore any that are true, with care, since they
  are now also published as structured data):
  - "accuracy rates exceed 95%"
  - "download our desktop application … offline functionality"
  - "50% discount for verified students and educators"
  - "create custom dictionaries"
  - "supports Ü-Tsang, Amdo and Kham dialects"

**Still to review (not changed)**
- Testimonials (named people) and the "10K+ users / accuracy / support" stats in the
  call-to-action band: keep only if real and permitted.
