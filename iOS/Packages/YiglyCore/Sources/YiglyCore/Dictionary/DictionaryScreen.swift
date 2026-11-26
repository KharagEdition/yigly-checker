import Foundation

/// The rules of the app's "Your dictionary" screen (Settings), kept here so they are tested.
/// The strings are the English keys of `Localizable.strings` (the view looks them up).
public enum DictionaryScreen {
    /// "12 / 1,000"
    public static func countLabel(_ count: Int) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = Locale(identifier: "en_US")
        let n = formatter.string(from: NSNumber(value: count)) ?? "\(count)"
        let max = formatter.string(from: NSNumber(value: PersonalDictionary.Limits.maxWords)) ?? "1000"
        return "\(n) / \(max)"
    }

    /// The words matching the search (any case, either apostrophe), newest first.
    public static func visible(_ words: [String], query: String) -> [String] {
        let q = PersonalDictionary.fold(query.trimmingCharacters(in: .whitespacesAndNewlines))
        let newestFirst = Array(words.reversed())
        guard !q.isEmpty else { return newestFirst }
        return newestFirst.filter { PersonalDictionary.fold($0).range(of: q, options: .literal) != nil }
    }

    /// Why a word was not added, as shown under the field.
    public static func message(for problem: PersonalDictionary.Problem) -> String {
        switch problem {
        case .empty: return "Type a word first."
        case .tooLong: return "That is too long for one word (English 40 letters, Tibetan 64 characters)."
        case .hasSpace: return "Add one word at a time, without spaces."
        case .mixedScript: return "Use one script in a word: English or Tibetan."
        case .unsupportedCharacter: return "A word can have letters, digits and ' - . inside it."
        case .noLetter: return "A word needs at least one letter."
        case .tooManySyllables: return "A Tibetan word can have up to 8 syllables."
        case .listFull: return "Your dictionary is full (1,000 words). Remove a word to add another."
        }
    }
}
