import Foundation

/// One language Translate offers: `code` is what is sent as `targetLang` / `sourceLang` (the
/// lower-case English name, e.g. "nepali"; the server knows each one, backend `language-names.ts`).
public struct TranslationLanguage: Equatable, Hashable, Identifiable, Sendable {
    public let code: String
    public let name: String
    public let nativeName: String
    public let rtl: Bool

    public var id: String { code }

    public init(code: String, name: String, nativeName: String, rtl: Bool = false) {
        self.code = code
        self.name = name
        self.nativeName = nativeName
        self.rtl = rtl
    }

    /// The suggested languages have a name in the app language (Tibetan: བོད་ཡིག, དབྱིན་ཡིག …): this
    /// is their English key for `L`. The others are nil and show `name`, with `nativeName` next to
    /// it in the picker (Android `languageNameRes` / `label`).
    public var labelKey: String? {
        TranslationLanguages.suggestedCodes.contains(code) ? name : nil
    }
}

/// The translation languages of `shared/languages/languages.json` (A to Z by English name): the
/// same list as Android's `LanguageRepository`, the website and the extension.
/// `TranslationLanguagesTests` checks this copy against the JSON file.
public enum TranslationLanguages {
    /// Shown first in the picker, in this order.
    public static let suggestedCodes = ["english", "tibetan", "hindi", "nepali", "chinese", "french", "spanish"]

    public static var suggested: [TranslationLanguage] { suggestedCodes.compactMap { language(code: $0) } }

    /// Languages whose English or own-script name contains `query` (case and accents ignored);
    /// every language for a blank query.
    public static func search(_ query: String) -> [TranslationLanguage] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return all }
        let options: String.CompareOptions = [.caseInsensitive, .diacriticInsensitive]
        return all.filter {
            $0.name.range(of: q, options: options) != nil || $0.nativeName.range(of: q, options: options) != nil
        }
    }

    /// By code, ignoring case. The ISO codes the app used before ("bo", "en") find Tibetan and English.
    public static func language(code: String) -> TranslationLanguage? {
        let key = code.trimmingCharacters(in: .whitespaces).lowercased()
        let name: String
        switch key {
        case "bo", "bod", "tib": name = "tibetan"
        case "en", "eng": name = "english"
        default: name = key
        }
        return all.first { $0.code == name }
    }

    // Both are in the list (TranslationLanguagesTests).
    public static var tibetan: TranslationLanguage { language(code: "tibetan")! }
    public static var english: TranslationLanguage { language(code: "english")! }

    public static let all: [TranslationLanguage] = [
        TranslationLanguage(code: "afrikaans", name: "Afrikaans", nativeName: "Afrikaans"),
        TranslationLanguage(code: "albanian", name: "Albanian", nativeName: "Shqip"),
        TranslationLanguage(code: "amharic", name: "Amharic", nativeName: "አማርኛ"),
        TranslationLanguage(code: "arabic", name: "Arabic", nativeName: "العربية", rtl: true),
        TranslationLanguage(code: "armenian", name: "Armenian", nativeName: "Հայերեն"),
        TranslationLanguage(code: "assamese", name: "Assamese", nativeName: "অসমীয়া"),
        TranslationLanguage(code: "azerbaijani", name: "Azerbaijani", nativeName: "Azərbaycanca"),
        TranslationLanguage(code: "basque", name: "Basque", nativeName: "Euskara"),
        TranslationLanguage(code: "belarusian", name: "Belarusian", nativeName: "Беларуская"),
        TranslationLanguage(code: "bengali", name: "Bengali", nativeName: "বাংলা"),
        TranslationLanguage(code: "bosnian", name: "Bosnian", nativeName: "Bosanski"),
        TranslationLanguage(code: "bulgarian", name: "Bulgarian", nativeName: "Български"),
        TranslationLanguage(code: "burmese", name: "Burmese", nativeName: "မြန်မာ"),
        TranslationLanguage(code: "catalan", name: "Catalan", nativeName: "Català"),
        TranslationLanguage(code: "cebuano", name: "Cebuano", nativeName: "Cebuano"),
        TranslationLanguage(code: "chinese", name: "Chinese", nativeName: "中文"),
        TranslationLanguage(code: "chinese (traditional)", name: "Chinese (Traditional)", nativeName: "繁體中文"),
        TranslationLanguage(code: "croatian", name: "Croatian", nativeName: "Hrvatski"),
        TranslationLanguage(code: "czech", name: "Czech", nativeName: "Čeština"),
        TranslationLanguage(code: "danish", name: "Danish", nativeName: "Dansk"),
        TranslationLanguage(code: "dutch", name: "Dutch", nativeName: "Nederlands"),
        TranslationLanguage(code: "dzongkha", name: "Dzongkha", nativeName: "རྫོང་ཁ"),
        TranslationLanguage(code: "english", name: "English", nativeName: "English"),
        TranslationLanguage(code: "estonian", name: "Estonian", nativeName: "Eesti"),
        TranslationLanguage(code: "filipino", name: "Filipino", nativeName: "Filipino"),
        TranslationLanguage(code: "finnish", name: "Finnish", nativeName: "Suomi"),
        TranslationLanguage(code: "french", name: "French", nativeName: "Français"),
        TranslationLanguage(code: "galician", name: "Galician", nativeName: "Galego"),
        TranslationLanguage(code: "georgian", name: "Georgian", nativeName: "ქართული"),
        TranslationLanguage(code: "german", name: "German", nativeName: "Deutsch"),
        TranslationLanguage(code: "greek", name: "Greek", nativeName: "Ελληνικά"),
        TranslationLanguage(code: "gujarati", name: "Gujarati", nativeName: "ગુજરાતી"),
        TranslationLanguage(code: "hausa", name: "Hausa", nativeName: "Hausa"),
        TranslationLanguage(code: "hebrew", name: "Hebrew", nativeName: "עברית", rtl: true),
        TranslationLanguage(code: "hindi", name: "Hindi", nativeName: "हिन्दी"),
        TranslationLanguage(code: "hungarian", name: "Hungarian", nativeName: "Magyar"),
        TranslationLanguage(code: "icelandic", name: "Icelandic", nativeName: "Íslenska"),
        TranslationLanguage(code: "igbo", name: "Igbo", nativeName: "Igbo"),
        TranslationLanguage(code: "indonesian", name: "Indonesian", nativeName: "Bahasa Indonesia"),
        TranslationLanguage(code: "irish", name: "Irish", nativeName: "Gaeilge"),
        TranslationLanguage(code: "italian", name: "Italian", nativeName: "Italiano"),
        TranslationLanguage(code: "japanese", name: "Japanese", nativeName: "日本語"),
        TranslationLanguage(code: "javanese", name: "Javanese", nativeName: "Basa Jawa"),
        TranslationLanguage(code: "kannada", name: "Kannada", nativeName: "ಕನ್ನಡ"),
        TranslationLanguage(code: "kazakh", name: "Kazakh", nativeName: "Қазақша"),
        TranslationLanguage(code: "khmer", name: "Khmer", nativeName: "ខ្មែរ"),
        TranslationLanguage(code: "korean", name: "Korean", nativeName: "한국어"),
        TranslationLanguage(code: "kurdish", name: "Kurdish", nativeName: "Kurdî"),
        TranslationLanguage(code: "kyrgyz", name: "Kyrgyz", nativeName: "Кыргызча"),
        TranslationLanguage(code: "lao", name: "Lao", nativeName: "ລາວ"),
        TranslationLanguage(code: "latin", name: "Latin", nativeName: "Latina"),
        TranslationLanguage(code: "latvian", name: "Latvian", nativeName: "Latviešu"),
        TranslationLanguage(code: "lithuanian", name: "Lithuanian", nativeName: "Lietuvių"),
        TranslationLanguage(code: "macedonian", name: "Macedonian", nativeName: "Македонски"),
        TranslationLanguage(code: "malay", name: "Malay", nativeName: "Bahasa Melayu"),
        TranslationLanguage(code: "malayalam", name: "Malayalam", nativeName: "മലയാളം"),
        TranslationLanguage(code: "maltese", name: "Maltese", nativeName: "Malti"),
        TranslationLanguage(code: "marathi", name: "Marathi", nativeName: "मराठी"),
        TranslationLanguage(code: "mongolian", name: "Mongolian", nativeName: "Монгол"),
        TranslationLanguage(code: "nepali", name: "Nepali", nativeName: "नेपाली"),
        TranslationLanguage(code: "norwegian", name: "Norwegian", nativeName: "Norsk"),
        TranslationLanguage(code: "odia", name: "Odia", nativeName: "ଓଡ଼ିଆ"),
        TranslationLanguage(code: "pashto", name: "Pashto", nativeName: "پښتو", rtl: true),
        TranslationLanguage(code: "persian", name: "Persian", nativeName: "فارسی", rtl: true),
        TranslationLanguage(code: "polish", name: "Polish", nativeName: "Polski"),
        TranslationLanguage(code: "portuguese", name: "Portuguese", nativeName: "Português"),
        TranslationLanguage(code: "punjabi", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ"),
        TranslationLanguage(code: "romanian", name: "Romanian", nativeName: "Română"),
        TranslationLanguage(code: "russian", name: "Russian", nativeName: "Русский"),
        TranslationLanguage(code: "sanskrit", name: "Sanskrit", nativeName: "संस्कृतम्"),
        TranslationLanguage(code: "serbian", name: "Serbian", nativeName: "Српски"),
        TranslationLanguage(code: "sindhi", name: "Sindhi", nativeName: "سنڌي", rtl: true),
        TranslationLanguage(code: "sinhala", name: "Sinhala", nativeName: "සිංහල"),
        TranslationLanguage(code: "slovak", name: "Slovak", nativeName: "Slovenčina"),
        TranslationLanguage(code: "slovenian", name: "Slovenian", nativeName: "Slovenščina"),
        TranslationLanguage(code: "somali", name: "Somali", nativeName: "Soomaali"),
        TranslationLanguage(code: "spanish", name: "Spanish", nativeName: "Español"),
        TranslationLanguage(code: "swahili", name: "Swahili", nativeName: "Kiswahili"),
        TranslationLanguage(code: "swedish", name: "Swedish", nativeName: "Svenska"),
        TranslationLanguage(code: "tajik", name: "Tajik", nativeName: "Тоҷикӣ"),
        TranslationLanguage(code: "tamil", name: "Tamil", nativeName: "தமிழ்"),
        TranslationLanguage(code: "telugu", name: "Telugu", nativeName: "తెలుగు"),
        TranslationLanguage(code: "thai", name: "Thai", nativeName: "ไทย"),
        TranslationLanguage(code: "tibetan", name: "Tibetan", nativeName: "བོད་སྐད་"),
        TranslationLanguage(code: "turkish", name: "Turkish", nativeName: "Türkçe"),
        TranslationLanguage(code: "turkmen", name: "Turkmen", nativeName: "Türkmençe"),
        TranslationLanguage(code: "ukrainian", name: "Ukrainian", nativeName: "Українська"),
        TranslationLanguage(code: "urdu", name: "Urdu", nativeName: "اردو", rtl: true),
        TranslationLanguage(code: "uyghur", name: "Uyghur", nativeName: "ئۇيغۇرچە", rtl: true),
        TranslationLanguage(code: "uzbek", name: "Uzbek", nativeName: "Oʻzbekcha"),
        TranslationLanguage(code: "vietnamese", name: "Vietnamese", nativeName: "Tiếng Việt"),
        TranslationLanguage(code: "welsh", name: "Welsh", nativeName: "Cymraeg"),
        TranslationLanguage(code: "xhosa", name: "Xhosa", nativeName: "isiXhosa"),
        TranslationLanguage(code: "yoruba", name: "Yoruba", nativeName: "Yorùbá"),
        TranslationLanguage(code: "zulu", name: "Zulu", nativeName: "isiZulu"),
    ]
}

/// Translate's "from → to" pair (F4): what it opens on, picking either side, and swapping.
/// Same rules as Android's `AssistantController` (`defaultPair`, `selectSource`, `selectTarget`,
/// `swapLanguages`).
public struct TranslatePair: Equatable, Sendable {
    public let source: TranslationLanguage
    public let target: TranslationLanguage

    public init(source: TranslationLanguage, target: TranslationLanguage) {
        self.source = source
        self.target = target
    }

    /// Tibetan text is from Tibetan, anything else from English. The target is the account's
    /// "Translate to" (`preferences.translateTo`, Tibetan by default) unless that is the source:
    /// then the other of Tibetan and English.
    public static func opening(text: String, translateTo: String?) -> TranslatePair {
        let tibetan = TranslationLanguages.tibetan
        let english = TranslationLanguages.english
        let source = text.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) } ? tibetan : english
        let preferred = translateTo.flatMap(TranslationLanguages.language(code:)) ?? tibetan
        let target: TranslationLanguage
        if preferred.code != source.code {
            target = preferred
        } else {
            target = source.code == tibetan.code ? english : tibetan
        }
        return TranslatePair(source: source, target: target)
    }

    /// Picks the language to translate from; picking the current target swaps the pair. Nil when
    /// nothing changes (no new request).
    public func choosingSource(_ language: TranslationLanguage) -> TranslatePair? {
        guard language.code != source.code else { return nil }
        let newTarget = language.code == target.code ? source : target
        return TranslatePair(source: language, target: newTarget)
    }

    /// Picks the language to translate to; picking the current source swaps the pair. Nil when
    /// nothing changes.
    public func choosingTarget(_ language: TranslationLanguage) -> TranslatePair? {
        guard language.code != target.code else { return nil }
        let newSource = language.code == source.code ? target : source
        return TranslatePair(source: newSource, target: language)
    }

    /// The swap button. On Android the translation (if any) then becomes the text to translate back.
    public var swapped: TranslatePair { TranslatePair(source: target, target: source) }
}
