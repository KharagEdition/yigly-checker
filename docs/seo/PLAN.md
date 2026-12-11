# Yigly Checker — SEO plan

Goal: when anyone, anywhere, searches for a Tibetan writing tool (grammar, spelling,
translation, honorifics, humanizer, app), they find the **website** and the
**Android app**.

Live domain: **https://yigly.app** (all canonicals, the sitemap, robots.txt, structured data
and llms.txt use it; `src/lib/site.ts`). The old address `yiglychecker.kharagedition.com`
redirects to it page by page, except the two sign-in hand-off pages installed apps open there.

Files in this folder:
- `PLAN.md` — this plan
- `keyword-map.csv` — 201 target searches, each mapped to one page (54 pages)
- `CHANGELOG.md` — what changed and why, dated

## Principles

1. **One page per search intent, not per keyword.** A page targets a cluster of
   related searches (spellings, synonyms, Tibetan script, Wylie).
2. **No doorway pages.** No per-country/city pages ("Tibetan translator in Canada")
   and no near-identical templated pages. Google's spam policies ("scaled content
   abuse", "doorway pages") can demote the whole site. Regional searches are served
   by the global pages (see the `Regional` rows in the keyword map).
3. **Every page earns its place**: a working tool, or a genuinely useful guide, plus
   honest copy. Programmatic pages (language pairs) only ship with a working tool and
   native-checked example sentences.
4. **Every claim must be true.** FAQ answers and structured data are quoted directly
   by Google and AI answer engines. No invented stats, ratings, reviews or customers.
5. **Tibetan content is native-reviewed** before it goes live.
6. **Every page links to the app** (Play Store) **and the web editor** (`/writing`).

## Phases

| # | Phase | Pages | Status |
|---|---|---|---|
| 1 | Technical foundation | — | **Done** (see CHANGELOG) — needs launch steps below |
| 2 | Core tool pages + free try | 10 | **Done** (see CHANGELOG) |
| 3 | Language-pair translation pages | 186 (all 93 languages × 2, owner decision 2026-12-11) + hub + 4 English tools | **Done** 2026-12-11 (see CHANGELOG) |
| 4 | "Learn Tibetan writing" guides | ~16 | Ongoing |
| 5 | Tibetan-language (`/bo/`) versions + hreflang | ~8 | When a native reviewer is available |
| 6 | Off-site (stores, directories, community, video) | — | Start now, ongoing |
| 7 | Measure and expand from Search Console data | — | Monthly |

### Phase 1 — technical foundation (done)
- Site settings in `Web/landing/src/lib/site.ts` (domain, names, links).
- Titles (≤ 60 chars), descriptions (≤ 160), canonical URLs, Open Graph + Twitter
  cards with a generated 1200×630 image (`src/app/opengraph-image.tsx`).
- `sitemap.xml`, `robots.txt` (open to search and AI crawlers), web manifest, icons.
- JSON-LD on every page: Organization (Kharag Edition), WebSite, WebApplication,
  MobileApplication (Android; iOS added automatically once `NEXT_PUBLIC_APP_STORE_URL`
  is set). FAQPage on the home page.
- `public/llms.txt` for AI assistants.
- Home page served by a server page (so metadata works); hero visible on first paint.
- Removed fake "Trusted by LOGO 1–5" placeholders and dead `#` footer links.
- FAQ rewritten to accurate answers (see CHANGELOG for removed claims).

**Launch steps (manual, needs you):**
1. Netlify: `yigly.app` is the primary domain; keep `yiglychecker.kharagedition.com` as a domain
   alias so its redirect (and the two sign-in pages) keep answering.
2. Google Search Console: add `yigly.app` as a Domain property (verify by DNS in Cloudflare),
   submit `https://yigly.app/sitemap.xml`, and use "Change of address" on the old property.
3. Bing Webmaster Tools (also feeds ChatGPT search / Copilot): import from Search
   Console or set `BING_SITE_VERIFICATION`.
4. Set `NEXT_PUBLIC_APP_STORE_URL` once the iOS app is listed.

### Phase 2 — core tool pages (11)
`/tibetan-grammar-checker`, `/tibetan-spell-checker`, `/english-to-tibetan-translation`,
`/tibetan-to-english-translation`, `/tibetan-humanizer`, `/tibetan-honorific-converter`,
`/tibetan-paraphrasing-tool`, `/tibetan-ai-writer`, `/tibetan-grammar-app`,
`/grammarly-alternative-for-tibetan` (+ the home page for brand searches).

Each page, built from one data file + one template (like the Dr Khedup site):
- H1 with the main keyword; a short honest intro; **a working tool** (free try, below);
- "How it works", examples (native-checked for Tibetan), limits stated plainly;
- 4–6 FAQs (FAQPage schema), BreadcrumbList schema;
- links to the app, the editor and 3–5 related pages; unique title and description.

**Free try (decided: yes, rate-limited).** Backend: a public endpoint for short
checks without sign-in (e.g. ≤ 300 characters, a few checks per visitor per day,
IP rate limit, cached), then "sign in for more". Needed before phase 2 ships.

### Phase 3 — language-pair pages (all 93 languages)
Tibetan to and from every language the translator accepts (`src/lib/languages.ts`) except English,
which has its own pages. Each page has the working translator for its pair, a true line about its
language, its script, and "hello" and "thank you" checked against Wiktionary.

**Decision 2026-12-11 (Tashi):** translate all 95 languages, not 20. The AI translator supports them
all, so every page has a working tool behind it. This overrules the earlier "≤ 20, add more when
Search Console shows demand" limit. What keeps it from being scaled content: a true, specific line
per language, checked phrases, several natural wordings per field (tests keep titles, descriptions,
H1s and intros unique), and an honest **Beta** label and FAQ on every page. Watch Search Console
for pages Google marks "Crawled – currently not indexed"; if many are, improve those pages before
adding more.

**Beta labels (decision 2026-12-11):** Translate, Rewrite and Tone (honorific included), Humanize,
Write and Reply/More are Beta. On the website today: tool pages, translator pages, the free try and the editor
tabs (the web editor has no Reply/More yet). Grammar and spelling checking has no label.

### Phase 4 — "Learn Tibetan writing" guides (`/learn/...`)
Alphabet, tsheg and shad, grammar rules, ergative particles, honorific word list,
typing Tibetan on Android / iPhone / Windows / Mac, Wylie, common spelling mistakes,
formal letters, Losar greetings, Tashi Delek, numbers, your name in Tibetan, verb
tenses. These build authority and are what AI answer engines cite. Each links to the
relevant tool page. Native review required.

### Phase 5 — Tibetan-language pages (`/bo/...`)
Tibetan versions of the core pages with `hreflang` (`en`, `bo`, `x-default`), so
searches typed in Tibetan script (see the `Tibetan-script searches` rows) find us.

### Phase 6 — off-site
- Google Play listing: title/short description with "Tibetan grammar checker" and
  "translator"; screenshots with captions; link to the website. App Store once live.
- Directories: Product Hunt, AlternativeTo (as a Grammarly alternative for Tibetan),
  AI-tool directories, LibreOffice/Tibetan-NLP resource lists where relevant.
- Community: Tibetan schools and teachers, Tibetan news sites (Phayul, Tibet Sun),
  diaspora groups — through genuine use and announcements, not link buying.
- Short YouTube demos (how to check Tibetan grammar, how to use the Android button).
- Consistent name everywhere: "Yigly Checker" by Kharag Edition.

### Phase 7 — measure and expand
Monthly: Search Console queries and pages, Bing data, Play Console search terms.
Add or improve pages where impressions already exist. Never add pages without demand
or without real content.

## What was learned from the reference sites (2026-12-11)

Checked: kurationai.com (live site), the `kuration-v3`, `kuration-crunch` and
`Kuration-AI-platform` repositories, and the Dr Khedup site.

- **kurationai.com** has about 1,560 addresses in its main sitemap. Most are the same pages in
  15 languages (`/zh/...`, `/vi/...`), plus page families built from data: `/solutions/*` (119),
  `/trade-shows/*` (108), `/akademy/*` (94), `/help/*`, `/blog/*`, `/compare/*`, `/alternatives/*`,
  `/best/*`, `/glossary`. It has a sitemap index, a long `llms.txt`, and a robots.txt that names
  each AI crawler as allowed. Its code is not in the three repositories (they are the signed-in
  app, an internal dashboard and a Python backend).
- **Dr Khedup** is the cleanest model for our size: typed data files → one template per page
  family → own title, description, intro, FAQ and related links per page, with the sitemap built
  from the same data, and a written rule against thin city pages.
- **kuration-v3** keeps the visit's source (utm labels) across the hop from the marketing site
  to sign-up, and sends conversion events.

What we took: data-driven page families (translator pages), FAQ and breadcrumb schema from the
same data as the visible page, a sitemap built from the data, a generated `llms.txt`, and the
visit source on `app_opened`. What we did not copy: 15 translated copies of every page (we have
two interface languages) and page families with no working tool behind them.

## Next steps, in order

| # | Step | Who | Why |
|---|---|---|---|
| 1 | Merge and deploy the address fix, then the pages | Tashi | Nothing ranks until the sitemap names yigly.app |
| 2 | Search Console: add `yigly.app` (Domain property, DNS record in Cloudflare), submit `https://yigly.app/sitemap.xml`, run "Change of address" from the old property | Tashi | Tells Google about the move and starts the data we steer by |
| 3 | Bing Webmaster Tools: import from Search Console | Tashi | Bing also feeds ChatGPT search and Copilot |
| 4 | Play Store listing: website field → `https://yigly.app`; link back from kharagedition.com | Tashi | First real links to the new domain |
| 5 | Tibetan pages (`/bo/...`) with `hreflang`, rendered on the server | Build after native review | Searches typed in Tibetan script cannot find us today: Tibetan text is added in the browser after load |
| 6 | Keyboard and app pages: `/tibetan-keyboard`, `/tibetan-keyboard-android`, `/tibetan-keyboard-iphone`, `/wylie-keyboard`, `/wylie-to-tibetan` (converter), `/download` | **Done** 2026-12-11 (see CHANGELOG). iPhone, Mac and the extension say "coming soon" until their store link is set | Each product needs an address of its own to rank |
| 7 | Guides under `/learn/` (phase 4) | Build with native review | Guides earn links and are what AI assistants quote |
| 8 | Dashboard: visits by channel and landing page, free try → sign-up rate | Build | The site now records the source; the dashboard does not show it yet |
| 9 | Store links carry `utm_source` (Android, Windows app, extension → website) | Build | Tells app-driven visits apart from search |
| 10 | Per-page share images, home page H1 with "Tibetan grammar checker" (Windows app structured data: done on `/download`) | Build | Smaller gains |
| 11 | Each month: read Search Console, add languages and pages where searches already exist | Tashi + build | Phase 7 |

## Rejected on purpose
- Per-country / per-city pages (doorway pages).
- Hundreds of near-identical keyword pages (scaled content abuse).
- Fake reviews, ratings, user counts or customer logos (also in structured data).
- Keyword stuffing of misspellings ("tibetian") — cover them naturally at most.
