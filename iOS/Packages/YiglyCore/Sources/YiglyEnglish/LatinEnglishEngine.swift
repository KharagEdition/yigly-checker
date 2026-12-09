import Foundation
import YiglyCore

/// English suggestions from the LatinIME port (`LatinSuggest`): typo
/// correction that knows which keys are neighbours, completions, next-word
/// prediction, and the user's learned words. Fully offline.
///
/// The bar and autocorrect follow LatinIME's rules (Suggest.java,
/// AutoCorrectionUtils.java) with three deliberately safer choices: a word
/// that is in the dictionary (or learned) is never autocorrected, whitelist
/// shortcuts only replace words that aren't real words ("alot" → "a lot",
/// but "ill" stays "ill"), and a completion is never applied automatically.
public final class LatinEnglishEngine: SuggestionEngine {

    /// LatinIME's autocorrect thresholds (config-auto-correction-thresholds.xml).
    public enum Autocorrect: Float {
        case modest = 0.185
        case aggressive = 0.067
    }

    /// Probability given to learned words: 150, +10 per time learned, up to 230.
    static func learnedProbability(_ count: Int) -> Int { min(150 + 10 * count, 230) }

    private let main: Lexicon
    private let geometry: KeyboardGeometry
    private let learned: LearnedWords
    private let threshold: Float
    private var userLexicon: Lexicon?
    private var userLexiconIsStale = true
    private var cache: (key: String, analysis: Analysis)?

    /// The dictionary bundled with this package.
    public static var bundledDictionary: URL? {
        Bundle.module.url(forResource: "en_US", withExtension: "ygld")
    }

    public init(dictionary: URL, geometry: KeyboardGeometry = .qwerty,
                learned: LearnedWords = LearnedWords(), autocorrect: Autocorrect = .modest) throws {
        self.main = try Lexicon(contentsOf: dictionary)
        self.geometry = geometry
        self.learned = learned
        self.threshold = autocorrect.rawValue
    }

    /// An extra source of valid words, asked only about words whose letters
    /// aren't in the dictionary at all (the keyboard plugs in UITextChecker,
    /// so names Apple knows aren't autocorrected away).
    public var isKnownWord: ((String) -> Bool)?

    /// Size of the mapped dictionary file, for diagnostics.
    public var dictionaryBytes: Int { main.byteCount }

    // MARK: - SuggestionEngine

    public func suggestions(for context: TypingContext) -> [Suggestion] {
        let typed = context.currentWord
        if typed.isEmpty { return predictions(for: context) }
        guard typed.contains(where: \.isLetter) else { return [] }

        let analysis = analyze(context)
        var result: [Suggestion] = []
        func add(_ text: String, _ kind: Suggestion.Kind, autocorrect: Bool = false) {
            guard result.count < 3, !result.contains(where: { $0.text == text }) else { return }
            result.append(Suggestion(text, kind: kind, isAutocorrect: autocorrect))
        }

        if let fix = analysis.autocorrect {
            add(typed, .verbatim)
            add(WordCase.match(fix.text, to: typed), .correction, autocorrect: true)
        } else if analysis.typedIsValid {
            add(typed, .verbatim)
        }
        let typedKeyLength = Lexicon.key(typed).count
        for word in analysis.results {
            let isCompletion = word.isCompletion && Lexicon.key(word.text).count > typedKeyLength
            add(WordCase.match(word.text, to: typed), isCompletion ? .completion : .correction)
        }
        if result.isEmpty { add(typed, .verbatim) }
        return result
    }

    public func autocorrection(for word: String, context: TypingContext) -> String? {
        let context = TypingContext(currentWord: word, previousWords: context.previousWords,
                                    startsSentence: context.startsSentence)
        guard let fix = analyze(context).autocorrect else { return nil }
        let cased = WordCase.match(fix.text, to: word)
        return cased == word ? nil : cased
    }

    public func learn(_ word: String) {
        learned.learn(word)
        userLexiconIsStale = true
        cache = nil
    }

    // MARK: - Analysis

    struct Analysis {
        /// Best first, the typed word excluded.
        let results: [ScoredWord]
        let typedIsValid: Bool
        let autocorrect: ScoredWord?
    }

    func analyze(_ context: TypingContext) -> Analysis {
        let typed = context.currentWord
        let cacheKey = "\(typed)|\(context.startsSentence)|\(context.previousWords.last ?? "")"
        if let cache, cache.key == cacheKey { return cache.analysis }

        let input = ProximityState(points: typed.map { TouchPoint($0) }, geometry: geometry)
        var merged: [String: ScoredWord] = [:]
        let main = LatinSuggest(lexicon: self.main, input: input,
                                contextProbability: contextProbability(context)).run()
        let user = currentUserLexicon().map {
            LatinSuggest(lexicon: $0, input: input, contextProbability: [:]).run()
        } ?? []
        for word in main + user where merged[word.text].map({ $0.score < word.score }) ?? true {
            merged[word.text] = word
        }
        let results = merged.values
            .filter { $0.text != typed }
            .sorted { ($0.score, $1.text) > ($1.score, $0.text) }

        let typedIsValid = isValid(typed)
        var autocorrect: ScoredWord?
        if !typedIsValid, typed.allSatisfy({ $0.isLetter || $0 == "'" || $0 == "’" }),
           let best = results.first(where: { WordCase.match($0.text, to: typed) != typed }),
           best.kind == .whitelist || allowsAutocorrection(from: typed, to: best) {
            autocorrect = best
        }
        let analysis = Analysis(results: results, typedIsValid: typedIsValid, autocorrect: autocorrect)
        cache = (cacheKey, analysis)
        return analysis
    }

    /// `AutoCorrectionUtils.suggestionExceedsThreshold` with
    /// `AutocorrectionThresholdUtils::calcNormalizedScore`.
    private func allowsAutocorrection(from typed: String, to word: ScoredWord) -> Bool {
        guard !word.isCompletion, !word.isOffensive, word.score > 0 else { return false }
        // Compared with the typed capitalization applied, as LatinIME does ("Teh" → "The").
        let candidate = WordCase.match(word.text, to: typed)
        let length = candidate.count
        let distance = EditDistance.between(typed, candidate)
        guard distance < length else { return false }
        let weight = 1 - Float(distance) / Float(length)
        let normalized = Float(word.score) / LatinSuggest.outputScale * weight
        return normalized >= threshold
    }

    /// In the dictionary as typed or lowercased ("The" → "the"), or learned.
    func isValid(_ word: String) -> Bool {
        if learned.contains(word) { return true }
        if word.contains(where: \.isNumber) { return true }
        let lowered = word.lowercased()
        let entries = main.words(forKey: Lexicon.key(word))
        if entries.isEmpty { return isKnownWord?(word) ?? false }
        return entries.contains { !$0.isNotAWord && ($0.text == word || $0.text == lowered) }
    }

    // MARK: - Next word

    private func predictions(for context: TypingContext) -> [Suggestion] {
        guard let bigrams = bigrams(after: context) else { return [] }
        var seen = Set<String>()
        return bigrams
            .map { (word: main.word(at: $0.offset), encoded: $0.encoded) }
            .filter { !$0.word.isOffensive && !$0.word.isNotAWord }
            .map { (text: $0.word.text,
                    probability: Probability.forBigram(unigram: $0.word.probability, encodedBigram: $0.encoded)) }
            .sorted { ($0.probability, $1.text) > ($1.probability, $0.text) }
            .compactMap { item -> Suggestion? in
                let text = context.startsSentence ? item.text.prefix(1).uppercased() + item.text.dropFirst()
                                                  : item.text
                guard seen.insert(text.lowercased()).inserted else { return nil }
                return Suggestion(text, kind: .prediction)
            }
            .prefix(3)
            .map { $0 }
    }

    /// Bigram probabilities for the word being typed, keyed by word offset.
    private func contextProbability(_ context: TypingContext) -> [Int: Int] {
        guard let bigrams = bigrams(after: context) else { return [:] }
        var result: [Int: Int] = [:]
        for bigram in bigrams {
            let unigram = main.word(at: bigram.offset).probability
            result[bigram.offset] = Probability.forBigram(unigram: unigram, encodedBigram: bigram.encoded)
        }
        return result
    }

    private func bigrams(after context: TypingContext) -> [(offset: Int, encoded: Int)]? {
        if context.startsSentence { return main.bigrams(after: nil) }
        guard let previous = context.previousWords.last else { return nil }
        let candidates = main.words(forKey: Lexicon.key(previous)).filter { !$0.isNotAWord }
        let lowered = previous.lowercased()
        guard let word = candidates.first(where: { $0.text == previous })
                ?? candidates.first(where: { $0.text == lowered })
                ?? candidates.first else { return nil }
        return main.bigrams(after: word)
    }

    // MARK: - User dictionary

    private func currentUserLexicon() -> Lexicon? {
        if userLexiconIsStale {
            let entries = learned.all.map { (word: $0.key, probability: Self.learnedProbability($0.value)) }
            userLexicon = entries.isEmpty ? nil : try? Lexicon(bytes: TrieBuilder.build(entries))
            userLexiconIsStale = false
        }
        return userLexicon
    }
}
