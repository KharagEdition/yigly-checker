# harper-native

The English rule check on Android: [harper-core](https://crates.io/crates/harper-core) (Automattic,
Apache-2.0) behind a small JNI wrapper (`src/lib.rs`), called from Kotlin
(`app/src/main/java/.../assistant/rules/HarperNative.kt`, `DeviceRules.kt`).

- **Same version as harper.js.** `Cargo.toml` pins `harper-core = "=3.2.0"`, the harper.js the web app,
  extension, desktop app and backend pin. Change both together, then regenerate the fixture
  (`cd tools/rules-bundle && node build.mjs`).
- **Same lints.** `Engine` does what harper-wasm 3.2.0's `Linter` does for
  `LocalLinter({ dialect: British }).lint(text, { language: "plaintext" })`: curated dictionary plus the
  added words, curated lint config, plain-English parser, overlaps removed, spans in UTF-16 units.
  Default features off, as harper.js builds it; the `thesaurus` feature only feeds the `BoringWords` rule,
  which is off by default and an `Enhancement` the filter never shows.
- **Same filter.** Nothing of `harper-lints.ts` is ported: the lints go to the QuickJS rules bundle
  (`YiglyRules.basicCheckFromLints`), which runs the shared TypeScript.
- **Proof.** `shared/rule-fixtures/english-basic-check.json` (generated from harper.js and the
  extension's `basicCheck`): `HarperParityTest` (JVM, this crate built for the computer) and
  `HarperDeviceParityTest` (instrumentation, the phone's `.so`) must give the same lints and answers.

## Memory

harper-core keeps its curated dictionaries in process-wide statics: about 240 MB of native heap once
loaded, of which only ~20 MB is freed with the linter (measured on the x86_64 emulator,
`HarperDeviceParityTest`). So the app runs it in its own process, `:english` (`HarperService`, bound by
`RemoteHarper`), which ends after 3 minutes without a check or when the app is low on memory. Phones
with less than 3 GB of RAM, or that report low-RAM, do not run it.

## Build

Gradle builds it (`app/build.gradle.kts`: `buildHarperAndroid` for the APK, `buildHarperHost` for the unit
tests). Once per computer:

```sh
rustup target add aarch64-linux-android x86_64-linux-android
cargo install cargo-ndk --version 4.1.2 --locked
```

and NDK 27.3.13750724 (the `ndkVersion` of the app). `-Pyigly.skipHarper=true` builds the app without it;
the phone then asks the server's quick check for English (`WithServerEnglish.kt`).

`cargo test --release` runs the crate's own tests.
