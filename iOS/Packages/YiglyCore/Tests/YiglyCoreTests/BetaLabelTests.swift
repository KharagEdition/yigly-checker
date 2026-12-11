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

    func testBetaStringsAreKeysInBothLanguages() throws {
        let en = try LocalizationParityTests.table("en")
        let bo = try LocalizationParityTests.table("bo")
        for key in [BetaLabel.text, BetaLabel.translateLanguagesLine] {
            XCTAssertNotNil(en[key], key)
            XCTAssertNotNil(bo[key], key)
        }
    }
}
