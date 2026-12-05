import XCTest
@testable import YiglyCore

/// A spell checker from a table: the words it does not know, and what it would write instead.
final class FakeSpeller: SpellChecker {
    var guessesFor: [String: [String]]
    private(set) var asked: [String] = []

    init(_ guessesFor: [String: [String]]) {
        self.guessesFor = guessesFor
    }

    func isMisspelled(_ word: String) -> Bool {
        asked.append(word)
        return guessesFor[word] != nil
    }

    func guesses(for word: String) -> [String] { guessesFor[word] ?? [] }
}

/// Offline spelling alerts of the iOS keyboard (`SpellingAlerts`): which words are read, the
/// UTF-16 offsets, and what an alert carries.
final class SpellingAlertsTests: XCTestCase {
    private let speller = FakeSpeller([
        "recieve": ["receive", "relieve", "recipe", "reprieve"],
        "Recieve": ["Receive"],
        "teh": ["the", "tea"],
        "Teh": ["The"],
        "doesnt": ["doesn't"],
        "Tashi": ["Trash"],
        "NASA": ["NASAL"],
        "iPhone": ["phone"],
        "yigly": ["ugly"],
        "txt": ["text"],
        "xqzv": [],
        "wierd": ["wierd", " weird ", "weird", ""],
    ])

    private func find(_ text: String, unfinished: Bool = true) -> [GrammarCorrection] {
        SpellingAlerts.find(in: text, checker: speller, includeUnfinished: unfinished)
    }

    /// The alert sits exactly on its word in `text` (UTF-16).
    private func assertPlaced(_ alerts: [GrammarCorrection], in text: String, file: StaticString = #filePath, line: UInt = #line) {
        for a in alerts {
            let at = NSRange(location: a.startIndex, length: a.endIndex - a.startIndex)
            XCTAssertEqual((text as NSString).substring(with: at), a.original, file: file, line: line)
        }
    }

    // MARK: - What an alert is

    func testAMisspeltWordGetsAnAlertWithUpToThreeOptions() {
        let text = "I will recieve it tomorrow."
        let alerts = find(text)
        XCTAssertEqual(alerts.count, 1)
        let a = alerts[0]
        XCTAssertEqual(a.original, "recieve")
        XCTAssertEqual(a.options, ["receive", "relieve", "recipe"], "at most three, best first")
        XCTAssertEqual(a.replacement, "receive", "the first option")
        XCTAssertEqual(a.errorType, "spelling")
        XCTAssertEqual(a.explanation, SpellingAlerts.explanation)
        XCTAssertEqual(a.startIndex, 7)
        XCTAssertEqual(a.endIndex, 14)
        XCTAssertTrue(SpellingAlerts.isAlert(a))
        XCTAssertTrue(CorrectionLocator.isSafe(a))
    }

    func testAFixFromTheServerOrTheAIIsNotAnAlert() {
        XCTAssertFalse(SpellingAlerts.isAlert(QuickCheckThrottleTests.fix("teh", "teh", "the")))
    }

    func testCorrectTextHasNoAlerts() {
        XCTAssertEqual(find("I will receive it tomorrow."), [])
        XCTAssertEqual(find(""), [])
        XCTAssertEqual(find("   \n "), [])
    }

    func testAWordWithNothingToOfferGetsNoAlert() {
        XCTAssertEqual(find("this is xqzv here"), [], "no guess: nothing to pick")
    }

    func testGuessesAreCleaned() {
        // The same word, an empty guess and a repeat are dropped; spaces around a guess go.
        XCTAssertEqual(find("how wierd it is").first?.options, ["weird"])
    }

    func testAHiddenCharacterInAGuessIsRefused() {
        let odd = FakeSpeller(["teh": ["th\u{200B}e", "the"]])
        let alerts = SpellingAlerts.find(in: "teh end", checker: odd, includeUnfinished: true)
        XCTAssertEqual(alerts.first?.options, ["the"])
    }

    // MARK: - Offsets

    func testOffsetsAreUTF16AfterEmoji() {
        let text = "😀👍🏽 I recieve teh 🎉 gift"
        let alerts = find(text)
        XCTAssertEqual(alerts.map(\.original), ["recieve", "teh"])
        assertPlaced(alerts, in: text)
        XCTAssertEqual(alerts[0].startIndex, ("😀👍🏽 I " as NSString).length)
    }

    func testEveryPlaceOfARepeatedWordGetsItsOwnAlertAndTheCheckerIsAskedOnce() {
        let text = "teh cat and teh dog"
        let alerts = find(text)
        XCTAssertEqual(alerts.map(\.startIndex), [0, 12])
        XCTAssertEqual(Set(alerts.map(\.id)).count, 2)
        XCTAssertEqual(speller.asked.filter { $0 == "teh" }.count, 1)
    }

    // MARK: - Tibetan and other scripts

    func testOnlyEnglishIsReadInMixedText() {
        let text = "ང་ཚོས་དཔེ་ཆ་ recieve བྱས་པ་ཡིན། teh book ནི་ཡག་པོ་འདུག"
        let alerts = find(text)
        XCTAssertEqual(alerts.map(\.original), ["recieve", "teh"])
        assertPlaced(alerts, in: text)
        XCTAssertFalse(speller.asked.contains { $0.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) } },
                       "Tibetan never reaches the English checker")
    }

    func testLatinGluedToTibetanIsLeftAlone() {
        XCTAssertEqual(find("དཔེ་ཆ་teh་འདི།"), [])
    }

    func testOtherScriptsAreLeftAlone() {
        let alerts = find("это teh")
        XCTAssertEqual(alerts.map(\.original), ["teh"])
        XCTAssertEqual(alerts.first?.startIndex, 4)
        XCTAssertFalse(speller.asked.contains("это"))
    }

    func testTypographicPunctuationDoesNotHideAWord() {
        let text = "“teh” — recieve…"
        XCTAssertEqual(find(text).map(\.original), ["teh", "recieve"])
        assertPlaced(find(text), in: text)
    }

    // MARK: - What is left alone

    func testNamesAcronymsAndCamelCaseAreLeftAlone() {
        XCTAssertEqual(find("I met Tashi at NASA with an iPhone today"), [])
        XCTAssertFalse(speller.asked.contains("Tashi"))
        XCTAssertFalse(speller.asked.contains("NASA"))
        XCTAssertFalse(speller.asked.contains("iPhone"))
    }

    func testACapitalAtTheStartOfASentenceIsRead() {
        let text = "Recieve this. Teh end!\nTeh start"
        XCTAssertEqual(find(text).map(\.original), ["Recieve", "Teh", "Teh"])
        XCTAssertEqual(find("He said. \"Teh end\"").map(\.original), ["Teh"], "an opening quote before it changes nothing")
        XCTAssertEqual(find("He said \"Teh end\"").map(\.original), [], "a capital in mid-sentence is a name")
    }

    func testLinksAddressesHandlesTagsAndFileNamesAreLeftAlone() {
        for text in ["see https://yigly.app/teh now", "mail teh@yigly.app now", "ask @teh now", "tag #teh now",
                     "open yigly.txt now", "path teh/recieve now", "var teh_recieve now", "win C:\\teh now",
                     "teh2 and 2teh now", "www.teh.com now"] {
            XCTAssertEqual(find(text), [], text)
        }
    }

    func testAnApostropheStaysInsideTheWord() {
        let text = "it doesnt matter, it's fine, the dogs' bowl"
        XCTAssertEqual(find(text).map(\.options), [["doesn't"]])
        XCTAssertTrue(speller.asked.contains("it's"))
        XCTAssertTrue(speller.asked.contains("dogs"))
    }

    func testHyphenatedPartsAreReadOneByOne() {
        let text = "a well-recieve idea"
        XCTAssertEqual(find(text).map(\.original), ["recieve"])
        assertPlaced(find(text), in: text)
    }

    func testOneLetterWordsAreNotAsked() {
        _ = find("a b c I")
        XCTAssertEqual(speller.asked, [])
    }

    // MARK: - The word being typed

    func testTheWordBeingTypedIsNotJudgedWhileTyping() {
        XCTAssertEqual(find("I will recieve", unfinished: false), [])
        XCTAssertEqual(find("I will recieve ", unfinished: false).map(\.original), ["recieve"])
        XCTAssertEqual(find("I will recieve.", unfinished: false).map(\.original), ["recieve"])
        XCTAssertEqual(find("teh cat recieve", unfinished: false).map(\.original), ["teh"])
    }

    func testThePanelReadsTheLastWordToo() {
        XCTAssertEqual(find("I will recieve", unfinished: true).map(\.original), ["recieve"])
    }

    // MARK: - Limits

    func testAVeryLongTextIsNotRead() {
        let long = String(repeating: "teh ", count: SpellingAlerts.maxChars / 4 + 1)
        XCTAssertEqual(find(long), [])
        XCTAssertEqual(speller.asked, [])
    }

    func testAtMostMaxAlerts() {
        let many = String(repeating: "teh ", count: SpellingAlerts.maxAlerts + 15)
        XCTAssertEqual(find(many).count, SpellingAlerts.maxAlerts)
    }

    // MARK: - Merged with the rules' answers (InstantAnswer.merge)

    func testAlertsAloneMakeAnAnswerThatNeverAppliesAGuess() {
        let text = "I recieve teh gift"
        let merged = InstantAnswer.merge(text, tibetan: nil, english: nil, spelling: find(text))
        XCTAssertEqual(merged?.corrections.map(\.original), ["recieve", "teh"])
        XCTAssertEqual(merged?.corrected, text, "a guess is never written into `corrected`")
        XCTAssertEqual(merged?.isCorrect, false)
        XCTAssertEqual(merged?.language, "en")
        XCTAssertNil(InstantAnswer.merge(text, tibetan: nil, english: nil, spelling: []))
    }

    func testAServerFixOnTheSameWordReplacesTheAlert() {
        let text = "I recieve teh gift"
        let server = QuickCheckAnswer(original: text, corrections: [QuickCheckThrottleTests.fix(text, "teh", "the")],
                                      possibleIssues: [])
        let merged = InstantAnswer.merge(text, tibetan: nil, english: server, spelling: find(text))
        XCTAssertEqual(merged?.corrections.map(\.original), ["recieve", "teh"])
        XCTAssertEqual(merged?.corrections.map(SpellingAlerts.isAlert), [true, false])
        XCTAssertEqual(merged?.corrected, "I recieve the gift")
    }

    func testAlertsStayWhenTheServerHasNoAnswerForThisText() {
        // Busy (503 RULES_BUSY), offline, or an answer for older text: only the device's alerts.
        let text = "I recieve teh gift"
        let stale = QuickCheckAnswer(original: "I recieve", corrections: [], possibleIssues: [])
        for english in [nil, stale] {
            let merged = InstantAnswer.merge(text, tibetan: nil, english: english, spelling: find(text))
            XCTAssertEqual(merged?.corrections.map(\.original), ["recieve", "teh"])
        }
    }

    func testThePersonalDictionaryDropsAnAlertOnItsWord() throws {
        let text = "I recieve teh gift"
        let merged = try XCTUnwrap(InstantAnswer.merge(text, tibetan: nil, english: nil, spelling: find(text)))
        let filtered = PersonalDictionary.filter(merged, words: PersonalDictionary.words(in: text, from: ["recieve"]))
        XCTAssertEqual(filtered.corrections.map(\.original), ["teh"])
        XCTAssertEqual(filtered.corrections.first?.options, ["the", "tea"], "the options survive the filter")
    }

    func testOptionsSurvivePlacingAndCleaning() {
        let text = "I recieve it"
        let placed = CorrectionLocator.place(find(text), serverText: text, in: text).map(\.cleaned)
        XCTAssertEqual(placed.first?.options, ["receive", "relieve", "recipe"])
        XCTAssertEqual(ReviewFixes(text: text).placed(placed[0]).options, placed[0].options)
    }

    func testTheServersCorrectionsDecodeWithoutOptions() throws {
        let json = #"{"error_type":"spelling","original":"teh","replacement":"the","start_index":0,"end_index":3,"explanation":"x","options":["a"]}"#
        let c = try JSONDecoder().decode(GrammarCorrection.self, from: Data(json.utf8))
        XCTAssertNil(c.options, "only this device sets options: a server field of that name is not read")
    }
}
