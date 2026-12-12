# YiglyChecker

YiglyChecker is a Grammarly-style writing assistant built **Tibetan-first** (བོད་ཡིག), with English and other languages as well. It corrects grammar, spelling and punctuation, adjusts tone, translates, and generates content. Tibetan support includes tsheg (་) placement, syllable structure and honorific register.

## Repository layout

| Path | What it is |
|---|---|
| `backend/` | REST + SSE API (Node 20, Express, TypeScript). Holds all AI logic. See [`backend/PROJECT_SPEC.md`](backend/PROJECT_SPEC.md). |
| `Android/YiglyChecker/` | Android app (Kotlin, Jetpack Compose). The main product. |
| `Web/landing/` | Marketing site plus a `/writing` web editor (Next.js 15, Firebase Auth). |
| `iOS/` | Placeholder, not started. |

## How it works

**Android.** Besides the in-app screens, an **Accessibility Service** watches text fields in other apps and shows a floating button while you type. Tapping it sends the field's text to the API and shows the corrections in a bottom sheet, which can write the fixed text back into the field. The service needs the accessibility and "display over other apps" permissions.

**Backend request pipeline** (e.g. `POST /v1/grammar/check-v2`):

1. **Auth.** Google sign-in through Firebase. The backend verifies the Firebase ID token and issues its own JWT access/refresh pair.
2. **Guards.** In order: JWT check, account blocklist, per-user rate limit, Zod validation, then a daily **token-quota reservation**. The reservation is corrected with real usage after the AI call.
3. **Grammar engine.**
   1. Sanitize the input and reject gibberish locally.
   2. Detect the language.
   3. Optionally pre-check English with LanguageTool.
   4. Otherwise call the LLM, with a Redis cache and a concurrency limit. The model returns only the fixed text, and the server **diffs** it against the original to rebuild per-error corrections with character offsets.
4. **Providers.** Gemini by default; OpenAI and Anthropic can be swapped in per task via `backend/src/config/models.ts`.

Other endpoints: tone adjustment, translation, streaming content generation, documents, user quota/stats, and `/admin/*` (protected by an `X-Admin-Key` header). Interactive API docs are served at `/docs`.

## Local development

### Backend

```bash
cd backend
cp .env.example .env   # set JWT_SECRET, Firebase credentials, and an AI key
npm install
npm run dev            # http://localhost:3000, docs at /docs
```

In `NODE_ENV=development`, `POST /dev/token` issues a test JWT without Firebase.

```bash
npm run typecheck && npm run lint && npm test -- tests/unit
```

`npm run eval` and `npm run benchmark` call real AI providers and need API keys.

### Web

```bash
cd Web/landing
npm install
npm run dev            # http://localhost:3000 (start the backend on another port, or point at prod)
```

Set the `NEXT_PUBLIC_FIREBASE_*` variables. Set `NEXT_PUBLIC_API_BASE_URL` to use a backend other than production.

### Android

Open `Android/YiglyChecker` in Android Studio (JDK 17+, Android SDK; minSdk 26). The API base URL is set per build type in `app/build.gradle.kts`. UI strings are localized in English, Tibetan (`values-bo`), French and Hindi.

```bash
./gradlew :app:assembleDebug
```

## Deployment

- **How it ships:** work merges into `develop`; the `develop → main` pull request runs the checks once; a push to `main` runs the **Release** workflow (`.github/workflows/release.yml`), which ships each area that changed. See [`.github/README.md`](.github/README.md).
- **API:** a Docker image on **Heroku** (`yiglychecker-api`).
- **Web:** `Web/landing` on Netlify.
- **Android:** a signed bundle to the Play internal track, version numbered automatically; promoted to alpha, beta or production by hand from the same workflow.
- **iOS:** a signed build to TestFlight, built on GitHub Actions; App Store review from a manual run ([`docs/engineering/IOS-RELEASE.md`](docs/engineering/IOS-RELEASE.md)).
- **Browser extension:** each release uploads a Chrome Web Store draft; review from a manual run.
- **Mac:** a signed, notarized universal DMG in a draft GitHub Release; published from a manual run.
- **Windows:** the installer is built on a maintainer's PC and published with the website.
- One-time store setup: [`docs/engineering/STORE-RELEASE-SETUP.md`](docs/engineering/STORE-RELEASE-SETUP.md).

## Privacy

User text is sent to the backend and to the configured AI provider to produce suggestions. It is not processed on-device. Do not paste sensitive personal or financial information.
