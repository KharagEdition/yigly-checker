# Mobile spike: Harper and the Tibetan rules on Android and iOS

Step 8 of the plan "Harper (English) and Tibetan rules in every app". Question: can the two rule
engines the extension and web app run (`shared/basic-check/`) also run on the phones, first in the
apps (step 9), then in the keyboards (step 10)? This is a spike: measurements and a decision, no app
code changed.

Code: `tools/mobile-rules-spike/` (bundle, measurements, a Rust Harper probe). The measurement tools
are not on `main`; they are kept at the tag `spike/mobile-rules-tools-2026-11`:
<https://github.com/KharagEdition/yigly-checker/tree/spike/mobile-rules-tools-2026-11/tools/mobile-rules-spike>.
The shipped bundle build is `tools/rules-bundle/`. Run the spike again from that tag with:

```sh
cd tools/mobile-rules-spike && npm ci
npm run measure            # bundle + QuickJS + V8 (JIT)
npm run measure:jitless    # V8 interpreter only (no JIT, no WebAssembly), the nearest to iOS JSContext
npm run measure:harper-wasm
cd harper-probe && cargo build --release && ./target/release/harper-probe <file-one-text-per-line>
```

Machine: Windows 11, Intel Core Ultra 9 275HX, 32 GB. **A phone is slower:** read the times below as
"desktop"; a mid-range Android phone is roughly 3–5× slower single-threaded. Inputs: the reviewed
Tibetan benchmark (`benchmark/data/grammar/bo.jsonl`, 734 texts, median 237 UTF-16 units, max 1,184)
and the English benchmark (`benchmark/data/grammar/en.jsonl`, 354 texts, average 342 characters).

## Android: built (steps 9.1, 9.2 and 10.1, branch `feat/android-tibetan-rules`)

- **Bundle build:** `tools/rules-bundle/build.mjs` → `shared/rules-bundle/yigly-rules.min.js` (committed,
  an Android assets folder) and `shared/rule-fixtures/tibetan-quick-check.json`. The bundle exposes
  `YiglyRules.tibetanQuickCheck(text)` (`shared/basic-check/quick.ts`: the Tibetan rules on the Tibetan
  runs only) and `YiglyRules.split(text)`. 281,697 B (UTF-8 output; the spike's 380 KB escaped every
  Tibetan letter), 88 KB compressed in the APK. CI's Android job runs `node build.mjs --check`.
- **Engine:** `assistant/rules/TibetanRules.kt`, quickjs-kt **1.0.5** (Apache-2.0, QuickJS MIT). Newer
  quickjs-kt (1.0.6+) is built with Kotlin 2.4, which the app's Hilt/kapt (Kotlin 2.3.21) cannot read,
  and 1.0.16+ needs compileSdk 37: upgrade together with the app's Kotlin. One context per process,
  created on first use off the main thread, freed on `onTrimMemory(BACKGROUND)`. Only ASCII crosses the
  JNI bridge (JNI's modified UTF-8 moved every offset after an emoji).
- **Session:** `CheckSession.setInstant` with the desktop's semantics; on in the editor, the floating
  pill and the keyboard when "Check while typing" is on. Sure fixes only: Android has no card for a
  possible issue with options yet.
- **Measured (JVM unit test, native QuickJS, this desktop):** load 30–290 ms (the higher figure includes
  the test JVM's warm-up), per check mean 31 / p50 24 / p95 92 / max 126 ms over 152 texts, 711-char
  text 58–60 ms, QuickJS heap 1.45 MB. APK: `libquickjs.so` 0.6–0.9 MB per ABI (one ABI per device from
  the AAB) + 88 KB asset. Not measured on a phone.

## Results in one line each

- **Tibetan rules as one JS file: go**, on both platforms, app and keyboard. 380 KB minified (62 KB
  brotli), about 1.3 MB of JS heap, same answers as the extension, 20–80 ms per check in the slowest
  engine we could run here.
- **Harper natively (Rust `harper-core`): go for the Android app only, lazily loaded; no-go for both
  keyboards.** The binary is small (6.4 MB) but Harper needs about **160 MB of memory to start and
  290 MB after real use**, because it builds its dictionary in memory at start-up. The iOS keyboard
  is killed at about 48–70 MB.
- **Harper as WebAssembly in a JS engine: no-go.** QuickJS has no WebAssembly; JavaScriptCore inside an
  iOS app runs without JIT and WebAssembly there is not something to rely on; and harper.js needs even
  more memory (about 340 MB more in node) and a 20.6 MB binary.
- **English in the keyboards stays on the server** (the full check the keyboards use today). A new
  server "quick" endpoint running harper.js would cost the backend about 340 MB per dyno (see below), so
  it is not the default either.

## Measurements

### Tibetan engine + script splitter as one JS bundle

`tools/mobile-rules-spike/entry.ts` → esbuild 0.28.2, one ES2020 IIFE, minified. It sets one global,
`YiglyRules`, with two functions that take a string and return a JSON string (no objects cross the
bridge to Kotlin or Swift): `split(text)` = `splitByScript`, `tibetanCheck(text)` = `tibetanBasicCheck`
(the extension's exact function, which re-exports the backend's engine: still one source of truth).
The bundle uses no host APIs (no `require`, `process`, `window`, `TextEncoder`, `Intl`); it uses Unicode
property escapes in regexes, which QuickJS and JavaScriptCore support.

| | Value |
|---|---|
| Bundle size | 380,133 B minified · 77,841 B gzip · 61,931 B brotli |
| Split contract (`shared/rule-fixtures/script-split.json`) | 21/21 pass in every engine |
| Same answers in QuickJS and V8 | 734/734 identical JSON (1,639 corrections, 208 possible issues) |

| Engine (desktop) | Load bundle | Per check, mean / p50 / p95 / max (ms) | 727-char text (ms, mean) |
|---|---|---|---|
| V8 with JIT (node:vm, bare context) | 14 ms | 3.5 / 2.7 / 9.9 / 14 | 5.7 |
| V8 `--jitless` (interpreter only; stands in for JavaScriptCore in an iOS app) | 12 ms | 8.7 / 6.5 / 26.5 / 33 | 15.0 |
| QuickJS (Bellard QuickJS compiled to WebAssembly, quickjs-emscripten 0.32.0) | 45 ms | 25.6 / 19.5 / 77 / 103 | 42.8 |

QuickJS memory (its own accounting, `computeMemoryUsage`): empty context 84 KB, bundle loaded 888 KB
(91 KB bytecode, ~5,000 objects), after all 734 checks 1,265 KB. That is the JS heap only; the engine
itself adds about 1 MB of native code on Android (QuickJS .so per ABI) and nothing on iOS
(JavaScriptCore is a system framework; its own dirty memory must be measured on a device).

On a phone: native QuickJS is usually faster than this WebAssembly build, and a phone is slower than this
desktop, so expect very roughly 30–150 ms per check on a mid-range Android phone (p95 at the top) and
20–100 ms in JavaScriptCore on an iPhone. That is fine for a check that runs on a background thread
after a typing pause; it is not something to run on every keystroke on the main thread. Load once and
keep the context (load cost 12–45 ms here; QuickJS can also load precompiled bytecode).

### Harper, native (harper-core 3.2.0, Rust)

`tools/mobile-rules-spike/harper-probe`: curated dictionary, curated rules, British English, the 354
English benchmark inputs. Release build, `opt-level = "s"`, LTO, stripped, `panic = "abort"`,
`default-features = false` (no thesaurus, no thread-safety). Built for x86_64 Windows only (see "What
was not measured").

| | Value |
|---|---|
| Binary, stripped | 6.39 MB (6,389,248 B) for the whole program |
| Start-up (dictionary + rules + first lint) | 420 ms; the dictionary alone 330 ms |
| Peak memory after the dictionary is built | 138 MB |
| Peak memory after start-up | 157–165 MB |
| Lint per text, mean / p50 / p95 | 12.2 / 7.4 / 34 ms |
| Slowest text | 760–800 ms on a 48-character text (a rule's lazy set-up on first use); it raised peak memory by 36 MB |
| Memory after all 354 texts (resident, not peak) | 290 MB |
| Lints found | 741 |
| Dependencies | 444 crates on Windows (includes the `burn` ML crates the POS tagger `harper-brill` uses) |

### Harper as WebAssembly (harper.js 3.2.0 in node, for comparison)

| | Value |
|---|---|
| Binary | `harper_wasm_bg.wasm` 20.6 MB (slim build 20.3 MB) |
| Start-up (`setup` + first lint) | 878 ms |
| Lint per text, mean / p50 / p95 / max | 14.9 / 8.8 / 41 / 988 ms |
| Node resident memory | 122 MB before → 465 MB after start-up → 523 MB after 354 texts |
| Lints found | 600 (harper.js's default rule set differs from `LintGroup::new_curated`) |

`node --jitless` has no `WebAssembly` object at all: the measure script failed with "WebAssembly is not
defined". Interpreter-only engines and WebAssembly do not go together in V8; do not plan on them going
together in JavaScriptCore inside an app either.

## Where each engine would plug in

### Android (`Android/YiglyChecker`, one APK: app + IME)

- **The check today:** `assistant/CheckSession.kt` → `runCheck()` calls `AssistantRepository.checkGrammar`
  (`data/repository/AssistantRepositoryImpl.kt` → `YiglyCheckerApi.checkGrammar`, `POST grammar/check-v2`,
  wrapped by `PlanLimitedAssistantRepository`). The answer becomes `ReviewIssue`s through
  `ServerOffsets.toFieldOffsets` and `ReviewIssue.anchor`.
- **The keyboard uses the same code:** `keyboard/ime/KeyboardAssistant.kt` builds an
  `AssistantController` with the same `CheckSession`. So a local engine added behind `CheckSession`
  reaches the app and the IME at once. The IME runs in the app's process: no separate hard cap like
  iOS, but every MB is held while the keyboard is up, and a big keyboard process is the first thing the
  low-memory killer takes.
- **Plug-in:** a `BasicCheck` interface (`splitByScript` + `tibetanCheck` + later `englishCheck`) that
  returns the same `GrammarCheckResponse` shape the server does, so the existing offset and anchor code
  is reused. `CheckSession` shows the local answer at once and replaces it when the server answers
  (what the extension does). The NDK is already pinned (`ndkVersion = "27.3.13750724"`,
  `app/build.gradle.kts`), so a QuickJS or Rust `.so` fits the existing build.
- **QuickJS binding:** `dokar3/quickjs-kt` (Apache-2.0, active, Kotlin Multiplatform with a JVM target,
  so the unit tests can run the real bundle on the JVM) or `HarlonWang/quickjs-wrapper` (Apache-2.0,
  last push July 2025). Both wrap QuickJS (MIT). Prefer quickjs-kt. Not `cashapp/zipline` (built for
  shipping Kotlin/JS code, far more than we need).
- **Harper:** a small Rust crate exposing `lint(text) -> JSON` over JNI, built with `cargo-ndk`
  (Apache-2.0) for `arm64-v8a` and `x86_64`; Kotlin port of `basic.ts`'s lint mapping. Load it only when
  the user checks English text in the app, never in the IME.

### iOS (`iOS/`)

- **The check today lives only in the keyboard.** The app (`App/`) has sign-in, Home (keyboard setup +
  a field to try it), History, Account, Settings; it has no check screen. The check is the keyboard's
  ✨ panel: `Keyboard/AssistantModel.swift` → `api.checkGrammar` (`YiglyCore/API/APIClient.swift`,
  `POST grammar/check-v2`), placed on the text with `CorrectionLocator.place`.
- So for iOS, "apps first" means the keyboard first, unless a check screen is added to the app. The
  keyboard already links `YiglyEnglish` (7.7 MB LatinIME dictionary) and the iOS README warns that
  keyboards are killed silently above roughly 50–60 MB.
- **Plug-in:** a `BasicCheck` type in `YiglyCore` that loads the bundle into one `JSContext`
  (JavaScriptCore, system framework, no licence to add), behind `#if canImport(JavaScriptCore)`.
  `AssistantModel.check` shows its result first, then the server's. `YiglyCore` is tested on Linux in
  docker, where JavaScriptCore does not exist: the JS path needs a macOS test run (or keep the wrapper
  in the keyboard target and test it on the Mac). Swift code that builds the response from JSON is
  testable on Linux.
- **Harper:** no-go in the keyboard (memory). If the app later gets its own check screen, the same Rust
  crate can be built as an XCFramework for `aarch64-apple-ios` on a Mac; not before that screen exists.

## Licences

| Piece | Licence | Note |
|---|---|---|
| Tibetan engine, splitter (`backend/src/utils/tibetan`, `shared/basic-check`) | ours | no third-party code; the bundle contains only these files |
| esbuild 0.28.2 | MIT | build tool only, not shipped |
| QuickJS (Bellard) / quickjs-ng | MIT | GitHub shows "NOASSERTION" for bellard/quickjs; its LICENSE text is MIT |
| quickjs-kt (dokar3) | Apache-2.0 | recommended Android binding |
| quickjs-wrapper (HarlonWang) | Apache-2.0 | alternative |
| quickjs-emscripten 0.32.0 | MIT | spike measurement only, not shipped |
| JavaScriptCore | Apple system framework | nothing to ship |
| harper-core 3.2.0, harper.js 3.2.0 | Apache-2.0 | needs a NOTICE entry where third-party notices are listed |
| harper-core's dependency tree | permissive (MIT/Apache/BSD/Zlib/ISC/Unicode/CC0), plus 4 crates under **MPL-2.0** (`cssparser`, `dtoa-short` via `ammonia`; `colored`; `option-ext`) and `webpki-roots` (CDLA-Permissive-2.0); `r-efi` offers MIT/Apache | MPL-2.0 is file-level: fine in a closed-source app if those files are not modified and the notice says where their source is. No GPL/AGPL. Re-check the Android/iOS target trees when building for real. |
| cargo-ndk | Apache-2.0 | build tool only |

## Go / no-go

| Option | Android app | Android keyboard | iOS app | iOS keyboard |
|---|---|---|---|---|
| (a) Tibetan rules: JS bundle in QuickJS (Android) / JavaScriptCore (iOS) | **Go** | **Go** (same code as the app) | n/a today (no check screen) | **Go**, after a device memory check |
| (b1) Harper native (harper-core via JNI / XCFramework) | **Go, lazy**: load only for English checks, measure on a real 4 GB phone first | **No-go** (160–290 MB) | Later, only if the app gets a check screen | **No-go** (limit ~48–70 MB) |
| (b2) Harper WebAssembly inside a JS engine | No-go (QuickJS has no wasm; androidx JavaScriptSandbox could run it in a WebView process, but with 3× the binary and more memory than native) | No-go | No-go | No-go (JSContext: no JIT; wasm not dependable; memory) |
| (b3) English via a server "quick" endpoint | Possible, not needed for the app if (b1) ships | **Recommended for now: keep the full server check**, no Harper | – | **Same** |
| Port the Tibetan engine to Kotlin/Swift | No-go: about 450 KB of TypeScript (rules and lexicons) plus 130 KB of data; two ports would drift from the backend's rules | | | |

### Memory risk for the iOS keyboard

- Tibetan bundle in JavaScriptCore: JS heap about 1–1.5 MB (QuickJS figure; JSC's will differ), plus the
  380 KB source string and JSC's own per-context memory. Expected low single-digit MB, but **measure with
  Instruments on a device** (the Allocations and VM Tracker "dirty" size of the keyboard process, before
  and after creating the `JSContext` and running a 1,000-character check) before shipping. Create the
  context lazily when the ✨ panel or a Tibetan check first needs it, and drop it on
  `didReceiveMemoryWarning`.
- Harper: 138 MB just to build its dictionary. Even a trimmed rule set keeps the dictionary, so there is
  no configuration of Harper that fits the keyboard. Harper would need a prebuilt, memory-mapped
  dictionary to change this (an upstream change, not a setting).
- The keyboard already holds the 7.7 MB English LatinIME dictionary and the Tibetan prediction model:
  adding the JS bundle is small against that; adding Harper is impossible.

### A backend quick endpoint for English

Not on this branch: the backend has no Harper today. harper.js in node added about 340 MB of resident
memory; a Heroku dyno with 512 MB would not take that next to the API. If the keyboards later need
instant English underlines, run Harper natively (a small Rust service or a Node native addon around
harper-core, about 160–290 MB) on its own dyno, and state the new processing of user text in that PR's
privacy section. Not recommended now: the keyboards already have the full English check.

## What was not measured

- **No Android NDK on this PC** (`%LOCALAPPDATA%\Android\Sdk\ndk` does not exist) and only the
  `x86_64-pc-windows-msvc` Rust target is installed, so harper-core was not built for Android. Not
  installed on purpose (large SDK). An `aarch64-linux-android` `.so` should be close to the 6.4 MB
  measured here (per ABI; an AAB delivers one ABI per device).
- **No Mac**: nothing was built or run for iOS; JavaScriptCore's speed and memory, and whether
  `WebAssembly` exists in a `JSContext` on current iOS, are not verified. The decision does not depend on
  the WebAssembly answer (Harper's memory rules it out in the keyboard either way).
- Native QuickJS was not run (the QuickJS numbers are from its WebAssembly build).
- No phone was used. Every time above is a desktop number.

## Recommended path and effort

### Step 9 — apps

1. **Build step for the bundle** (0.5–1 day): move `entry.ts` + `build.mjs` into `shared/basic-check/`
   as a real build, emit `yigly-rules.js` into `Android/.../assets/` and the iOS keyboard's resources,
   and add a CI check that the copies match the source (so a backend rule change cannot silently skip the
   phones).
2. **Android Tibetan** (2–3 days): `BasicCheck` with quickjs-kt, one long-lived context on a background
   dispatcher, results mapped to `GrammarCheckResponse`, shown first by `CheckSession` and replaced by the
   server's answer; JVM unit tests that run the real bundle against `script-split.json` and a sample of
   `bo.jsonl` (same expected output as the extension's tests).
3. **Android English with Harper** (3–5 days, optional, after a device test): Rust JNI crate,
   `cargo-ndk` in the Android build for `arm64-v8a` + `x86_64`, Kotlin port of `basic.ts`'s mapping and
   the Himalayan word list, lazy load. First measure start-up and memory on a 4 GB phone; if start-up is
   over ~1 s or memory over ~200 MB, drop it and keep English on the server.
4. **iOS**: no app work in step 9 (no check screen). If a check screen is wanted, it is a product
   decision first.

### Step 10 — keyboards

1. **Android IME Tibetan** (1–2 days): already reached through `KeyboardAssistant` → `CheckSession` once
   step 9.2 lands; the work is triggering it as the user types (debounce after a pause, Tibetan runs
   only, background thread) and showing underlines/suggestions in the IME. English stays on the server.
2. **iOS keyboard Tibetan** (2–3 days + 0.5 day Instruments): `JSContext` wrapper, lazy creation, drop on
   memory warning, `AssistantModel` shows the local result first; Swift tests for JSON → corrections on
   Linux, the JS path tested on macOS. Ship only if the device measurement keeps the keyboard well under
   its limit.
3. **English in both keyboards:** keep the server check. Revisit only if Harper upstream gains a
   memory-mapped prebuilt dictionary.

Total for the Tibetan path on both platforms: about 6–9 working days. Harper on the Android app adds
3–5 days and is conditional on a device test.
