import XCTest
@testable import YiglyCore

/// The keyboard's rule for sensitive fields (IOS-1), same policy as Android's FieldPrivacyTest.
final class FieldPrivacyTests: XCTestCase {

    private func privacy(secure: Bool = false, type: String? = nil, keyboard: Int? = 0,
                         noAutocorrect: Bool = false) -> FieldPrivacy {
        FieldPrivacy.of(isSecure: secure, contentType: type, keyboardType: keyboard, autocorrectionOff: noAutocorrect)
    }

    func testOrdinaryFieldAllowsEverything() {
        for type in [nil, "emailAddress", "username", "name", "fullStreetAddress"] {
            let p = privacy(type: type)
            // Only the automatic capital is different in an email or username field.
            let address = type == "emailAddress" || type == "username"
            XCTAssertEqual(p, FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: false, isAddress: address),
                           "\(type ?? "nil")")
            XCTAssertTrue(p.mayLearn && p.maySuggest && p.maySend)
        }
    }

    func testPasswordCodeAndCardContentTypesBlockEverything() {
        let sensitive = ["password", "newPassword", "oneTimeCode", "creditCardNumber", "creditCardSecurityCode",
                         "creditCardExpiration", "creditCardExpirationMonth", "creditCardName"]
        for type in sensitive {
            let p = privacy(type: type)
            XCTAssertTrue(p.isPassword, type)
            XCTAssertFalse(p.mayLearn, type)
            XCTAssertFalse(p.maySuggest, type)
            XCTAssertFalse(p.maySend || p.maySendOnTap, type)
        }
    }

    func testSecureEntryBlocksEverything() {
        let p = privacy(secure: true)
        XCTAssertFalse(p.mayLearn || p.maySuggest || p.mayAutocorrect || p.maySend || p.maySendOnTap)
    }

    func testPasswordShownAsPlainTextIsStillAPassword() {
        // "Show password" swaps the secure field for a plain one that keeps `.password`.
        XCTAssertFalse(privacy(secure: false, type: "password").maySend)
    }

    func testNumberPadsNeitherLearnNorSend() {
        for keyboard in [4, 11] {  // .numberPad, .asciiCapableNumberPad
            let p = privacy(keyboard: keyboard)
            XCTAssertFalse(p.mayLearn)
            XCTAssertFalse(p.maySend || p.maySendOnTap)
            XCTAssertTrue(p.maySuggest)
        }
        XCTAssertEqual(privacy(keyboard: 7), FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: false, isAddress: true),
                       ".emailAddress keyboard is ordinary but for the automatic capital")
    }

    func testAutocorrectionOffKeepsTheBarAndSendsOnlyOnATap() {
        let p = privacy(noAutocorrect: true)
        XCTAssertTrue(p.maySuggest)
        XCTAssertFalse(p.mayAutocorrect || p.mayLearn || p.maySend)
        XCTAssertTrue(p.maySendOnTap, "the user tapped an AI action")
        XCTAssertFalse(privacy(secure: true, noAutocorrect: true).maySuggest, "a password stays blank")
    }
}

/// A suggestion engine that records what it was taught.
private final class SpyEngine: SuggestionEngine, CommitObserving {
    var learned: [String] = []
    var committed: [String] = []
    var suggestionCalls = 0

    func suggestions(for context: TypingContext) -> [Suggestion] {
        suggestionCalls += 1
        return context.currentWord.isEmpty ? [] : [Suggestion(context.currentWord, kind: .verbatim)]
    }

    func autocorrection(for word: String, context: TypingContext) -> String? {
        word.lowercased() == "teh" ? WordCase.match("the", to: word) : nil
    }

    func learn(_ word: String) { learned.append(word) }
    func didCommit(_ syllable: String, context: TypingContext) { committed.append(syllable) }
}

/// TypingEngine in a private field (the engine holds its document weakly, so each test keeps it): nothing learned, no suggestions or autocorrect.
// Test methods (not the class) are main-actor isolated so Linux test discovery can call them.
final class TypingEnginePrivacyTests: XCTestCase {

    @MainActor
    private func make(_ script: TypingEngine.Script, privacy: FieldPrivacy)
        -> (TypingEngine, FakeDocument, SpyEngine, SpyEngine) {
        let defaults = UserDefaults(suiteName: "TypingEnginePrivacyTests-\(UUID().uuidString)")!
        defaults.set(script.rawValue, forKey: "script")
        let english = SpyEngine(), tibetan = SpyEngine()
        let engine = TypingEngine(english: english, tibetan: tibetan, settings: defaults)
        let doc = FakeDocument("")
        engine.document = doc
        engine.privacy = privacy
        engine.refresh()
        return (engine, doc, english, tibetan)
    }

    private let password = FieldPrivacy(isPassword: true, noLearning: false, noSuggestions: false)
    private let pin = FieldPrivacy(isPassword: false, noLearning: true, noSuggestions: false)

    @MainActor func testPasswordFieldHasNoSuggestionsAndNoAutocorrect() async {
        let (engine, doc, english, _) = make(.english, privacy: password)
        for key in "teh" { engine.handle(.text(String(key))) }
        XCTAssertEqual(engine.suggestions, [])
        XCTAssertEqual(english.suggestionCalls, 0, "the field's text is not even shown to the engine")
        engine.handle(.space)
        XCTAssertEqual(doc.text, "teh ", "no autocorrect, and no automatic capital in a password")

        let (normal, normalDoc, _, _) = make(.english, privacy: .normal)
        for key in "teh" { normal.handle(.text(String(key))) }
        normal.handle(.space)
        XCTAssertEqual(normalDoc.text, "The ", "control: an ordinary field autocorrects")
    }

    @MainActor func testPasswordFieldLearnsNothing() async {
        let (engine, doc, english, _) = make(.english, privacy: password)
        engine.choose(Suggestion("hunter2", kind: .verbatim))
        XCTAssertEqual(english.learned, [])
        XCTAssertEqual(doc.text, "hunter2 ", "the suggestion was still typed")
    }

    @MainActor func testTibetanCommitsAreNotObservedInPrivateFields() async {
        for privacy in [password, pin] {
            let (engine, doc, _, tibetan) = make(.tibetan, privacy: privacy)
            engine.handle(.text("ཀ"))
            engine.handle(.text(TibetanScript.tsheg))
            engine.choose(Suggestion("ཁ", kind: .verbatim))
            XCTAssertEqual(doc.text, "ཀ་ཁ་", "\(privacy)")
            XCTAssertEqual(tibetan.committed, [], "\(privacy)")
            XCTAssertEqual(tibetan.learned, [], "\(privacy)")
        }
    }

    @MainActor func testNormalFieldStillLearnsAndObserves() async {
        let (engine, doc, english, _) = make(.english, privacy: .normal)
        engine.choose(Suggestion("kharag", kind: .verbatim))
        XCTAssertEqual(english.learned, ["kharag"])
        XCTAssertEqual(doc.text, "kharag ")

        let (tEngine, tDoc, _, tibetan) = make(.tibetan, privacy: .normal)
        tEngine.handle(.text("ཀ"))
        tEngine.handle(.text(TibetanScript.tsheg))
        XCTAssertEqual(tibetan.committed, ["ཀ"])
        XCTAssertEqual(tDoc.text, "ཀ་")
    }

    @MainActor func testAutocorrectionOffFieldSuggestsButNeverCorrectsOrLearns() async {
        let noAutocorrect = FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: true)
        let (engine, doc, english, _) = make(.english, privacy: noAutocorrect)
        for key in "teh" { engine.handle(.text(String(key))) }
        XCTAssertEqual(engine.suggestions.map(\.text), ["Teh"])
        XCTAssertFalse(engine.suggestions.contains { $0.isAutocorrect })
        engine.handle(.space)
        XCTAssertEqual(doc.text, "Teh ", "no autocorrect")
        engine.choose(Suggestion("kharag", kind: .verbatim))
        XCTAssertEqual(english.learned, [])
    }

    @MainActor func testPinFieldStillSuggestsButLearnsNothing() async {
        let (engine, doc, english, _) = make(.english, privacy: pin)
        engine.handle(.text("1"))
        XCTAssertFalse(engine.suggestions.isEmpty)
        engine.choose(Suggestion("1234", kind: .verbatim))
        XCTAssertEqual(english.learned, [])
        XCTAssertEqual(doc.text, "1234 ")
    }
}
