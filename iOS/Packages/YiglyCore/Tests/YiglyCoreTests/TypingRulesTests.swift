import XCTest
@testable import YiglyCore

/// "Check while typing": the rules read the field after a typing pause; ✨ shows the count.
@MainActor
final class TypingRulesTests: XCTestCase {
    private var rules: FakeInstant!
    private var typing: TypingRules!
    private var changes = 0

    private let text = "དཔེ་མཛོད་གི་ནང་ལ་ལས་ཁུངས་གྱི་ཚོགས་འདུ།"

    override func setUp() async throws {
        rules = FakeInstant()
        rules.fixes[text] = [ReviewSessionTests.fix(text, "གི", "ཀྱི"), ReviewSessionTests.fix(text, "གྱི", "ཀྱི")]
        changes = 0
        // A pause of no time: the test decides when "typing stopped" by letting tasks run.
        typing = TypingRules(instant: { [rules] in await rules!.check($0) }, pause: { _ in await Task.yield() })
        typing.onChange = { [weak self] in self?.changes += 1 }
        typing.enabled = true
    }

    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    func testTheCountShowsAfterAPause() async {
        typing.textChanged(text)
        XCTAssertEqual(typing.count, 0, "not before the pause")
        await settle()
        XCTAssertEqual(typing.count, 2)
        XCTAssertEqual(changes, 1)
        XCTAssertEqual(rules.read, [text])
    }

    func testOffByDefaultAndOffReadsNothing() async {
        let off = TypingRules(instant: { [rules] in await rules!.check($0) }, pause: { _ in })
        XCTAssertFalse(off.enabled)
        off.textChanged(text)
        await settle()
        XCTAssertEqual(off.count, 0)
        XCTAssertTrue(rules.read.isEmpty)
    }

    func testTurningItOffClearsTheCount() async {
        typing.textChanged(text)
        await settle()
        typing.enabled = false
        XCTAssertEqual(typing.count, 0)
    }

    func testOnlyTheLastTextOfABurstIsRead() async {
        typing.textChanged("དཔེ་")
        typing.textChanged("དཔེ་མཛོད་")
        typing.textChanged(text)
        await settle()
        XCTAssertEqual(rules.read, [text])
        XCTAssertEqual(typing.count, 2)
    }

    func testTheSameTextIsNotReadTwice() async {
        typing.textChanged(text)
        await settle()
        typing.textChanged(text)
        await settle()
        XCTAssertEqual(rules.read.count, 1)
    }

    func testAPrivateFieldOrTextWithoutTibetanClearsTheCountAtOnce() async {
        typing.textChanged(text)
        await settle()
        typing.textChanged(nil)
        XCTAssertEqual(typing.count, 0)
        typing.textChanged(text)
        await settle()
        typing.textChanged("She go to school.")
        XCTAssertEqual(typing.count, 0)
        XCTAssertEqual(rules.read, [text, text], "English is never given to the Tibetan rules")
    }

    func testTheCountStaysWhileTheRulesReadNewText() async {
        typing.textChanged(text)
        await settle()
        rules.hold = true
        typing.textChanged(text + " ཀ")
        await settle()
        XCTAssertEqual(typing.count, 2, "no flicker while typing")
        rules.release()
        await settle()
        XCTAssertEqual(typing.count, 0, "the new text has no answer in the table")
    }

    func testAnAnswerForOlderTextIsIgnored() async {
        rules.hold = true
        typing.textChanged(text)
        await settle()
        typing.textChanged("ཀ་ཁ")
        rules.release()
        await settle()
        XCTAssertEqual(typing.count, 0)
    }

    func testTheCountUsesThePanelsFilters() async {
        // A no-op fix is dropped by the locator, as the panel drops it.
        rules.fixes[text] = [ReviewSessionTests.fix(text, "གི", "གི")]
        typing.textChanged(text)
        await settle()
        XCTAssertEqual(typing.count, 0)
    }

    func testResetForgetsTheText() async {
        typing.textChanged(text)
        await settle()
        typing.reset()
        XCTAssertEqual(typing.count, 0)
        typing.textChanged(text)
        await settle()
        XCTAssertEqual(rules.read.count, 2, "read again after the panel or keyboard closed")
    }

    func testSettingsKeyIsOffByDefault() async {
        let defaults = UserDefaults(suiteName: "TypingRulesTests-\(UUID().uuidString)")!
        let settings = KeyboardSettings(defaults: defaults)
        XCTAssertFalse(settings.checkWhileTyping)
        settings.checkWhileTyping = true
        XCTAssertTrue(KeyboardSettings(defaults: defaults).checkWhileTyping)
    }
}
