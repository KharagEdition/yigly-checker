import Foundation

/// The account's writing preferences (`profile.preferences`), cached in the App
/// Group's UserDefaults. The app writes them after loading or saving the profile;
/// the keyboard reads them to open Rewrite on `rewriteStyle` and Translate on `translateTo`.
public struct SharedPreferencesStore {
    static let key = "writingPreferences"

    private let defaults: UserDefaults?

    /// The App Group suite shared by the app and the keyboard.
    public init(defaults: UserDefaults? = UserDefaults(suiteName: AppConfig.appGroupID)) {
        self.defaults = defaults
    }

    public func load() -> Profile.Preferences? {
        guard let data = defaults?.data(forKey: Self.key) else { return nil }
        return try? JSONDecoder().decode(Profile.Preferences.self, from: data)
    }

    public func save(_ preferences: Profile.Preferences?) {
        guard let preferences, let data = try? JSONEncoder().encode(preferences) else {
            defaults?.removeObject(forKey: Self.key)
            return
        }
        defaults?.set(data, forKey: Self.key)
    }

    /// Merges a just-saved change, the same way the server merges preferences.
    public func merge(_ change: Profile.Preferences) {
        save((load() ?? Profile.Preferences()).merging(change))
    }

    public func clear() { save(nil) }
}

public extension Profile.Preferences {
    /// Spec defaults (docs/design/PROFILE.md, "Writing preferences").
    static let defaultRewriteStyle = "simple"
    static let defaultTranslateTo = "tibetan"
    static let rewriteStyles = ["simple", "formal", "standard", "friendly", "shorter", "longer", "academic", "funny"]
    static let translateLanguages = ["tibetan", "english", "hindi", "nepali", "chinese"]

    /// Fields set in `change` win; the rest are kept.
    func merging(_ change: Profile.Preferences) -> Profile.Preferences {
        Profile.Preferences(
            interfaceLanguage: change.interfaceLanguage ?? interfaceLanguage,
            rewriteStyle: change.rewriteStyle ?? rewriteStyle,
            translateTo: change.translateTo ?? translateTo,
            autoCheck: change.autoCheck ?? autoCheck,
            voiceSample: change.voiceSample ?? voiceSample)
    }

    /// The style Rewrite opens on (selected, not run): `rewriteStyle`, else Simple.
    var tone: Tone {
        rewriteStyle.flatMap(Tone.init(rawValue:)) ?? Tone(rawValue: Self.defaultRewriteStyle)!
    }

    /// The target Translate opens on, as the backend's `targetLang`: "bo" and "en"
    /// for Tibetan and English (the keyboard's chips), other names as they are
    /// (the backend accepts "hindi", "nepali", …). Tibetan text defaults to English
    /// when the preference is Tibetan.
    func translateTarget(for text: String?) -> String {
        let code = Self.languageCode(translateTo ?? Self.defaultTranslateTo)
        // Same test as the backend's translation service: any Tibetan-block character.
        if code == "bo", let text, text.unicodeScalars.contains(where: { (0x0F00...0x0FFF).contains($0.value) }) {
            return "en"
        }
        return code
    }

    /// "tibetan" → "bo", "english" → "en", anything else lower-cased as it is.
    static func languageCode(_ name: String) -> String {
        switch name.trimmingCharacters(in: .whitespaces).lowercased() {
        case "tibetan", "bo", "bod": return "bo"
        case "english", "en": return "en"
        case let other: return other.isEmpty ? "bo" : other
        }
    }
}
