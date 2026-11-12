import XCTest
import YiglyCore
@testable import YiglyEnglish

/// The LatinIME-based English engine against the real bundled dictionary.
final class LatinEnglishEngineTests: XCTestCase {

    private var defaults: UserDefaults!
    private var engine: LatinEnglishEngine!

    override func setUpWithError() throws {
        defaults = UserDefaults(suiteName: "LatinEnglishEngineTests-\(UUID().uuidString)")
        let url = try XCTUnwrap(LatinEnglishEngine.bundledDictionary)
        engine = try LatinEnglishEngine(dictionary: url, learned: LearnedWords(defaults: defaults))
    }

    private func bar(_ text: String) -> [Suggestion] {
        engine.suggestions(for: TypingContext(textBeforeCursor: text))
    }

    private func fix(_ word: String, after text: String = "") -> String? {
        engine.autocorrection(for: word, context: TypingContext(textBeforeCursor: text + word))
    }

    // MARK: - Typo correction

    func testAutocorrectsCommonTypos() {
        XCTAssertEqual(fix("teh"), "the")             // transposition
        XCTAssertEqual(fix("becuase"), "because")     // transposition
        XCTAssertEqual(fix("hwllo"), "hello")         // w is next to e
        XCTAssertEqual(fix("thsi"), "this")
        XCTAssertEqual(fix("recieve"), "receive")
        XCTAssertEqual(fix("definately"), "definitely")
        XCTAssertEqual(fix("keybaord"), "keyboard")
        XCTAssertEqual(fix("acommodate"), "accommodate") // omission
        XCTAssertEqual(fix("wierd"), "weird")
    }

    func testKeepsTypedCapitalization() {
        XCTAssertEqual(fix("Teh"), "The")
        XCTAssertEqual(fix("Hwllo"), "Hello")
    }

    func testApostrophesAndShortcuts() {
        XCTAssertEqual(fix("dont"), "don't")   // apostrophe omission costs nothing
        XCTAssertEqual(fix("im"), "I'm")       // AOSP whitelist
        XCTAssertEqual(fix("alot"), "a lot")
        XCTAssertEqual(fix("i"), "I")
    }

    func testCapitalizesProperNouns() {
        XCTAssertEqual(fix("paris"), "Paris")
    }

    func testLeavesRealWordsAlone() {
        for word in ["the", "ill", "Hello", "The", "THE", "hello", "form", "from", "us", "I"] {
            XCTAssertNil(fix(word), word)
        }
    }

    func testDoesNotGuessWildly() {
        XCTAssertNil(fix("qzx"))
        XCTAssertNil(fix("beca"))   // completions are offered, never forced
        XCTAssertNil(fix("2nd"))
    }

    func testProximityBeatsFrequency() {
        // "hwllo": hello (w next to e) must outrank a far edit like "hollow".
        XCTAssertEqual(bar("hwllo").first(where: \.isAutocorrect)?.text, "hello")
        // "gor": "for" (g next to f) and "got" (r next to t) are both neighbours.
        let texts = bar("gor").map(\.text)
        XCTAssertTrue(texts.contains("for") || texts.contains("got"), "\(texts)")
    }

    func testBarShowsTypedWordThenFix() {
        let s = bar("I think teh")
        XCTAssertEqual(s.first?.text, "teh")
        XCTAssertEqual(s.first?.kind, .verbatim)
        XCTAssertEqual(s.dropFirst().first?.text, "the")
        XCTAssertEqual(s.dropFirst().first?.isAutocorrect, true)
        XCTAssertLessThanOrEqual(s.count, 3)
    }

    // MARK: - Completions

    func testCompletions() {
        let texts = bar("I'm going to the mornin").map(\.text)
        XCTAssertEqual(texts.first, "morning")
        XCTAssertEqual(bar("mornin").first?.kind, .completion)
        XCTAssertTrue(bar("beca").map(\.text).contains("because"))
        XCTAssertTrue(bar("Thx for the keyb").map(\.text).contains("keyboard"))
    }

    func testValidWordStaysFirstWithCompletionsAfter() {
        let s = bar("the")
        XCTAssertEqual(s.first?.text, "the")
        XCTAssertEqual(s.first?.kind, .verbatim)
        XCTAssertTrue(s.dropFirst().allSatisfy { $0.kind == .completion }, "\(s)")
    }

    // MARK: - Next word

    func testNextWordPrediction() {
        XCTAssertEqual(bar("How are ").first?.text, "you")
        XCTAssertTrue(bar("I want to ").map(\.text).contains("go"))
        XCTAssertTrue(bar("Thank you very ").map(\.text).contains("much"))
        XCTAssertTrue(bar("Thank you very ").allSatisfy { $0.kind == .prediction })
    }

    func testSentenceStartPredictionsAreCapitalized() {
        let s = bar("It works. ")
        XCTAssertFalse(s.isEmpty)
        XCTAssertTrue(s.allSatisfy { $0.text.first?.isUppercase == true }, "\(s)")
        XCTAssertEqual(bar("").first?.text, "I")
    }

    func testPreviousWordRanksCandidates() {
        // Same letters, different context: the bigram decides.
        XCTAssertEqual(bar("I want to g").first?.text, "go")
        XCTAssertEqual(bar("Thank you very m").first?.text, "much")
    }

    func testNoPredictionAfterUnknownWord() {
        XCTAssertTrue(bar("zzqxv ").isEmpty)
    }

    // MARK: - Learned words

    func testLearnedWordIsKeptCompletedAndCorrected() {
        XCTAssertFalse(engine.isValid("kharag"))
        engine.learn("kharag")
        XCTAssertTrue(engine.isValid("kharag"))
        XCTAssertNil(fix("kharag"))
        XCTAssertTrue(bar("khara").map(\.text).contains("kharag"))
        XCTAssertTrue(bar("kharsg").map(\.text).contains("kharag"))
        // Stored in the defaults, so a new engine knows it too.
        let again = try? LatinEnglishEngine(dictionary: LatinEnglishEngine.bundledDictionary!,
                                            learned: LearnedWords(defaults: defaults))
        XCTAssertNil(again?.autocorrection(for: "kharag", context: TypingContext(textBeforeCursor: "kharag")))
    }

    func testExtraWordSourceOnlyCoversUnknownLetters() {
        engine.isKnownWord = { ["Zyxwar", "paris"].contains($0) }
        XCTAssertNil(fix("Zyxwar"))              // not in the dictionary: trusted
        XCTAssertEqual(fix("paris"), "Paris")    // dictionary knows these letters: it decides
    }

    // MARK: - Geometry

    func testGeometryNeighboursFollowTheLayout() {
        let state = ProximityState(points: [TouchPoint("e"), TouchPoint("g")], geometry: .qwerty)
        for neighbour in "wrsd" { XCTAssertEqual(state.proximityType(at: 0, neighbour.unicodeScalars.first!.value), .proximity) }
        XCTAssertEqual(state.proximityType(at: 0, UInt32(UInt8(ascii: "t"))), .substitution)
        XCTAssertEqual(state.proximityType(at: 0, UInt32(UInt8(ascii: "a"))), .additionalProximity)
        for neighbour in "ftyhvb" { XCTAssertEqual(state.proximityType(at: 1, neighbour.unicodeScalars.first!.value), .proximity, "\(neighbour)") }
        XCTAssertEqual(state.pointToKeyLength(at: 0, UInt32(UInt8(ascii: "e"))), 0)
        XCTAssertEqual(state.pointToKeyLength(at: 0, UInt32(UInt8(ascii: "w"))), 1)
    }

    func testTouchPointsShiftTheGuess() {
        // A tap on the right edge of "w" means "e" more likely than a tap on its centre.
        let geometry = KeyboardGeometry.qwerty
        let centre = ProximityState(points: [TouchPoint("w")], geometry: geometry)
        let edge = ProximityState(points: [TouchPoint("w", x: 1.95, y: 0.75)], geometry: geometry)
        let e = UInt32(UInt8(ascii: "e"))
        XCTAssertLessThan(edge.pointToKeyLength(at: 0, e), centre.pointToKeyLength(at: 0, e))
    }

    // MARK: - Dictionary and memory

    func testUserDictionaryRoundTrip() throws {
        let lexicon = try Lexicon(bytes: TrieBuilder.build([("café", 200), ("cafe", 100), ("Kharag", 180)]))
        XCTAssertEqual(lexicon.words(forKey: Lexicon.key("cafe")).map(\.text), ["café", "cafe"])
        XCTAssertEqual(lexicon.words(forKey: Lexicon.key("kharag")).map(\.text), ["Kharag"])
        XCTAssertTrue(lexicon.words(forKey: Lexicon.key("khar")).isEmpty)
    }

    func testBundledDictionaryContents() throws {
        let lexicon = try Lexicon(contentsOf: XCTUnwrap(LatinEnglishEngine.bundledDictionary))
        XCTAssertGreaterThan(lexicon.wordCount, 150_000)
        XCTAssertEqual(lexicon.words(forKey: Lexicon.key("the")).first?.probability, 222)
        XCTAssertFalse(lexicon.bigrams(after: nil).isEmpty)
        XCTAssertLessThan(lexicon.byteCount, 10_000_000)
    }

    func testMemoryAndSpeed() throws {
        let before = Memory.current()
        let url = try XCTUnwrap(LatinEnglishEngine.bundledDictionary)
        let engine = try LatinEnglishEngine(dictionary: url, learned: LearnedWords(defaults: defaults))
        let words = ["teh", "becuase", "hwllo", "mornin", "keybaord", "definately", "the", "acommodate"]
        let start = Date()
        var count = 0
        for _ in 0..<3 {
            for word in words {
                // Every prefix, as when typing letter by letter.
                for end in word.indices.dropFirst() {
                    _ = engine.suggestions(for: TypingContext(textBeforeCursor: "I think " + word[..<end]))
                    count += 1
                }
            }
        }
        let perQuery = Date().timeIntervalSince(start) * 1000 / Double(count)
        let after = Memory.current()
        print(String(format: "LatinEnglishEngine: dictionary %.2f MB mapped; heap +%.1f MB, file-backed +%.1f MB after %d queries; %.1f ms/query",
                     Double(engine.dictionaryBytes) / 1_048_576, after.anonymousMB - before.anonymousMB,
                     after.fileMB - before.fileMB, count, perQuery))
        if before.anonymousMB > 0 {
            XCTAssertLessThan(after.anonymousMB - before.anonymousMB, 20, "engine heap growth")
        }
    }
}

/// Resident memory split like iOS counts it: anonymous (heap, counts towards
/// the keyboard's limit) vs file-backed (the mapped dictionary, clean pages).
/// Linux only; zero elsewhere.
private enum Memory {
    struct Sample { let anonymousMB: Double; let fileMB: Double }

    static func current() -> Sample {
        guard let status = try? String(contentsOfFile: "/proc/self/status", encoding: .utf8) else {
            return Sample(anonymousMB: 0, fileMB: 0)
        }
        func kB(_ field: String) -> Double {
            guard let line = status.split(separator: "\n").first(where: { $0.hasPrefix(field) }) else { return 0 }
            return Double(line.split(separator: " ").dropFirst().first ?? "0") ?? 0
        }
        return Sample(anonymousMB: kB("RssAnon:") / 1024, fileMB: kB("RssFile:") / 1024)
    }
}
