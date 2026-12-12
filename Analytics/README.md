# Yigly Analytics (staff dashboard)

Yigly's own Mixpanel-style dashboard (plan [`docs/analytics/ANALYTICS-PLAN.md`](../docs/analytics/ANALYTICS-PLAN.md)
§7). Staff only. Vite + React + TypeScript, Chart.js for time series, TanStack Query for data.

- **Data:** never touches BigQuery or Firestore. It calls the backend's `GET /v1/admin/analytics/*`
  with the staff member's Firebase ID token. Shapes: [`shared/analytics-contract`](../shared/analytics-contract/index.ts).
- **Sign-in:** Google through Firebase Auth. The backend decides who is staff (`analyst`, `admin`,
  `owner`); the app only hides UI from what `/me` returns. No admin key or other secret is in the
  bundle: every `VITE_*` value is public.
- **Session:** sign-in lasts until the browser closes (session persistence). Signing out, or the
  backend refusing a fresh token, clears all cached data.
- **Charts:** one series per chart in Yigly blue, sequential blue for heatmaps, every value also as
  text or a tooltip. Red and green appear only on a user's own text (COLORS.md).
- **Security:** strict CSP, `noindex`, no framing (headers in `dist/_headers`, built from the env by
  `csp.ts`). ESLint forbids `innerHTML` and `dangerouslySetInnerHTML`.

## Screens

| Screen | State |
|---|---|
| Overview: KPI row (vs previous 7 days, sparklines), attention list, checks per day | built |
| Funnel: visit → paid, filters (platform, IP country, source, sign-up week) in the URL, A/B verdicts | built |
| Where visitors come from: website visits by channel (search, AI assistants, social, campaign, other sites, direct) with a daily trend, top sources, top landing pages and utm campaigns; per row how many visits used the free try, hit its limit, started sign-up or chose a sign-in method. Period and channel in the URL. A visit is never linked to a later sign-in (the website starts new ids at sign-in) | built |
| Users: search (sent as a POST body and kept out of the URL, since it is often an email), per-user page with words, checks, health reasons, stated profile vs IP country, IP/location history, risk flags, feedback, paged timeline | built |
| "View text" on a check (owner/admin only): asks for a reason, the backend logs the read; text is kept only in the open dialog | built |
| Retention & churn: weekly cohort heatmap (average uses only cohorts old enough), at-risk list with each point lost explained | built |
| Rules vs AI: per language agreement / possible false alarms / coverage / accept rates, rules to review (worst false-alarm share first), what the rules miss | built |
| Who & where: stated vs IP country, median latency country × UTC hour heatmap, demographics | built |
| Bots & abuse: risk flags per IP and account with the rule and evidence | built |
| Usage & cost: words and AI cost per day, by plan (cost per user and per 1,000 words), feature, platform; users near a limit | built |
| Errors: app errors, AI failures and server 5xx (three charts, never one dual-axis chart), by code/version/provider/endpoint | built |
| Payments: placeholder with the apps' plan/purchase events until billing exists (plan §8) | built |
| Speed: AI latency p50/p90/p95/p99 per day (small multiples), within 1/3/10 s, failed and gave-up (499) rates, by task / language / length / app / model, day-of-week × hour heatmaps, Step 3 chunks and streaming | built |
| AI providers: per answering model and first model tried, hedge fired/won, fall-back, model × hour heatmap | built |
| Waiting & after: how long people wait, gave-up per day, by app; what people did after fast vs slow/failed answers; did people with many slow answers come back | built |

What each speed chart shows, its source fields and how to read it: [`docs/SPEED-DASHBOARD.md`](docs/SPEED-DASHBOARD.md).

## Develop

```powershell
cd Analytics
npm ci
copy .env.example .env.local   # VITE_DATA_SOURCE=sample works with no backend
npm run dev                    # http://localhost:5180
```

`VITE_DATA_SOURCE=sample` shows built-in made-up data with no sign-in, and every page says SAMPLE.
For real data set `VITE_DATA_SOURCE=api`, `VITE_API_BASE_URL` (your local backend, e.g.
`http://localhost:3000`) and the four `VITE_FIREBASE_*` values (Firebase console → Project settings →
Your apps → Web app; the same public values the website uses). Add `localhost` to Firebase Auth's
authorized domains if it is not there.

```powershell
npm run typecheck
npm run lint
npm test          # Vitest: data shaping, A/B maths, auth and API client handling, CSP
npm run build     # needs the api env vars, or VITE_DATA_SOURCE=sample
npm run preview   # serves dist/ under the production CSP on http://localhost:5181
```

The `bash .github/scripts/pr-gate.sh local` gate does not cover `Analytics/` yet; until the gate PR
lands (it adds an `analytics` area), run the five commands above before every PR.

## Code map

```
src/config.ts            env → config (https-only API URL, sample vs api)
src/auth/                Firebase wrapper, AuthProvider (sign-in → /me → access), access rules
src/api/client.ts        fetch with ID token; 401 → fresh token, retry once → sign out; error envelope
src/api/provider.ts      DataProvider interface + the real API implementation
src/api/sample/          sample-data provider (same contract, deterministic)
src/api/hooks.ts         TanStack Query hooks (cache keyed by data source and staff uid)
src/lib/                 pure logic with tests: format, deltas, A/B test, funnel shaping, routes
src/components/, screens/ UI
csp.ts                   security headers for Netlify and `vite preview`
```

## Deploy (for the owner; not set up yet)

Its own Netlify site, separate from the website:

1. Netlify → Add new site → Import from GitHub → this repo. **Base directory:** `Analytics`. Build
   command and publish folder come from `Analytics/netlify.toml` (`npm ci && npm run build`, `dist`).
2. Site → Environment variables: `VITE_DATA_SOURCE=api`, `VITE_API_BASE_URL=<backend URL>`,
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_APP_ID` (public values, same as the website's `NEXT_PUBLIC_FIREBASE_*`).
   The build refuses Netlify's production context with sample data or a localhost API URL.
3. Firebase console → Authentication → Settings → Authorized domains: add the new site's domain.
4. Backend: allow the site's origin in CORS for `/v1/admin/analytics/*` (backend PR).
5. Optional: Netlify → Site → Access control → password or Netlify Identity in front, as a second lock.
6. Check after the first deploy: response headers show the CSP and `X-Robots-Tag: noindex`; sign-in
   with a non-staff Google account shows "No access".

Until the gate PR adds `Analytics/` to CI, a push to `main` does not build or deploy this app from
GitHub Actions; Netlify's own Git integration (step 1) builds it.
