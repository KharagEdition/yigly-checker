import Foundation

/// The rules of the app's "Your dictionary" screen (Settings), kept here so they are tested.
/// The strings are the English keys of `Localizable.strings` (the view looks them up).
public enum DictionaryScreen {
    /// "12 / 100" with the account's limit (`DictionaryStore.limit`). After a downgrade the list
    /// may be over it: "120 / 100".
    public static func countLabel(_ count: Int, limit: Int) -> String {
        "\(number(count)) / \(number(limit))"
    }

    /// "5,000"
    static func number(_ value: Int) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = Locale(identifier: "en_US")
        return formatter.string(from: NSNumber(value: value)) ?? "\(value)"
    }

    /// The `list_full` message's format key; `%@` is the account's limit.
    public static let listFullFormat =
        "Your dictionary is full (%@ words on your plan). Remove a word to add another."

    /// Why a word was not added, in the app's language: `text` translates the key and fills the
    /// account's limit into the list_full message (`AppLanguage.textFormat` in the app).
    public static func message(for problem: PersonalDictionary.Problem, limit: Int,
                               text: TextFormat = TextFormatting.english) -> String {
        problem == .listFull ? text(listFullFormat, [number(limit)]) : text(message(for: problem), [])
    }

    /// The words matching the search (any case, either apostrophe), newest first.
    public static func visible(_ words: [String], query: String) -> [String] {
        let q = PersonalDictionary.fold(query.trimmingCharacters(in: .whitespacesAndNewlines))
        let newestFirst = Array(words.reversed())
        guard !q.isEmpty else { return newestFirst }
        return newestFirst.filter { PersonalDictionary.fold($0).range(of: q, options: .literal) != nil }
    }

    /// Why a word was not added, as the English key (list_full: its format,
    /// `listFullFormat`; show it with `message(for:limit:text:)`).
    public static func message(for problem: PersonalDictionary.Problem) -> String {
        switch problem {
        case .empty: return "Type a word first."
        case .tooLong: return "That is too long for one word (English 40 letters, Tibetan 64 characters)."
        case .hasSpace: return "Add one word at a time, without spaces."
        case .mixedScript: return "Use one script in a word: English or Tibetan."
        case .unsupportedCharacter: return "A word can have letters, digits and ' - . inside it."
        case .noLetter: return "A word needs at least one letter."
        case .tooManySyllables: return "A Tibetan word can have up to 8 syllables."
        case .listFull: return listFullFormat
        }
    }
}
