import XCTest
@testable import YiglyCore

/// Tibetan prediction, completion and autocorrect on the small fixture model
/// (tools/tibetan-lm: `python -m ylm.ngram --max-vocab 2500 ...`).
final class TibetanPredictionTests: XCTestCase {

    static let model: TibetanLanguageModel = {
        let url = Bundle.module.url(forResource: "tibetan-fixture", withExtension: "ylm", subdirectory: "Resources")!
        return try! TibetanLanguageModel(contentsOf: url)
    }()

    private func engine(personal: PersonalLexicon? = nil) -> TibetanSuggestionEngine {
        TibetanSuggestionEngine(model: Self.model, personal: personal)
    }

    private func freshDefaults() -> UserDefaults {
        UserDefaults(suiteName: "TibetanPredictionTests-\(UUID().uuidString)")!
    }

    // MARK: - Syllables and text

    func testStandardSyllables() {
        for s in ["བཀྲ", "ཤིས", "བསྒྲུབས", "དགའ", "ཡོད", "འདུག", "རྒྱལ", "ཕྱིན", "ཀྭ", "པདྨ"] {
            XCTAssertTrue(TibetanSyllable.isStandard(s), s)
        }
        for s in ["ཀཀ", "སྐོུ", "ལུུས", "བཀྲཤིས", "ི"] {
            XCTAssertFalse(TibetanSyllable.isStandard(s), s)
        }
    }

    func testPlausibleCoversSanskritButNotJunk() {
        XCTAssertTrue(TibetanSyllable.isPlausible("སིདྡྷི"))
        XCTAssertTrue(TibetanSyllable.isPlausible("ཧཱུྃ"))
        XCTAssertTrue(TibetanText.hasPrefix("བྱ", "བ"))
        XCTAssertFalse("བྱ".hasPrefix("བ"))  // why hasPrefix(_:_:) exists
        XCTAssertFalse(TibetanSyllable.isPlausible("སྐོུ"))       // two vowels on one stack
        XCTAssertFalse(TibetanSyllable.isPlausible("འདུགགཞན"))    // two syllables run together
    }

    func testNormalizeFixesDiscouragedCodePoints() {
        XCTAssertEqual(TibetanText.normalize("ཀ\u{0F73}"), "ཀ\u{0F71}\u{0F72}")
        XCTAssertEqual(TibetanText.normalize("ཀ\u{0F0C}"), "ཀ\u{0F0B}")
    }

    func testContextStopsAtShadAndKeepsThreeSyllables() {
        let mid = TibetanText.context(before: "བཀྲ་ཤིས་བདེ་ལེགས་ཕུན་ཚོ")
        XCTAssertEqual(mid.history, ["བདེ", "ལེགས", "ཕུན"])
        XCTAssertEqual(mid.current, "ཚོ")
        let fresh = TibetanText.context(before: "ཡོད། ང་ཚོ་")
        XCTAssertEqual(fresh.history, ["ང", "ཚོ"])
        XCTAssertEqual(fresh.current, "")
        XCTAssertEqual(TibetanText.context(before: "abc ").history, [])
        XCTAssertEqual(TibetanText.trailingSyllable("ང་ཚོ"), "ཚོ")
    }

    // MARK: - Model reader

    func testPrefixRangeIsContiguousAndExact() {
        let m = Self.model
        let range = m.idRange(prefix: "བ")
        XCTAssertFalse(range.isEmpty)
        for id in range { XCTAssertTrue(TibetanText.hasPrefix(m.syllable(id), "བ")) }
        XCTAssertFalse(TibetanText.hasPrefix(m.syllable(range.lowerBound - 1), "བ"))
        if range.upperBound < m.vocabularySize { XCTAssertFalse(TibetanText.hasPrefix(m.syllable(range.upperBound), "བ")) }
        XCTAssertTrue(m.idRange(prefix: "ཀཀཀཀ").isEmpty)
        XCTAssertEqual(m.id(of: m.syllable(range.lowerBound)), range.lowerBound)
    }

    /// The Swift reader agrees with the Python reference (ylm/model.py), case by case.
    func testParityWithPythonReference() throws {
        struct Case: Decodable {
            let history: [String]
            let logprobs: [String: Float]
            let top3: [String]
            let prefix: String
            let top3_prefix: [String]
        }
        let url = Bundle.module.url(forResource: "tibetan-fixture-parity", withExtension: "json", subdirectory: "Resources")!
        let cases = try JSONDecoder().decode([Case].self, from: Data(contentsOf: url))
        XCTAssertGreaterThan(cases.count, 50)
        let m = Self.model
        let e = engine()
        e.tuning.wordContinuation = 2  // syllables only, no word extension
        var topMatches = 0
        for c in cases {
            let ids = c.history.map { m.id(of: $0) ?? TibetanLanguageModel.unk }
            let scorer = m.scorer(history: ids)
            for (syllable, expected) in c.logprobs {
                XCTAssertEqual(scorer.logProb(m.id(of: syllable)!), expected, accuracy: 1e-3, "\(c.history) \(syllable)")
            }
            if e.ranked(ids, history: c.history, prefix: "", count: 3) == c.top3 { topMatches += 1 }
            if e.ranked(ids, history: c.history, prefix: c.prefix, count: 3) == c.top3_prefix { topMatches += 1 }
        }
        // Candidate pruning may reorder an exact tie now and then; never more.
        XCTAssertGreaterThanOrEqual(Double(topMatches) / Double(2 * cases.count), 0.98)
    }

    // MARK: - Suggestions

    func testPredictsAfterTshegAndCompletesPrefix() {
        let e = engine()
        let next = e.suggestions(for: .tibetan(textBeforeCursor: "དེ་"))
        XCTAssertEqual(next.count, 3)
        XCTAssertTrue(next.allSatisfy { $0.kind == .prediction })
        let completions = e.suggestions(for: .tibetan(textBeforeCursor: "བོད་ཀྱི་རྒྱ"))
        XCTAssertFalse(completions.isEmpty)
        XCTAssertTrue(completions.allSatisfy { TibetanText.hasPrefix($0.text, "རྒྱ") }, "\(completions)")
    }

    func testSuggestsWholeWordWhenRestIsLikely() {
        let e = engine()
        e.tuning.wordContinuation = 0.0
        let s = e.suggestions(for: .tibetan(textBeforeCursor: "བཀྲ"))
        XCTAssertTrue(s.contains { $0.text.contains(TibetanScript.tsheg) }, "\(s)")
    }

    // MARK: - Autocorrect

    func testNeverCorrectsKnownOrUnfinishedSyllables() {
        let e = engine()
        XCTAssertNil(e.autocorrection(for: "ཡོད", context: .tibetan(textBeforeCursor: "ཡོད")))
        XCTAssertNil(e.autocorrection(for: "བཀ", context: .tibetan(textBeforeCursor: "བཀ")))  // prefix of བཀའ
    }

    func testSplitsMissingTsheg() {
        let e = engine()
        let typed = "ཡོདཔ"  // ཡོད་པ with the tsheg forgotten
        XCTAssertEqual(e.corrections(for: typed, history: [], limit: 1).first?.text, "ཡོད\u{0F0B}པ")
    }

    func testCorrectsKeyboardNeighbourTypo() {
        let e = engine()
        // བོད་ཀྱི་ with ཀ typed as the neighbouring key ཁ: ཁྱི is a word (dog), so pick a non-word slip:
        // ཡོད with ད slipping to its neighbour ས gives ཡོས (valid), so use the stack slip ཀྱ -> ཀཡ.
        let fix = e.autocorrection(for: "ཀཡི", context: .tibetan(textBeforeCursor: "བོད་ཀཡི"))
        XCTAssertEqual(fix, "ཀྱི")
    }

    func testInsistedSyllableIsLeftAlone() {
        let e = engine(personal: PersonalLexicon(defaults: freshDefaults()))
        let context = TypingContext.tibetan(textBeforeCursor: "བོད་ཀཡི")
        XCTAssertNotNil(e.autocorrection(for: "ཀཡི", context: context))
        e.learn("ཀཡི")
        XCTAssertNil(e.autocorrection(for: "ཀཡི", context: context))
    }

    func testPersonalHistoryPromotesUsersSyllables() {
        let defaults = freshDefaults()
        let personal = PersonalLexicon(defaults: defaults)
        let e = engine(personal: personal)
        let before = e.suggestions(for: .tibetan(textBeforeCursor: "ང་"))
        // A syllable the model rarely puts after ང.
        let target = Self.model.syllable(Self.model.idRange(prefix: "ཞ").lowerBound)
        for _ in 0..<60 {  // the user keeps typing "ང་<target>"
            e.didCommit("ང", context: TypingContext(currentWord: "ང"))
            e.didCommit(target, context: TypingContext(currentWord: target, previousWords: ["ང"]))
        }
        let after = e.suggestions(for: .tibetan(textBeforeCursor: "ང་"))
        XCTAssertFalse(before.map(\.text).contains(target))
        XCTAssertEqual(after.first?.text, target)
        personal.save()
        XCTAssertEqual(PersonalLexicon(defaults: defaults).probability(target, after: "ང") > 0, true)
    }

    // MARK: - Keyboard integration

    @MainActor func testSpaceAutocorrectsAndBackspaceUndoes() async {
        let defaults = freshDefaults()
        defaults.set("tibetan", forKey: "script")
        let typing = TypingEngine(english: NoEnglish(), tibetan: engine(), settings: defaults)
        let doc = FakeDocument("བོད་")
        typing.document = doc
        for key in ["ཀ", "ཡ", "\u{0F72}"] { typing.handle(.text(key)) }
        XCTAssertEqual(typing.suggestions.first?.text, "ཀྱི")
        XCTAssertEqual(typing.suggestions.first?.isAutocorrect, true)
        typing.handle(.space)
        XCTAssertEqual(doc.text, "བོད་ཀྱི་")
        typing.handle(.backspace)
        XCTAssertEqual(doc.text, "བོད་ཀཡི")
        typing.handle(.space)  // insisted: left alone now
        XCTAssertEqual(doc.text, "བོད་ཀཡི་")
    }

    @MainActor func testAutocorrectSettingOffLeavesTextAlone() async {
        let defaults = freshDefaults()
        defaults.set("tibetan", forKey: "script")
        defaults.set(false, forKey: "autocorrect")
        let typing = TypingEngine(english: NoEnglish(), tibetan: engine(), settings: defaults)
        let doc = FakeDocument("བོད་")
        typing.document = doc
        for key in ["ཀ", "ཡ", "\u{0F72}"] { typing.handle(.text(key)) }
        typing.handle(.space)
        XCTAssertEqual(doc.text, "བོད་ཀཡི་")
    }

    @MainActor func testTappingPredictionInsertsSyllableAndTsheg() async {
        let defaults = freshDefaults()
        defaults.set("tibetan", forKey: "script")
        let typing = TypingEngine(english: NoEnglish(), tibetan: engine(), settings: defaults)
        let doc = FakeDocument("བོད་རྒྱ")
        typing.document = doc
        typing.refresh()
        guard let pick = typing.suggestions.first else { return XCTFail("no suggestions") }
        typing.choose(pick)
        XCTAssertEqual(doc.text, "བོད་" + pick.text + "་")
    }
}

private final class NoEnglish: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}
