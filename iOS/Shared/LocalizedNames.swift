import Foundation

/// Names of YiglyCore values (tone, voice, language) in the app language. YiglyCore keeps raw
/// values ("formal", "storyteller", "bo"); the screens never show them `.capitalized`.
/// Compiled into the app and the keyboard (`Shared/`).
enum LocalizedNames {
    /// A Rewrite style / tone raw value ("formal") → "Formal" in the app language.
    static func tone(_ raw: String) -> String {
        switch raw.lowercased() {
        case "improve": return L("Improve")
        case "standard": return L("Standard")
        case "formal": return L("Formal")
        case "simple": return L("Simple")
        case "friendly": return L("Friendly")
        case "academic": return L("Academic")
        case "funny": return L("Funny")
        case "shorter": return L("Shorter")
        case "longer": return L("Longer")
        default: return raw.capitalized
        }
    }

    /// A Humanize voice raw value ("natural", "custom") → its name in the app language.
    static func voice(_ raw: String) -> String {
        switch raw.lowercased() {
        case "natural": return L("Natural")
        case "scholar": return L("Scholar")
        case "storyteller": return L("Storyteller")
        case "concise": return L("Concise")
        case "custom": return L("My voice")
        default: return raw.capitalized
        }
    }

    /// A language code or name ("bo", "tibetan", "hindi") → its name in the app language.
    static func language(_ value: String) -> String {
        switch value.trimmingCharacters(in: .whitespaces).lowercased() {
        case "bo", "bod", "tibetan": return L("Tibetan")
        case "en", "english": return L("English")
        case "hi", "hindi": return L("Hindi")
        case "ne", "nepali": return L("Nepali")
        case "zh", "chinese": return L("Chinese")
        default: return value.capitalized
        }
    }
}
