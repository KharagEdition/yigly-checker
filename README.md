# YiglyCheckers

YiglyChecker is a smart writing assistant for Android that helps users write better English (and other languages) by correcting grammar, adjusting tone, and translating text. It's designed to be fast and easy to use — paste or type text, get suggested improvements, and apply them with one tap.

## Key features

- Grammar correction: Fix common grammar, punctuation, and spelling mistakes with clear explanations and suggested edits.
- Tone adjustment: Rewrite sentences to match different tones (e.g., professional, casual, friendly, concise) while preserving meaning.
- Translation: Translate text between multiple languages while keeping context and tone intact.
- Sentence rewriting & suggestions: Get alternate phrasings and synonyms to improve clarity and style.
- In-app preview: See suggested changes inline before applying them.

## How it works (user-facing)

1. Enter or paste text in the editor.
2. Select the operation you want: Grammar, Tone, or Translate.
3. Review suggested edits and tap to accept or reject each suggestion.
4. Copy the improved text back to your clipboard or share it to another app.

## Supported languages

YiglyChecker supports English corrections and translations for a broad set of languages. Supported language list and specific language pairs may vary depending on the integrated language models or translation engines. Check the app settings for the current list.

## Privacy & security

- Your text is processed to generate suggestions. Depending on the configuration and available local models, processing may occur on-device or on a backend service.
- Do not paste highly sensitive personal or financial information unless you understand where the text is being processed. You can review and change processing or telemetry settings inside the app.
- We recommend adding a clear privacy policy for production use and disclosing any external services (APIs) used for language processing.

## Quick start (users)

- Install the app from the Play Store (when published) or sideload a debug build from this repository.
- Paste or type your text and choose an action.
- Accept or tweak suggestions, then copy or share the result.

## Developer setup (build from source)

Prerequisites:

- JDK 11+ and Android SDK
- Android Studio (recommended)

To open and build the app:

1. Open the `Android/YiglyChecker` folder in Android Studio.
2. Let Gradle sync and install any required SDK components.
3. Build and run on a device or emulator.

From the command line (macOS / zsh):

```bash
# Build a debug APK
./gradlew :app:assembleDebug

# Install the debug APK on a connected device
./gradlew :app:installDebug
```

Notes:

- The repository already contains a `google-services.json` in `app/` for Google services configuration. Replace it if you need different credentials.
- If translation or advanced language processing requires API keys (third-party services), configure them securely and avoid committing secrets to the repo.

## Configuration

- Look for any feature flags, API keys, or model settings under `app/src/main/res/` or in Gradle properties. Keep sensitive values out of source control and use environment-specific config or Android's resource overlays.

## Contributing

Contributions are welcome. A suggested workflow:

1. Fork the repository.
2. Create a feature branch with a clear name.
3. Add tests for new behavior where appropriate.
4. Open a pull request describing your changes.

Please follow the existing code style and include a short summary of your changes in the PR.

## Troubleshooting

- If Gradle sync fails, open the project in Android Studio and install suggested SDK components.
- If you see missing API keys or translation features not working, check the app configuration and `google-services.json`.

## License

This project is provided under the MIT License — add a `LICENSE` file to the repo to make the license explicit.

---

If you want, I can also add a short privacy policy template, example configuration for API keys, or a Play Store release checklist. Tell me which you'd like next.
