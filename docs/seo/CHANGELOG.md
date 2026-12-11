# SEO changelog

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
