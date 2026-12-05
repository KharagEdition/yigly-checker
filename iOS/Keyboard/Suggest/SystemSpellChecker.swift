import UIKit
import YiglyCore
import YiglyEnglish

/// Apple's on-device spell checker (`UITextChecker`) behind YiglyCore's `SpellChecker`, for the
/// keyboard's offline spelling alerts (`SpellingAlerts`). Nothing leaves the phone and no memory of
/// ours is used: the checker is the system's. Words the user typed often (`LearnedWords`) and words
/// learned through `UITextChecker.learnWord` are never misspelt.
final class SystemSpellChecker: SpellChecker {
    private let checker = UITextChecker()
    private let language = "en_US"
    private let learned: LearnedWords

    init(learned: LearnedWords = LearnedWords()) {
        self.learned = learned
    }

    /// Answers of this field session: the rules read the whole field again at every typing pause, so
    /// each word is asked once. `forget()` empties it (a new field; a word may have been learned).
    private var known: [String: Bool] = [:]

    func isMisspelled(_ word: String) -> Bool {
        if learned.contains(word) { return false }
        if let answer = known[word] { return answer }
        let range = NSRange(location: 0, length: (word as NSString).length)
        let answer = checker.rangeOfMisspelledWord(in: word, range: range, startingAt: 0,
                                                   wrap: false, language: language).location != NSNotFound
        if known.count >= 2000 { known.removeAll() }
        known[word] = answer
        return answer
    }

    func forget() {
        known.removeAll()
    }

    func guesses(for word: String) -> [String] {
        let range = NSRange(location: 0, length: (word as NSString).length)
        return checker.guesses(forWordRange: range, in: word, language: language) ?? []
    }
}
