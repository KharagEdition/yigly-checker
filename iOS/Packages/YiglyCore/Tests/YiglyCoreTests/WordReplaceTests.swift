import XCTest
@testable import YiglyCore

// Hosts: `ScalarDeleteDocument` (one scalar per backspace, as some apps do inside a Tibetan
// stack) and `StuckDeleteDocument` (backspace ignored) are in DocumentEditorTests.swift.

/// A host whose backspace removes two characters: more than was asked.
@MainActor
final class GreedyDeleteDocument: FakeDocument {
    override func deleteBackward() {
        super.deleteBackward()
        super.deleteBackward()
    }
}

/// Replacing the word before the cursor with a suggestion or an autocorrection (audit KBD-6):
/// delete until the text before the cursor no longer ends with the word, checking each delete,
/// instead of a fixed number of grapheme deletes.
final class WordReplaceTests: XCTestCase {
    static let model: TibetanLanguageModel = {
        try! TibetanLanguageModel(contentsOf: SharedFixtures.url("tibetan-fixture.ylm"))
    }()

    @MainActor
    private func tibetanTyping(_ doc: TextDocument) -> TypingEngine {
        let defaults = UserDefaults(suiteName: "WordReplaceTests-\(UUID().uuidString)")!
        defaults.set("tibetan", forKey: "script")
        let typing = TypingEngine(english: NoEnglishEngine(), tibetan: TibetanSuggestionEngine(model: Self.model),
                                  settings: defaults)
        typing.document = doc
        typing.refresh()
        return typing
    }

    // MARK: - DocumentEditor.deleteBeforeCursor

    @MainActor func testDeletesAStackAHostRemovesScalarByScalar() async {
        let doc = ScalarDeleteDocument("བོད་རྒྱ")
        XCTAssertTrue(DocumentEditor.deleteBeforeCursor("རྒྱ", in: doc))
        XCTAssertEqual(doc.text, "བོད་")
    }

    @MainActor func testDeletesAStackAHostRemovesWhole() async {
        let doc = FakeDocument("བོད་རྒྱ")
        XCTAssertTrue(DocumentEditor.deleteBeforeCursor("རྒྱ", in: doc))
        XCTAssertEqual(doc.text, "བོད་")
    }

    @MainActor func testRefusesAWordThatIsNotBeforeTheCursor() async {
        let doc = FakeDocument("བོད་རྒྱ")
        XCTAssertFalse(DocumentEditor.deleteBeforeCursor("ཀ", in: doc))
        XCTAssertEqual(doc.text, "བོད་རྒྱ")
    }

    @MainActor func testAHostThatDeletesTooMuchIsUndone() async {
        let doc = GreedyDeleteDocument("I has teh")
        XCTAssertFalse(DocumentEditor.deleteBeforeCursor("h", in: doc))
        XCTAssertEqual(doc.text, "I has teh", "what the host removed is typed back")
    }

    @MainActor func testAHostThatIgnoresBackspaceChangesNothing() async {
        let doc = StuckDeleteDocument("teh")
        XCTAssertFalse(DocumentEditor.deleteBeforeCursor("teh", in: doc))
        XCTAssertEqual(doc.text, "teh")
    }

    // MARK: - TypingEngine

    /// Before: one grapheme delete for རྒྱ removed only ྱ in such a host, leaving རྒ before the pick.
    @MainActor func testTappingAPredictionReplacesTheWholeStackInAScalarHost() async {
        let doc = ScalarDeleteDocument("བོད་རྒྱ")
        let typing = tibetanTyping(doc)
        guard let pick = typing.suggestions.first else { return XCTFail("no suggestions") }
        typing.choose(pick)
        XCTAssertEqual(doc.text, "བོད་" + pick.text + "་")
    }

    @MainActor func testAPredictionIsNotTypedWhenTheWordCantBeRemoved() async {
        let doc = StuckDeleteDocument("བོད་རྒྱ")
        let typing = tibetanTyping(doc)
        guard let pick = typing.suggestions.first else { return XCTFail("no suggestions") }
        typing.choose(pick)
        XCTAssertEqual(doc.text, "བོད་རྒྱ", "no half-replaced word")
    }

    @MainActor func testTibetanAutocorrectInAScalarHost() async {
        let doc = ScalarDeleteDocument("བོད་")
        let typing = tibetanTyping(doc)
        for key in ["ཀ", "ཡ", "\u{0F72}"] { typing.handle(.text(key)) }
        typing.handle(.text(TibetanScript.tsheg))
        XCTAssertEqual(doc.text, "བོད་ཀྱི་")
        typing.handle(.backspace)
        XCTAssertEqual(doc.text, "བོད་ཀཡི", "backspace undoes the autocorrection")
    }
}

private final class NoEnglishEngine: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}
