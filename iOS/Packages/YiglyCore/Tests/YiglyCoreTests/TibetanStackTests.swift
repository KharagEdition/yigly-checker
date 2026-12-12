import XCTest
@testable import YiglyCore

/// ྄ (the stack key) and ␣ where they meet autocorrect, a selection and Wylie. Same cases as
/// Android's TibetanStackTest.
// Test methods (not the class) are main-actor isolated so Linux test discovery can call them.
final class TibetanStackTests: XCTestCase {

    private class NoWords: SuggestionEngine {
        func suggestions(for context: TypingContext) -> [Suggestion] { [] }
        func autocorrection(for word: String, context: TypingContext) -> String? { nil }
        func learn(_ word: String) {}
    }

    /// Corrects every syllable, so a test sees at once when autocorrect ran.
    private final class AlwaysCorrects: NoWords {
        override func autocorrection(for word: String, context: TypingContext) -> String? { "བདག" }
    }

    /// Something is selected: the first delete removes it, typing replaces it.
    private final class SelectedDocument: FakeDocument {
        var selected = true
        override var hasSelection: Bool { selected }
        override func deleteBackward() {
            if selected { selected = false } else { super.deleteBackward() }
        }
        override func insertText(_ inserted: String) {
            selected = false
            super.insertText(inserted)
        }
    }

    @MainActor
    private func engine(_ doc: TextDocument, _ tibetan: SuggestionEngine? = nil) -> TypingEngine {
        let defaults = UserDefaults(suiteName: "TibetanStackTests-" + UUID().uuidString)!
        defaults.set(TypingEngine.Script.tibetan.rawValue, forKey: KeyboardSettings.Key.script)
        let engine = TypingEngine(english: NoWords(), tibetan: tibetan, settings: defaults)
        engine.document = doc
        return engine
    }

    @MainActor
    private func type(_ engine: TypingEngine, _ keys: String...) {
        for key in keys { engine.handle(.text(key)) }
    }

    @MainActor func testASyllableWithAWaitingStackIsNeverReplaced() async {
        for (key, text) in [(KeyAction.text("་"), "་"), (.space, " ")] {
            let doc = ScalarDeleteDocument("")
            let engine = engine(doc, AlwaysCorrects())
            type(engine, "བ", "ད", "\u{0F84}")
            engine.handle(key)
            XCTAssertEqual(doc.text, "བད\u{0F84}" + text)
        }
        // Control: without ྄ the same engine corrects.
        let doc = ScalarDeleteDocument("")
        type(engine(doc, AlwaysCorrects()), "བ", "ད", "་")
        XCTAssertEqual(doc.text, "བདག་")
    }

    @MainActor func testASubjoinedKeyTakesThePlaceOfTheStackSign() async {
        for key in ["\u{0FB2}", "\u{0FB1}", "\u{0FAD}", "\u{0FB3}"] {
            let doc = FakeDocument("")
            type(engine(doc), "ས", "\u{0F84}", key)
            XCTAssertEqual(doc.text, "ས" + key)
        }
    }

    @MainActor func testStackingOverASelectionRemovesTheStackSignToo() async {
        let doc = SelectedDocument("ས\u{0F84}")
        type(engine(doc), "ག")
        XCTAssertEqual(doc.text, "སྒ")
    }

    @MainActor func testWithWylieOnSpaceStillTypesTheTshegOnTheNumbersPage() async {
        let doc = FakeDocument("བོད")
        let engine = engine(doc)
        engine.handle(.toggleWylie)
        engine.handle(.page(.numbers))
        engine.handle(.space)
        XCTAssertEqual(doc.text, "བོད་")
    }
}
