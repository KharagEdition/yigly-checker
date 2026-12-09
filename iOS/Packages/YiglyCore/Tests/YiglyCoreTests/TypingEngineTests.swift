import XCTest
@testable import YiglyCore

/// English engine stand-in: fixes "teh" -> "the", suggests nothing else, records learned words.
private final class FakeEnglish: SuggestionEngine {
    var learned: [String] = []

    func suggestions(for context: TypingContext) -> [Suggestion] {
        context.currentWord.isEmpty ? [] : [Suggestion(context.currentWord, kind: .verbatim)]
    }

    func autocorrection(for word: String, context: TypingContext) -> String? {
        guard !learned.contains(word) else { return nil }
        return word.lowercased() == "teh" ? WordCase.match("the", to: word) : nil
    }

    func learn(_ word: String) { learned.append(word) }
}

/// Typing behaviour of the keyboard, key press by key press.
// Test methods (not the class) are main-actor isolated so Linux test discovery can call them.
final class TypingEngineTests: XCTestCase {

    private var clock = Date(timeIntervalSince1970: 0)

    @MainActor
    private func makeEngine(script: TypingEngine.Script, wylie: Bool = false, text: String = "",
                            autocorrect: Bool? = nil, switches: [String: Bool] = [:])
        -> (TypingEngine, FakeDocument, FakeEnglish) {
        let defaults = UserDefaults(suiteName: "TypingEngineTests-\(UUID().uuidString)")!
        defaults.set(script.rawValue, forKey: "script")
        defaults.set(wylie, forKey: "wylie")
        if let autocorrect { defaults.set(autocorrect, forKey: KeyboardSettings.Key.autocorrect) }
        for (key, on) in switches { defaults.set(on, forKey: key) }
        let english = FakeEnglish()
        let engine = TypingEngine(english: english, settings: defaults, now: { [unowned self] in self.clock })
        let doc = FakeDocument(text)
        engine.document = doc
        engine.refresh()
        return (engine, doc, english)
    }

    /// Types each character of `keys` as a text key; " " is the space bar.
    @MainActor
    private func type(_ keys: String, into engine: TypingEngine) {
        for character in keys {
            engine.handle(character == " " ? .space : .text(String(character)))
            clock.addTimeInterval(1)  // no accidental double-taps
        }
    }

    // MARK: - English

    @MainActor func testEnglishAutoCapitalizesSentenceStart() async {
        let (engine, doc, _) = makeEngine(script: .english)
        type("hi. ok", into: engine)
        XCTAssertEqual(doc.text, "Hi. Ok")
    }

    @MainActor func testShiftOnceThenOffAndDoubleTapLocks() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "x ")
        engine.handle(.shift)
        type("ab", into: engine)
        XCTAssertEqual(doc.text, "x Ab")

        engine.handle(.shift)
        clock.addTimeInterval(0.1)
        engine.handle(.shift)
        XCTAssertEqual(engine.shift, .locked)
        type("cd", into: engine)
        XCTAssertEqual(doc.text, "x AbCD")
    }

    @MainActor func testTurningShiftOffAtSentenceStartSticks() async {
        let (engine, doc, _) = makeEngine(script: .english)
        XCTAssertEqual(engine.shift, .once, "auto-capitalized at the start")
        engine.handle(.shift)
        XCTAssertEqual(engine.shift, .off)
        type("ok", into: engine)
        XCTAssertEqual(doc.text, "ok")
    }

    @MainActor func testAutocorrectSwitchOffLeavesWordsAlone() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "I saw ", autocorrect: false)
        type("teh ", into: engine)
        XCTAssertEqual(doc.text, "I saw teh ")
    }

    @MainActor func testAutocorrectOnSpaceAndBackspaceUndoes() async {
        let (engine, doc, english) = makeEngine(script: .english, text: "I saw ")
        type("teh ", into: engine)
        XCTAssertEqual(doc.text, "I saw the ")

        engine.handle(.backspace)
        XCTAssertEqual(doc.text, "I saw teh", "backspace right after an autocorrection restores the typed word")
        XCTAssertEqual(english.learned, ["teh"], "and the word is learned")

        type(" ", into: engine)
        XCTAssertEqual(doc.text, "I saw teh ", "a learned word is not corrected again")
    }

    @MainActor func testBackspaceAfterAnotherKeyDoesNotUndo() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "I saw ")
        type("teh x", into: engine)
        engine.handle(.backspace)
        XCTAssertEqual(doc.text, "I saw the ")
    }

    @MainActor func testDoubleSpaceTypesPeriod() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "Done")
        type("  ", into: engine)
        XCTAssertEqual(doc.text, "Done. ")
        XCTAssertEqual(engine.shift, .once)
    }

    // MARK: - Typing switches (K4)

    @MainActor func testTypingSwitchesAreOnByDefault() async {
        let settings = KeyboardSettings(defaults: UserDefaults(suiteName: "K4-\(UUID().uuidString)")!)
        XCTAssertTrue(settings.doubleSpacePeriod)
        XCTAssertTrue(settings.backspaceUndoesAutocorrect)
        XCTAssertTrue(settings.autoCapitalize)
        settings.autoCapitalize = false
        XCTAssertFalse(settings.defaults.bool(forKey: "autoCapitalize"), "same key as Android")
    }

    @MainActor func testDoubleSpacePeriodOffTypesTwoSpaces() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "Done",
                                          switches: [KeyboardSettings.Key.doubleSpacePeriod: false])
        type("  ", into: engine)
        XCTAssertEqual(doc.text, "Done  ")
    }

    @MainActor func testBackspaceUndoOffDeletesOneCharacter() async {
        let (engine, doc, english) = makeEngine(script: .english, text: "I saw ",
                                                switches: [KeyboardSettings.Key.backspaceUndoesAutocorrect: false])
        type("teh ", into: engine)
        XCTAssertEqual(doc.text, "I saw the ")
        engine.handle(.backspace)
        XCTAssertEqual(doc.text, "I saw the")
        XCTAssertEqual(english.learned, [], "nothing is learned when the undo is off")
    }

    @MainActor func testAutoCapitalizeOffKeepsLowerCase() async {
        let (engine, doc, _) = makeEngine(script: .english, switches: [KeyboardSettings.Key.autoCapitalize: false])
        XCTAssertEqual(engine.shift, .off)
        type("hi. ok", into: engine)
        XCTAssertEqual(doc.text, "hi. ok")
    }

    @MainActor func testAutoCapitalizeOffDoubleSpaceStillTypesPeriodWithoutShift() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "done",
                                          switches: [KeyboardSettings.Key.autoCapitalize: false])
        type("  ok", into: engine)
        XCTAssertEqual(doc.text, "done. ok")
    }

    @MainActor func testTypingSwitchesApplyWithoutRebuildingTheEngine() async {
        let defaults = UserDefaults(suiteName: "K4-live-\(UUID().uuidString)")!
        defaults.set(TypingEngine.Script.english.rawValue, forKey: "script")
        let engine = TypingEngine(english: FakeEnglish(), settings: defaults, now: { [unowned self] in self.clock })
        let doc = FakeDocument("Done")
        engine.document = doc
        engine.refresh()
        defaults.set(false, forKey: KeyboardSettings.Key.doubleSpacePeriod)
        type("  ", into: engine)
        XCTAssertEqual(doc.text, "Done  ")
    }

    @MainActor func testChoosingSuggestionReplacesWord() async {
        let (engine, doc, english) = makeEngine(script: .english, text: "Hello wor")
        engine.choose(Suggestion("world", kind: .completion))
        XCTAssertEqual(doc.text, "Hello world ")
        XCTAssertEqual(english.learned, [], "only a verbatim choice is learned")
        type("blorp", into: engine)
        engine.choose(Suggestion("blorp", kind: .verbatim))
        XCTAssertEqual(english.learned, ["blorp"])
    }

    // MARK: - Tibetan standard layout

    @MainActor func testStackKeyBuildsStacks() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        // བ ས Stack ག Stack ར ུ བ ས -> བསྒྲུབས
        type("བས", into: engine)
        engine.handle(.subjoin); clock.addTimeInterval(1); type("ག", into: engine)
        engine.handle(.subjoin); clock.addTimeInterval(1); type("ར", into: engine)
        type("ུབས", into: engine)
        XCTAssertEqual(doc.text, "བསྒྲུབས")
        XCTAssertFalse(engine.subjoinArmed)
    }

    @MainActor func testStackedLongPressAlternateStacksItsFirstLetter() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        // ས, Stack, long-press གྷ (ག + ྷ) -> ས + subjoined ག + ྷ
        type("ས", into: engine)
        engine.handle(.subjoin)
        engine.handle(.text("\u{0F42}\u{0FB7}"))
        XCTAssertEqual(doc.text, "\u{0F66}\u{0F92}\u{0FB7}")
        XCTAssertFalse(engine.subjoinArmed)
    }

    @MainActor func testLongPressAlternateInsertsAsTypedAndShiftCapitalizes() async {
        let (engine, doc, _) = makeEngine(script: .english, text: "caf")
        engine.handle(.text("é"))
        XCTAssertEqual(doc.text, "café")
        engine.handle(.shift)
        engine.handle(.text("é"))
        XCTAssertEqual(doc.text, "caféÉ")
    }

    @MainActor func testDoubleTapStackLocksUntilVowel() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        type("ས", into: engine)
        engine.handle(.subjoin)
        clock.addTimeInterval(0.1)
        engine.handle(.subjoin)
        type("གར", into: engine)
        XCTAssertTrue(engine.subjoinArmed, "still stacking")
        type("ུ", into: engine)
        XCTAssertFalse(engine.subjoinArmed, "a vowel ends the lock")
        type("ག", into: engine)
        XCTAssertEqual(doc.text, "སྒྲུག")
    }

    @MainActor func testStackIsIgnoredWithNothingToStackUnder() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        engine.handle(.subjoin)
        type("ཀ", into: engine)
        XCTAssertEqual(doc.text, "ཀ", "no consonant before it, so a normal letter")
        XCTAssertFalse(engine.subjoinArmed, "the stray tap doesn't linger")
        type("ག", into: engine)
        XCTAssertEqual(doc.text, "ཀག")
    }

    @MainActor func testSingleStackOnVowelKeyGivesVariant() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        type("ཀ", into: engine)
        engine.handle(.subjoin)
        type("ི", into: engine)
        XCTAssertEqual(doc.text, "ཀ\u{0F80}", "PRC behaviour: Stack + ི gives U+0F80")
    }

    @MainActor func testSpaceTypesTshegAndSecondSpaceARealSpace() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        type("བཀྲ ཤིས", into: engine)
        XCTAssertEqual(doc.text, "བཀྲ་ཤིས")
        engine.handle(.space)
        engine.handle(.space)
        XCTAssertEqual(doc.text, "བཀྲ་ཤིས ")
    }

    @MainActor func testShadOrthography() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)
        type("ང།", into: engine)
        XCTAssertEqual(doc.text, "ང་།", "ང keeps a tsheg before the shad")

        let (engine2, doc2, _) = makeEngine(script: .tibetan)
        type("ཀ །", into: engine2)
        XCTAssertEqual(doc2.text, "ཀ།", "a pending tsheg is dropped before the shad")
    }

    @MainActor func testTibetanShiftLayerIsOneShot() async {
        let (engine, doc, _) = makeEngine(script: .tibetan)  // keep `doc`: the engine holds it weakly
        engine.handle(.shift)
        XCTAssertEqual(engine.shift, .once)
        type("ཊ", into: engine)
        XCTAssertEqual(engine.shift, .off)
        XCTAssertEqual(doc.text, "ཊ")
    }

    // MARK: - Wylie

    @MainActor func testWylieTypingCommitsOnSpaceAndShad() async {
        let (engine, doc, _) = makeEngine(script: .tibetan, wylie: true)
        type("bkra", into: engine)
        XCTAssertEqual(doc.text, "", "nothing is inserted while typing a syllable")
        XCTAssertEqual(engine.wylieBuffer, "bkra")
        XCTAssertEqual(engine.wyliePreview, "བཀྲ")
        type(" shis/", into: engine)
        XCTAssertEqual(doc.text, "བཀྲ་ཤིས།")
        XCTAssertEqual(engine.wylieBuffer, "")
    }

    @MainActor func testWylieNgaKeepsTshegBeforeShad() async {
        let (engine, doc, _) = makeEngine(script: .tibetan, wylie: true)
        type("nga/", into: engine)
        XCTAssertEqual(doc.text, "ང་།")
    }

    @MainActor func testWylieBackspaceEditsBufferFirst() async {
        let (engine, doc, _) = makeEngine(script: .tibetan, wylie: true, text: "ཀ་")
        type("gyx", into: engine)
        engine.handle(.backspace)
        XCTAssertEqual(engine.wylieBuffer, "gy")
        type("a ", into: engine)
        XCTAssertEqual(doc.text, "ཀ་གྱ་")
    }

    @MainActor func testWylieShiftGivesCapitals() async {
        let (engine, doc, _) = makeEngine(script: .tibetan, wylie: true)
        engine.handle(.shift)
        type("t", into: engine)
        type("a ", into: engine)
        XCTAssertEqual(doc.text, "ཊ་", "T is retroflex ཊ in EWTS")
    }

    @MainActor func testSwitchingScriptCommitsBufferAndIsRemembered() async {
        let defaults = UserDefaults(suiteName: "TypingEngineTests-switch-\(UUID().uuidString)")!
        defaults.set("tibetan", forKey: "script")
        defaults.set(true, forKey: "wylie")
        let engine = TypingEngine(english: FakeEnglish(), settings: defaults)
        let doc = FakeDocument("")
        engine.document = doc
        type("ka", into: engine)
        engine.handle(.switchScript)
        XCTAssertEqual(doc.text, "ཀ")
        XCTAssertEqual(engine.script, .english)
        XCTAssertEqual(defaults.string(forKey: "script"), "english")
        XCTAssertEqual(TypingEngine(english: FakeEnglish(), settings: defaults).script, .english)
    }
}
