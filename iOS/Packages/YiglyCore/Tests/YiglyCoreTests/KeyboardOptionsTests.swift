import XCTest
@testable import YiglyCore

/// English engine stand-in that suggests nothing and never corrects.
private final class SilentEnglish: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}

/// The keyboard options Android added first (KeyboardOptionsTest.kt): number row, keyboard height,
/// key preview, the space-bar cursor slide, typing emoji and clipboard items as they are, and the
/// keyboard's heights.
// Test methods (not the class) are main-actor isolated so Linux test discovery can call them.
final class KeyboardOptionsTests: XCTestCase {

    private func freshDefaults() -> UserDefaults {
        UserDefaults(suiteName: "KeyboardOptionsTests-\(UUID().uuidString)")!
    }

    @MainActor
    private func makeEngine(script: TypingEngine.Script, wylie: Bool = false, text: String = "")
        -> (TypingEngine, FakeDocument) {
        let defaults = freshDefaults()
        defaults.set(script.rawValue, forKey: KeyboardSettings.Key.script)
        defaults.set(wylie, forKey: KeyboardSettings.Key.wylie)
        let engine = TypingEngine(english: SilentEnglish(), settings: defaults)
        let doc = FakeDocument(text)
        engine.document = doc
        engine.refresh()
        return (engine, doc)
    }

    // MARK: - Settings

    func testDefaults() {
        let settings = KeyboardSettings(defaults: freshDefaults())
        XCTAssertFalse(settings.numberRow)
        XCTAssertEqual(settings.keyboardHeight, 100)
        XCTAssertEqual(settings.landscapeHeight, 100)
        XCTAssertEqual(settings.keyTextSize, 100)
        XCTAssertFalse(settings.borderlessKeys)
        XCTAssertTrue(settings.keyPreview)
    }

    func testSettingsAreStoredUnderAndroidsKeys() {
        let defaults = freshDefaults()
        let settings = KeyboardSettings(defaults: defaults)
        settings.numberRow = true
        settings.keyboardHeight = 112
        settings.keyPreview = false
        let again = KeyboardSettings(defaults: defaults)
        XCTAssertTrue(again.numberRow)
        XCTAssertEqual(again.keyboardHeight, 112)
        XCTAssertFalse(again.keyPreview)
        // Same raw keys and values as Android, so both apps describe the same switches.
        XCTAssertEqual(defaults.object(forKey: "keyboardHeight") as? Int, 112)
        XCTAssertEqual(defaults.object(forKey: "numberRow") as? Bool, true)
        XCTAssertEqual(defaults.object(forKey: "keyPreview") as? Bool, false)
    }

    func testUnknownHeightReadsAsNormal() {
        XCTAssertEqual(KeyboardHeight.percent(from: "nonsense"), 100)
        XCTAssertEqual(KeyboardHeight.percent(from: nil), 100)
        XCTAssertEqual(KeyboardHeight.percent(from: Date()), 100)
    }

    // MARK: - Size and fit (K2, Android's KeyboardSizeSettingsTest)

    func testOldHeightNamesMigrateToPercents() {
        XCTAssertEqual(KeyboardHeight.percent(from: "short"), 88)
        XCTAssertEqual(KeyboardHeight.percent(from: "normal"), 100)
        XCTAssertEqual(KeyboardHeight.percent(from: "tall"), 112)
        for (name, percent) in [("short", 88), ("normal", 100), ("tall", 112)] {
            let defaults = freshDefaults()
            defaults.set(name, forKey: "keyboardHeight")
            let settings = KeyboardSettings(defaults: defaults)
            XCTAssertEqual(settings.keyboardHeight, percent)
            XCTAssertEqual(defaults.object(forKey: "keyboardHeight") as? Int, percent,
                           "rewritten as a number, so the app's slider shows it")
        }
    }

    func testHeightAndTextSizeAreClampedAndReadFromAnyNumberForm() {
        let defaults = freshDefaults()
        let settings = KeyboardSettings(defaults: defaults)
        settings.keyboardHeight = 200
        XCTAssertEqual(settings.keyboardHeight, 130)
        settings.keyboardHeight = 10
        XCTAssertEqual(settings.keyboardHeight, 80)
        defaults.set("120", forKey: "keyboardHeight")  // Android's string form
        XCTAssertEqual(settings.keyboardHeight, 120)
        defaults.set(104.0, forKey: "keyboardHeight")
        XCTAssertEqual(settings.keyboardHeight, 104)
        settings.keyTextSize = 300
        XCTAssertEqual(settings.keyTextSize, 140)
        settings.keyTextSize = 50
        XCTAssertEqual(settings.keyTextSize, 80)
        defaults.set("125", forKey: "keyTextSize")
        XCTAssertEqual(settings.keyTextSize, 125)
        XCTAssertEqual([KeyboardHeight.min, KeyboardHeight.max, KeyboardHeight.step], [80, 130, 2])
        XCTAssertEqual([KeyTextSize.min, KeyTextSize.max, KeyTextSize.step], [80, 140, 5])
    }

    func testLandscapeFollowsPortraitUntilSet() {
        let defaults = freshDefaults()
        let settings = KeyboardSettings(defaults: defaults)
        settings.keyboardHeight = 120
        XCTAssertEqual(settings.landscapeHeight, 120)
        XCTAssertEqual(settings.heightScale(landscape: true), 1.2, accuracy: 0.0001)
        settings.landscapeHeight = 90
        XCTAssertEqual(settings.landscapeHeight, 90)
        XCTAssertEqual(settings.keyboardHeight, 120)
        XCTAssertEqual(settings.heightScale(landscape: false), 1.2, accuracy: 0.0001)
        XCTAssertEqual(settings.heightScale(landscape: true), 0.9, accuracy: 0.0001)
        XCTAssertEqual(defaults.object(forKey: "keyboardHeightLandscape") as? Int, 90)
        defaults.set("tall", forKey: "keyboardHeightLandscape")
        KeyboardSettings(defaults: defaults).migrateLegacyHeight()
        XCTAssertEqual(defaults.object(forKey: "keyboardHeightLandscape") as? Int, 112)
    }

    func testBorderlessKeysUseAndroidsKey() {
        let defaults = freshDefaults()
        KeyboardSettings(defaults: defaults).borderlessKeys = true
        XCTAssertEqual(defaults.object(forKey: "borderlessKeys") as? Bool, true)
    }

    func testNumberRowDigits() {
        XCTAssertEqual(NumberRow.digits(tibetan: false).joined(), "1234567890")
        XCTAssertEqual(NumberRow.digits(tibetan: true).joined(), "༡༢༣༤༥༦༧༨༩༠")
    }

    // MARK: - Engine

    @MainActor func testCursorSlideMovesTheCursor() async {
        let (engine, doc) = makeEngine(script: .english, text: "hello")
        engine.moveCursor(by: -2)
        XCTAssertEqual(doc.textBeforeCursor, "hel")
        engine.moveCursor(by: 1)
        XCTAssertEqual(doc.textBeforeCursor, "hell")
    }

    @MainActor func testCursorSlideCommitsAPendingWylieSyllable() async {
        let (engine, doc) = makeEngine(script: .tibetan, wylie: true)
        for c in "bkra" { engine.handle(.text(String(c))) }
        engine.moveCursor(by: -1)
        XCTAssertEqual(doc.text, "བཀྲ")
        XCTAssertEqual(engine.wylieBuffer, "")
    }

    @MainActor func testLiteralIsTypedAsIsAndCommitsAPendingWylieSyllable() async {
        let (engine, doc) = makeEngine(script: .tibetan, wylie: true)
        for c in "bkra" { engine.handle(.text(String(c))) }
        engine.insertLiteral("🙏")
        XCTAssertEqual(doc.text, "བཀྲ🙏")
        XCTAssertEqual(engine.wylieBuffer, "")
    }

    @MainActor func testLiteralIsNotStacked() async {
        let (engine, doc) = makeEngine(script: .tibetan)
        engine.handle(.text("ས"))
        engine.handle(.subjoin)
        engine.insertLiteral("👍")
        XCTAssertEqual(doc.text, "ས👍")
        XCTAssertFalse(engine.subjoinArmed)
    }

    @MainActor func testLiteralIsNotCapitalized() async {
        let (engine, doc) = makeEngine(script: .english)
        XCTAssertEqual(engine.shift, .once)  // start of the text
        engine.insertLiteral("hello there")
        XCTAssertEqual(doc.text, "hello there")
    }

    // MARK: - Heights (same numbers as Android, in points instead of dp)

    func testLetterPagesUseFiftyPointRows() {
        XCTAssertEqual(KeyboardSizing(pageRows: 4, letterPageRows: 4).keysHeight, 208)
        XCTAssertEqual(KeyboardSizing(pageRows: 5, letterPageRows: 5).keysHeight, 258)
        XCTAssertEqual(KeyboardSizing(pageRows: 5, letterPageRows: 5).totalHeight, 302)
    }

    func testHeightSettingScalesRows() {
        XCTAssertEqual(KeyboardSizing(scale: 1.12, pageRows: 5, letterPageRows: 5).keysHeight, 56 * 5 + 8, accuracy: 0.001)
        XCTAssertEqual(KeyboardSizing(scale: 0.88, pageRows: 4, letterPageRows: 4).keysHeight, 44 * 4 + 8, accuracy: 0.001)
    }

    func testNumberRowIsShorterAndOtherPagesKeepTheLetterPageHeight() {
        let letters = KeyboardSizing(numberRow: true, pageRows: 5, pageHasNumberRow: true, letterPageRows: 4)
        XCTAssertEqual(letters.keysHeight, 200 + 41 + 8, accuracy: 0.001)
        // A page without a number row keeps the shape: its rows stretch.
        let numbers = KeyboardSizing(numberRow: true, pageRows: 4, letterPageRows: 4)
        XCTAssertEqual(numbers.keysHeight, letters.keysHeight, accuracy: 0.001)
        XCTAssertEqual(numbers.stretch, 241.0 / 200.0, accuracy: 0.001)
        XCTAssertEqual(KeyboardSizing(pageRows: 4, letterPageRows: 4).stretch, 1)
    }

    func testEnglishSymbolPagesStartWithANumberRow() {
        XCTAssertTrue(KeyboardSizing.pageHasNumberRow(page: .letters, english: true, numberRow: true))
        XCTAssertFalse(KeyboardSizing.pageHasNumberRow(page: .letters, english: true, numberRow: false))
        for page in [KeyboardPage.numbers, .symbols] {
            XCTAssertTrue(KeyboardSizing.pageHasNumberRow(page: page, english: true, numberRow: false))
            XCTAssertTrue(KeyboardSizing.pageHasNumberRow(page: page, english: true, numberRow: true))
            XCTAssertFalse(KeyboardSizing.pageHasNumberRow(page: page, english: false, numberRow: true))
        }
    }

    func testSymbolPagesKeepTheLetterPagesShape() {
        // Number row on: digits + four rows, exactly the letter page.
        let on = KeyboardSizing(numberRow: true, pageRows: 5, pageHasNumberRow: true, letterPageRows: 4)
        XCTAssertEqual(on.keysHeight, on.pageHeight, accuracy: 0.001)
        XCTAssertEqual(on.stretch, 1, accuracy: 0.001)
        // Number row off: the symbol pages' own digit row fits in the four-row letter page.
        let off = KeyboardSizing(pageRows: 5, pageHasNumberRow: true, letterPageRows: 4)
        XCTAssertEqual(off.keysHeight, 208, accuracy: 0.001)
        XCTAssertEqual(off.stretch, 200.0 / 241.0, accuracy: 0.001)
    }

    func testPanelsKeepFiveRowsAndTheAssistantIsTaller() {
        XCTAssertEqual(KeyboardSizing(pageRows: 4, letterPageRows: 4, body: .emoji).keysHeight, 258)
        XCTAssertEqual(KeyboardSizing(pageRows: 4, letterPageRows: 4, body: .clipboard).bodyHeight, 258)
        let assistant = KeyboardSizing(pageRows: 4, letterPageRows: 4, body: .assistant)
        XCTAssertEqual(assistant.bodyHeight, 258 + 120)
        XCTAssertEqual(assistant.totalHeight, 44 + 258 + 120)
    }
}

/// The ⚙ button's link into the app.
final class AppDeepLinkTests: XCTestCase {
    func testKeyboardSettingsLinkRoundTrips() {
        let url = AppDeepLink.keyboardSettings.url
        XCTAssertEqual(url.absoluteString, "yiglychecker://keyboard-settings")
        XCTAssertEqual(AppDeepLink(url: url), .keyboardSettings)
    }

    /// The keyboard's Upgrade opens the app's Account tab, never a website payment page.
    func testAccountLinkRoundTrips() {
        let url = AppDeepLink.account.url
        XCTAssertEqual(url.absoluteString, "yiglychecker://account")
        XCTAssertEqual(AppDeepLink(url: url), .account)
        XCTAssertNil(url.fragment)
    }

    func testOtherURLsAreNotAppLinks() {
        XCTAssertNil(AppDeepLink(url: URL(string: "com.googleusercontent.apps.123:/oauth2redirect")!))
        XCTAssertNil(AppDeepLink(url: URL(string: "yiglychecker://unknown")!))
        XCTAssertNil(AppDeepLink(url: URL(string: "https://keyboard-settings")!))
    }
}
