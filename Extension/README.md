# Yigly Checker — browser extension

Chrome and Edge (Manifest V3), built with [WXT](https://wxt.dev) (MIT) and Preact (MIT).
Plan and decisions: [`docs/extension/BROWSER-EXTENSION-PLAN.md`](../docs/extension/BROWSER-EXTENSION-PLAN.md).

**Merging to `main` uploads a Chrome Web Store draft; it never submits for review.** When a release
changes the extension, the **Release** workflow (`.github/workflows/_extension.yml`) builds the store zip,
uploads it as the item's new draft, and attaches the zip to a draft GitHub Release `extension/v1.<n>.0`
(for Edge Add-ons, or loading it unpacked). Review and publishing happen only in a manual run:
Actions → Release → `extension` = `submit` (Google publishes it automatically once approved). The version
is `1.<n>.0`, one above the store's published or submitted version and the `extension/v*` tags, set
only in the CI checkout (`package.json` keeps its own version and is never bumped by hand). While a
submission is still pending review, a push skips the upload with a warning. One-time setup:
[`docs/engineering/STORE-RELEASE-SETUP.md` §D](../docs/engineering/STORE-RELEASE-SETUP.md#d-chrome-web-store).
Before the first submit, check the real-site checklist (plan §13). Known gap: the website's
`RELEASE_EXTENSION_IDS` (`Web/landing/src/lib/extension-signin.ts`) is empty, so a store-installed
extension cannot sign in until its item ID is added there.

## Commands

```bash
npm ci                           # install (runs `wxt prepare`)
npm run dev                      # dev build with reload, opens Chromium
npm run typecheck && npm run lint && npm test
NODE_ENV=production npm run build   # .output/chrome-mv3
npx playwright install chromium  # once
npm run e2e                      # builds .output-e2e/chrome-mv3, loads it into headless Chromium
```

`npm run e2e` runs the mock server (`tests/e2e/serve.mjs`) on 127.0.0.1:4321, or on a free port when
4321 is taken (another worktree's run), so parallel runs never share a server. `YIGLY_E2E_PORT=<n>`
picks the port; `YIGLY_E2E_REUSE=1` reuses a server you started yourself on it.

Dev builds may point at a local backend: `YIGLY_ALLOW_LOCAL=1 YIGLY_API_BASE_URL=http://127.0.0.1:3000 npm run dev`.
Without `YIGLY_ALLOW_LOCAL=1` (and always with `YIGLY_STORE_BUILD=1`) only a public `https` host is accepted (see `src/config-build.ts`). Store uploads: `YIGLY_STORE_BUILD=1 npm run zip` (leaves out the dev key).

## Layout

| Path | What |
|---|---|
| `entrypoints/` | service worker, content script, popup, options, welcome |
| `src/core/` | pure TypeScript ported from Desktop (offsets, issue rules, session, placement) |
| `src/adapters/` | textarea and contenteditable editor adapters |
| `src/policy/` | fields and sites that are never checked |
| `src/bg/` | API client, token store, cache, sign-in (service worker only) |
| `src/overlay/` | pill, underlines and card (closed shadow root), page-brightness theme, bundled Tibetan font loader |
| `src/i18n/` | UI text: `en.ts` and `bo.ts` (Tibetan drafts need a native speaker's review before release) |
| `src/settings.ts` | pause, sites turned off, "Check while I type", UI and translate languages (`storage.local`) |
| `public/fonts/` | Noto Serif Tibetan, Tibetan block (OFL 1.1, licence next to it), copied from `Web/landing` |
| `public/THIRD-PARTY-NOTICES.txt` | credits shipped in the package (GeoNames CC BY 4.0 for the word list, Wikidata CC0, the font) |
| `tests/unit/` | Vitest |
| `tests/e2e/` | Playwright, local fixture pages, mocked backend |
| `../shared/review-fixtures/` | JSON cases shared with Desktop's rules |

Tokens live only in the service worker and extension storage. Content scripts never see them.
