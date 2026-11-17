# Yigly Checker — browser extension

Chrome and Edge (Manifest V3), built with [WXT](https://wxt.dev) (MIT) and Preact (MIT).
Plan and decisions: [`docs/extension/BROWSER-EXTENSION-PLAN.md`](../docs/extension/BROWSER-EXTENSION-PLAN.md).

**Merging to `main` publishes nothing.** A store release is a manual step (plan §13).

## Commands

```bash
npm ci                           # install (runs `wxt prepare`)
npm run dev                      # dev build with reload, opens Chromium
npm run typecheck && npm run lint && npm test
NODE_ENV=production npm run build   # .output/chrome-mv3
npx playwright install chromium  # once
npm run e2e                      # loads .output/chrome-mv3 into headless Chromium
```

Dev builds may point at a local backend: `YIGLY_ALLOW_LOCAL=1 YIGLY_API_BASE_URL=http://127.0.0.1:3000 npm run dev`.
Without `YIGLY_ALLOW_LOCAL=1` (and always with `YIGLY_STORE_BUILD=1`) only a public `https` host is accepted (see `src/config-build.ts`). Store uploads: `YIGLY_STORE_BUILD=1 npm run zip` (leaves out the dev key).

## Layout

| Path | What |
|---|---|
| `entrypoints/` | service worker, content script, popup, options, welcome, card frame |
| `src/core/` | pure TypeScript ported from Desktop (offsets, issue rules, session, placement) |
| `src/adapters/` | textarea and contenteditable editor adapters |
| `src/policy/` | fields and sites that are never checked |
| `src/bg/` | API client, token store, cache, sign-in (service worker only) |
| `tests/unit/` | Vitest |
| `tests/e2e/` | Playwright, local fixture pages, mocked backend |
| `../shared/review-fixtures/` | JSON cases shared with Desktop's rules |

Tokens live only in the service worker and extension storage. Content scripts never see them.
