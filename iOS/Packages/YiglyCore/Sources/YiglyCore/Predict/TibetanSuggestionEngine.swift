import Foundation

/// Engines that want to see what the user actually commits (for personal learning).
public protocol CommitObserving: AnyObject {
    /// `syllable` was committed (tsheg, space or a tapped suggestion) after `context.previousWords`.
    func didCommit(_ syllable: String, context: TypingContext)
}

/// Tibetan next-syllable prediction, syllable/word completion and
/// conservative autocorrection, fully on device.
///
/// - Language model: syllable 3-gram (`TibetanLanguageModel`), ~11 MB.
/// - Completion: every vocabulary syllable starting with the typed prefix,
///   ranked by the 3-gram; the top one may be extended to a whole word from
///   the model's word list when the rest of the word is likely.
/// - Correction: noisy channel, ln P(candidate | context) − cost(typed | candidate)
///   with `TibetanErrorModel`, plus splitting a missing tsheg.
/// - Autocorrect replaces only syllables that are not in the vocabulary nor the
///   start of any vocabulary syllable, and only when the best fix wins by a
///   clear margin (larger for spellings the rules allow).
public final class TibetanSuggestionEngine: SuggestionEngine, CommitObserving {
    public struct Tuning: Sendable {
        /// Score a correction must beat the typed syllable by (nats).
        public var autocorrectMargin: Float = 4.0
        /// ... and beat the runner-up correction by.
        public var runnerUpMargin: Float = 1.0
        /// Extra margin when the typed syllable is a standard (if unseen) spelling.
        public var standardPenalty: Float = 3.0
        /// Score given to an out-of-vocabulary syllable as typed.
        public var unknownPlausible: Float = -13
        public var unknownImplausible: Float = -18
        /// Offer a whole word when P(rest of word | first syllable) is at least this.
        public var wordContinuation: Float = 0.35
        public init() {}
    }

    public let model: TibetanLanguageModel
    public var tuning = Tuning()
    private let errors: TibetanErrorModel
    private let personal: PersonalLexicon?
    /// Refused corrections, kept for the session even without a personal store.
    private var insisted: Set<String> = []

    public init(model: TibetanLanguageModel, personal: PersonalLexicon? = nil,
                errorModel: TibetanErrorModel = TibetanErrorModel()) {
        self.model = model
        self.personal = personal
        self.errors = errorModel
    }

    /// The engine with the model shipped in `bundle` (`tibetan.ylm`), or nil
    /// when the build has no model (the keyboard then shows no Tibetan bar).
    public static func bundled(in bundle: Bundle = .main, defaults: UserDefaults? = nil) -> TibetanSuggestionEngine? {
        guard let url = bundle.url(forResource: "tibetan", withExtension: "ylm"),
              let model = try? TibetanLanguageModel(contentsOf: url) else { return nil }
        return TibetanSuggestionEngine(model: model, personal: defaults.map { PersonalLexicon(defaults: $0) })
    }

    // MARK: - SuggestionEngine

    public func suggestions(for context: TypingContext) -> [Suggestion] {
        let typed = TibetanText.normalize(context.currentWord)
        let history = context.previousWords.map(TibetanText.normalize)
        let ids = history.map { model.id(of: $0) ?? TibetanLanguageModel.unk }

        if typed.isEmpty {
            return ranked(ids, history: history, prefix: "", count: 3).map { Suggestion($0, kind: .prediction) }
        }

        let completions = ranked(ids, history: history, prefix: typed, count: 3)
        if !completions.isEmpty {
            return completions.map { Suggestion($0, kind: $0 == typed ? .verbatim : .completion) }
        }
        // Nothing starts with what was typed: it is misspelled or unknown.
        let found = corrections(for: typed, history: history, limit: 3)
        if let fix = decideAutocorrection(typed, found) {
            let other = found.first { $0.text != fix }?.text
            return [Suggestion(fix, kind: .correction, isAutocorrect: true), Suggestion(typed, kind: .verbatim)]
                + (other.map { [Suggestion($0, kind: .correction)] } ?? [])
        }
        return [Suggestion(typed, kind: .verbatim)] + found.prefix(2).map { Suggestion($0.text, kind: .correction) }
    }

    public func autocorrection(for word: String, context: TypingContext) -> String? {
        let typed = TibetanText.normalize(word)
        guard mayCorrect(typed) else { return nil }
        let history = context.previousWords.map(TibetanText.normalize)
        return decideAutocorrection(typed, corrections(for: typed, history: history, limit: 2))
    }

    /// Only syllables that are unknown, not insisted on, and not the start of
    /// a known syllable (still being typed) are candidates for autocorrect.
    private func mayCorrect(_ typed: String) -> Bool {
        guard !typed.isEmpty, !insisted.contains(typed), personal?.isInsisted(typed) != true else { return false }
        return model.id(of: typed) == nil && model.idRange(prefix: typed).isEmpty
    }

    private func decideAutocorrection(_ typed: String, _ found: [(text: String, score: Float)]) -> String? {
        guard mayCorrect(typed), let best = found.first else { return nil }
        let standard = TibetanSyllable.isStandard(typed)
        let typedScore = standard || TibetanSyllable.isPlausible(typed) ? tuning.unknownPlausible : tuning.unknownImplausible
        let needed = tuning.autocorrectMargin + (standard ? tuning.standardPenalty : 0)
        guard best.score - typedScore >= needed else { return nil }
        if found.count > 1, best.score - found[1].score < tuning.runnerUpMargin { return nil }
        return best.text
    }

    public func learn(_ word: String) {
        let word = TibetanText.normalize(word)
        insisted.insert(word)
        personal?.insist(word)
    }

    public func didCommit(_ syllable: String, context: TypingContext) {
        personal?.record(TibetanText.normalize(syllable), after: context.previousWords.last.map(TibetanText.normalize))
    }

    // MARK: - Ranking

    /// Up to `count` suggestions: syllables completing `prefix`, best first.
    /// The best may be extended into a multi-syllable word ("བཀྲ" -> "བཀྲ་ཤིས").
    public func ranked(_ ids: [Int], history: [String], prefix: String, count: Int) -> [String] {
        let range = model.idRange(prefix: prefix)
        let scorer = model.scorer(history: ids)
        var candidates: [Int] = []
        scorer.listed(in: range, into: &candidates)
        candidates += model.topByUnigram(in: range, count: min(64, count + candidates.count))
        let previous = history.last
        let mix = personal?.weight(after: previous) ?? 0
        var userOnly: [String] = []
        if let personal, mix > 0 {
            for s in personal.syllables(withPrefix: prefix, after: previous) {
                if let id = model.id(of: s) { candidates.append(id) } else { userOnly.append(s) }
            }
        }
        var scored: [(text: String, id: Int, score: Double)] = []
        var seen = Set<Int>()
        for id in candidates where seen.insert(id).inserted {
            var p = Double(exp(scorer.logProb(id)))
            if mix > 0, let personal {
                p = (1 - mix) * p + mix * personal.probability(model.syllable(id), after: previous)
            }
            scored.append(("", id, p))
        }
        // Syllables only this user types (names, dialect) can be suggested too.
        for s in userOnly {
            scored.append((s, -1, mix * (personal?.probability(s, after: previous) ?? 0)))
        }
        scored.sort { $0.score > $1.score || ($0.score == $1.score && $0.id < $1.id) }
        var out = scored.prefix(count).map { $0.id >= 0 ? model.syllable($0.id) : $0.text }
        if let top = scored.first, top.id >= 0, out.count == count,
           let word = wordExtension(of: top.id, history: ids, minimum: scored[count - 1].score / top.score) {
            out[count - 1] = word
        }
        return out
    }

    /// The likeliest whole word starting with syllable `first`, if the rest of
    /// it is likely enough, as text joined by tsheg.
    func wordExtension(of first: Int, history: [Int], minimum: Double) -> String? {
        var best: (rest: [Int], p: Float)? = nil
        for word in model.words(startingWith: first, limit: 8) {
            var context = history + [first]
            var lp: Float = 0
            for id in word.rest {
                lp += model.scorer(history: Array(context.suffix(2))).logProb(id)
                context.append(id)
            }
            if lp > (best?.p ?? -.infinity) { best = (word.rest, lp) }
        }
        guard let best, exp(best.p) >= tuning.wordContinuation, Double(exp(best.p)) > minimum else { return nil }
        return ([first] + best.rest).map(model.syllable).joined(separator: TibetanScript.tsheg)
    }

    // MARK: - Correction

    /// Correction candidates for a typed syllable, best first, scored as
    /// ln P(candidate | history) − edit cost. Includes splitting at a missing tsheg.
    public func corrections(for typed: String, history: [String], limit: Int) -> [(text: String, score: Float)] {
        let ids = history.map { model.id(of: $0) ?? TibetanLanguageModel.unk }
        let scorer = model.scorer(history: ids)
        var out: [(text: String, score: Float)] = []
        for (candidate, cost) in errors.candidates(for: typed, prefilter: model.mightContain,
                                                    accept: { model.id(of: $0) != nil }) {
            guard let id = model.id(of: candidate) else { continue }
            out.append((candidate, scorer.logProb(id) - cost))
        }
        // Two syllables typed without the tsheg between them.
        let scalars = Array(typed.unicodeScalars)
        if scalars.count >= 2 {
            for cut in 1..<scalars.count {
                let a = String(String.UnicodeScalarView(scalars[..<cut]))
                let b = String(String.UnicodeScalarView(scalars[cut...]))
                guard let ia = model.id(of: a), let ib = model.id(of: b) else { continue }
                let lp = scorer.logProb(ia) + model.scorer(history: Array((ids + [ia]).suffix(2))).logProb(ib)
                out.append((a + TibetanScript.tsheg + b, lp - errors.costs.missingTsheg))
            }
        }
        out.sort { $0.score > $1.score || ($0.score == $1.score && $0.text < $1.text) }
        return Array(out.prefix(limit))
    }
}
