import XCTest
@testable import YiglyCore

/// The "Beta" pill: AI features still being improved show it, grammar and spelling checking never does.
final class BetaLabelTests: XCTestCase {

    func testCheckingIsNotBeta() {
        XCTAssertFalse(AiAction.check.isBeta)
        XCTAssertFalse(QuickTool.check.isBeta)
        for key in ["Review", "Check", "Check grammar"] {
            XCTAssertFalse(BetaLabel.isBeta(key), key)
        }
    }

    func testAIBarButtonsOtherThanReviewAreBeta() {
        XCTAssertEqual(AiAction.allCases.filter(\.isBeta), [.rewrite, .humanize, .translate])
    }

    func testHomeToolsOtherThanCheckAreBeta() {
        XCTAssertEqual(QuickTool.allCases.filter(\.isBeta), [.tone, .translate, .humanize])
    }

    func testEveryMoreTileIsBeta() {
        XCTAssertTrue(AssistAction.allCases.allSatisfy(\.isBeta))
    }

    func testKeyboardPanelTabsAndEditorTabs() {
        // AssistantModel.Feature raw values (keyboard ✨ panel) and EditorAssistant.Tab titles.
        let panel = ["Review": false, "Rewrite": true, "Reply": true, "Humanize": true, "Translate": true, "More": true]
        let editor = ["Check": false, "Tone": true, "Translate": true, "Humanize": true]
        for (key, beta) in panel.merging(editor, uniquingKeysWith: { first, _ in first }) {
            XCTAssertEqual(BetaLabel.isBeta(key), beta, key)
        }
        XCTAssertTrue(BetaLabel.isBeta("My tones"))
        XCTAssertTrue(BetaLabel.isBeta("My assistants"))
    }

    func testAccessibilityLabel() {
        XCTAssertEqual(BetaLabel.accessibilityLabel("Translate", beta: "Beta"), "Translate, beta")
        XCTAssertEqual(BetaLabel.accessibilityLabel("Review", beta: nil), "Review")
    }

    func testLanguageLineCountsTheList() {
        XCTAssertEqual(TranslationLanguages.all.count, 95)
        XCTAssertEqual(String(format: BetaLabel.translateLanguagesLine, TranslationLanguages.all.count),
                       "95 languages · Beta")
    }

    /// The Tibetan pill is far wider than "Beta": the keyboard's AI bar must count it before it
    /// shows the buttons' names, or the names are squeezed.
    func testAIBarCountsThePillWidth() throws {
        let tibetan = try XCTUnwrap(LocalizationParityTests.table("bo")[BetaLabel.text])
        let english = try XCTUnwrap(LocalizationParityTests.table("en")[BetaLabel.text])
        XCTAssertEqual(BetaLabel.pillWidth(label: english), 36)
        XCTAssertGreaterThan(BetaLabel.pillWidth(label: tibetan), 2 * BetaLabel.pillWidth(label: english))

        // Review, Rewrite, Translate (the default bar): two beta buttons.
        let room = 330.0 + 3 * 70 + 2 * 36
        XCTAssertTrue(AiBar.labelsFit(width: room, buttons: 3, betaButtons: 2, pillWidth: BetaLabel.pillWidth(label: english)))
        XCTAssertFalse(AiBar.labelsFit(width: room - 1, buttons: 3, betaButtons: 2, pillWidth: BetaLabel.pillWidth(label: english)))
        // The same keyboard is too narrow for the Tibetan pills: icons only.
        XCTAssertFalse(AiBar.labelsFit(width: room, buttons: 3, betaButtons: 2, pillWidth: BetaLabel.pillWidth(label: tibetan)))
        // Review alone has no pill: the old rule.
        XCTAssertEqual(AiBar.labelsFit(width: 400, buttons: 1, betaButtons: 0, pillWidth: 84), AiBar.labelsFit(width: 400, buttons: 1))
    }

    func testTibetanPillIsOneStepLarger() throws {
        let tibetan = try XCTUnwrap(LocalizationParityTests.table("bo")[BetaLabel.text])
        XCTAssertEqual(BetaLabel.pillFontSize(label: "Beta"), 10)
        XCTAssertEqual(BetaLabel.pillFontSize(label: tibetan), 11)
    }

    func testBetaStringsAreKeysInBothLanguages() throws {
        let en = try LocalizationParityTests.table("en")
        let bo = try LocalizationParityTests.table("bo")
        for key in [BetaLabel.text, BetaLabel.translateLanguagesLine] {
            XCTAssertNotNil(en[key], key)
            XCTAssertNotNil(bo[key], key)
        }
    }
}
