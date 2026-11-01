import UIKit
import YiglyCore

/// English suggestions from Apple's on-device spell checker (`UITextChecker`).
///
/// This is the v1 engine: free, offline, no Full Access needed. Its limits:
/// completions come back alphabetically (we re-rank by learned use and length),
/// it doesn't know which keys are neighbours, and it can't predict the next
/// word. The planned upgrade is the AOSP LatinIME suggestion core behind the
/// same `SuggestionEngine` protocol (see iOS/README.md).
final class SystemEnglishEngine: SuggestionEngine {
    private let checker = UITextChecker()
    private let language = "en_US"
    private let learned: LearnedWords

    init(learned: LearnedWords = LearnedWords()) {
        self.learned = learned
    }

    func suggestions(for context: TypingContext) -> [Suggestion] {
        let word = context.currentWord
        guard !word.isEmpty, word.contains(where: \.isLetter) else { return [] }

        var result: [Suggestion] = []
        func add(_ text: String, _ kind: Suggestion.Kind, autocorrect: Bool = false) {
            let cased = WordCase.match(text, to: word)
            guard !result.contains(where: { $0.text.lowercased() == cased.lowercased() }) else { return }
            result.append(Suggestion(cased, kind: kind, isAutocorrect: autocorrect))
        }

        let autocorrect = autocorrection(for: word, context: context)
        add(word, .verbatim)
        if let autocorrect { add(autocorrect, .correction, autocorrect: true) }

        if isMisspelled(word) {
            for guess in guesses(for: word) { add(guess, .correction) }
        }
        for completion in completions(for: word) { add(completion, .completion) }

        // Verbatim stays first only when it is a real word or there is nothing better.
        if result.count > 1, isMisspelled(word), autocorrect == nil {
            result.removeFirst()
        }
        return Array(result.prefix(3))
    }

    func autocorrection(for word: String, context: TypingContext) -> String? {
        guard word.count >= 2, word.allSatisfy(\.isLetter), isMisspelled(word),
              let best = guesses(for: word).first else { return nil }
        // Only small, confident fixes; anything bigger is just offered in the bar.
        let maxDistance = word.count <= 4 ? 1 : 2
        guard EditDistance.between(word.lowercased(), best.lowercased()) <= maxDistance else { return nil }
        return WordCase.match(best, to: word)
    }

    func learn(_ word: String) {
        learned.learn(word)
        UITextChecker.learnWord(word)
    }

    // MARK: - UITextChecker

    private func isMisspelled(_ word: String) -> Bool {
        if learned.contains(word) { return false }
        let range = NSRange(location: 0, length: (word as NSString).length)
        return checker.rangeOfMisspelledWord(in: word, range: range, startingAt: 0,
                                             wrap: false, language: language).location != NSNotFound
    }

    private func guesses(for word: String) -> [String] {
        let range = NSRange(location: 0, length: (word as NSString).length)
        return checker.guesses(forWordRange: range, in: word, language: language) ?? []
    }

    private func completions(for prefix: String) -> [String] {
        guard prefix.count >= 2 else { return [] }
        let range = NSRange(location: 0, length: (prefix as NSString).length)
        let found = checker.completions(forPartialWordRange: range, in: prefix, language: language) ?? []
        // UITextChecker returns these alphabetically; prefer words the user uses, then shorter ones.
        return found
            .filter { $0.lowercased() != prefix.lowercased() }
            .sorted { (learned.count(of: $0), -$0.count) > (learned.count(of: $1), -$1.count) }
    }
}
