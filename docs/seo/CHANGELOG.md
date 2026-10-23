# SEO changelog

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
