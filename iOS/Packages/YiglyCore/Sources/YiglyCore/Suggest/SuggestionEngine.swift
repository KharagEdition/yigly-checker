import Foundation

public struct Suggestion: Hashable, Sendable {
    public enum Kind: Sendable {
        /// Exactly what the user typed (lets them refuse an autocorrection).
        case verbatim
        /// Completion of the word being typed.
        case completion
        /// Spelling fix for the word being typed.
        case correction
        /// Next word, shown when no word is being typed.
        case prediction
    }

    public let text: String
    public let kind: Kind
    /// The suggestion that will be applied automatically when the word ends.
    public var isAutocorrect: Bool

    public init(_ text: String, kind: Kind, isAutocorrect: Bool = false) {
        self.text = text
        self.kind = kind
        self.isAutocorrect = isAutocorrect
    }
}

/// What the keyboard knows about the text around the cursor.
public struct TypingContext: Equatable, Sendable {
    /// Letters typed so far in the current word ("" right after a space).
    public let currentWord: String
    /// Up to the last two complete words before it, oldest first.
    public let previousWords: [String]
    /// The current word starts a sentence (nothing before it, or `.`, `!`,
    /// `?` or a line break), so next-word prediction uses sentence starts.
    public let startsSentence: Bool

    public init(currentWord: String, previousWords: [String] = [], startsSentence: Bool? = nil) {
        self.currentWord = currentWord
        self.previousWords = previousWords
        self.startsSentence = startsSentence ?? previousWords.isEmpty
    }

    /// Parses the end of `textBeforeCursor`. A word is a run of letters, digits,
    /// apostrophes or in-word hyphens.
    public init(textBeforeCursor: String) {
        func isWordCharacter(_ c: Character) -> Bool {
            c.isLetter || c.isNumber || c == "'" || c == "’" || c == "-"
        }
        let current = String(textBeforeCursor.reversed().prefix(while: isWordCharacter).reversed())
        let rest = textBeforeCursor.dropLast(current.count)
        let words = rest.split(whereSeparator: { !isWordCharacter($0) }).suffix(2).map(String.init)
        let lastMark = rest.last(where: { !$0.isWhitespace || $0.isNewline })
        let startsSentence = lastMark.map { ".!?".contains($0) || $0.isNewline } ?? true
        self.init(currentWord: current, previousWords: words, startsSentence: startsSentence)
    }
}

/// A source of word suggestions and autocorrections for one language.
///
/// English uses `LatinEnglishEngine` (YiglyEnglish), a Swift port of the AOSP
/// LatinIME suggestion core, with Apple's `UITextChecker` as the fallback
/// (`SystemEnglishEngine`, keyboard target).
public protocol SuggestionEngine: AnyObject {
    /// Up to three suggestions for the suggestion bar.
    func suggestions(for context: TypingContext) -> [Suggestion]
    /// The word to substitute automatically when the user ends `word`
    /// (space or punctuation), or nil to leave it alone.
    func autocorrection(for word: String, context: TypingContext) -> String?
    /// Remember a word the user insisted on, so it isn't "corrected" again.
    func learn(_ word: String)
}

public enum WordCase {
    /// Gives `suggestion` the capitalization pattern of what the user typed:
    /// "Teh" -> "The", "TEH" -> "THE", "teh" -> "the".
    public static func match(_ suggestion: String, to typed: String) -> String {
        guard let first = typed.first, !suggestion.isEmpty else { return suggestion }
        if typed.count > 1, typed == typed.uppercased(), typed != typed.lowercased() {
            return suggestion.uppercased()
        }
        if first.isUppercase {
            return suggestion.prefix(1).uppercased() + suggestion.dropFirst()
        }
        return suggestion
    }
}

public enum EditDistance {
    /// Optimal string alignment distance (Damerau–Levenshtein with adjacent
    /// transpositions), case-sensitive, on grapheme clusters.
    public static func between(_ a: String, _ b: String) -> Int {
        let s = Array(a), t = Array(b)
        if s.isEmpty { return t.count }
        if t.isEmpty { return s.count }
        var d = Array(repeating: Array(repeating: 0, count: t.count + 1), count: s.count + 1)
        for i in 0...s.count { d[i][0] = i }
        for j in 0...t.count { d[0][j] = j }
        for i in 1...s.count {
            for j in 1...t.count {
                let cost = s[i - 1] == t[j - 1] ? 0 : 1
                d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
                if i > 1, j > 1, s[i - 1] == t[j - 2], s[i - 2] == t[j - 1] {
                    d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
                }
            }
        }
        return d[s.count][t.count]
    }
}
