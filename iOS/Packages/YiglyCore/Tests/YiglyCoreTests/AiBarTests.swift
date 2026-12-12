import XCTest
@testable import YiglyCore

/// K1: the one-tap AI buttons in the suggestion bar, and where they must not show
/// (same cases as Android's AiBarTest.kt).
final class AiBarTests: XCTestCase {
    private let password = FieldPrivacy(isPassword: true, noLearning: false, noSuggestions: false)
    private let pin = FieldPrivacy.of(isSecure: false, contentType: nil, keyboardType: 4, autocorrectionOff: false)
    private let noSuggestions = FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: true)

    private func freshDefaults() -> UserDefaults {
        UserDefaults(suiteName: "AiBarTests-\(UUID().uuidString)")!
    }

    func testDefaultIsCheckRewriteTranslate() {
        XCTAssertEqual(KeyboardSettings(defaults: freshDefaults()).aiBarButtons, [.check, .rewrite, .translate])
    }

    func testShownInOrdinaryFields() {
        XCTAssertEqual(AiBar.shown(AiBar.defaultButtons, privacy: .normal, typingWylie: false), AiBar.defaultButtons)
    }

    func testHiddenInPasswordFields() {
        XCTAssertTrue(AiBar.shown(AiBar.defaultButtons, privacy: password, typingWylie: false).isEmpty)
        let oneTimeCode = FieldPrivacy.of(isSecure: false, contentType: "oneTimeCode", keyboardType: nil,
                                          autocorrectionOff: false)
        XCTAssertTrue(AiBar.shown(AiBar.defaultButtons, privacy: oneTimeCode, typingWylie: false).isEmpty)
    }

    func testHiddenInNumberFields() {
        XCTAssertTrue(AiBar.shown(AiBar.defaultButtons, privacy: pin, typingWylie: false).isEmpty)
    }

    /// Regression: a chat box with autocorrection off (games) had no AI.
    func testShownInNoSuggestionFields() {
        XCTAssertEqual(AiBar.shown(AiBar.defaultButtons, privacy: noSuggestions, typingWylie: false), AiBar.defaultButtons)
    }

    func testHiddenWhileAWylieSyllableIsBeingTyped() {
        XCTAssertTrue(AiBar.shown(AiBar.defaultButtons, privacy: .normal, typingWylie: true).isEmpty)
    }

    func testLabelsOnlyWhenTheBarHasNoWords() {
        XCTAssertTrue(AiBar.showsLabels(suggestionCount: 0))
        XCTAssertFalse(AiBar.showsLabels(suggestionCount: 1))
        XCTAssertFalse(AiBar.showsLabels(suggestionCount: 3))
    }

    func testLabelsNeedRoom() {
        XCTAssertTrue(AiBar.labelsFit(width: 430, buttons: 1))
        XCTAssertFalse(AiBar.labelsFit(width: 390, buttons: 3))
        XCTAssertTrue(AiBar.labelsFit(width: 1024, buttons: 3))
    }

    func testTheSavedOrderIsKept() {
        let defaults = freshDefaults()
        KeyboardSettings(defaults: defaults).aiBarButtons = [.translate, .check]
        XCTAssertEqual(KeyboardSettings(defaults: defaults).aiBarButtons, [.translate, .check])
        XCTAssertEqual(defaults.string(forKey: KeyboardSettings.Key.aiBarButtons), "translate,check")
    }

    func testAnEmptyChoiceHidesTheButtons() {
        let settings = KeyboardSettings(defaults: freshDefaults())
        settings.aiBarButtons = []
        XCTAssertEqual(settings.aiBarButtons, [])
        XCTAssertTrue(AiBar.shown(settings.aiBarButtons, privacy: .normal, typingWylie: false).isEmpty)
    }

    func testParseDropsUnknownAndRepeatedNamesAndKeepsAtMostThree() {
        XCTAssertEqual(AiBar.parse("rewrite,reply,rewrite, check"), [.rewrite, .check])
        XCTAssertEqual(AiBar.parse("check,rewrite,humanize,translate").count, 3)
        XCTAssertEqual(AiBar.parse(nil), AiBar.defaultButtons)
        XCTAssertEqual(AiBar.parse(""), [])
    }

    func testFormatRoundTripsAndKeepsAtMostThree() {
        let list: [AiAction] = [.humanize, .translate]
        XCTAssertEqual(AiBar.parse(AiBar.format(list)), list)
        XCTAssertEqual(AiBar.format([.check, .check, .rewrite, .humanize, .translate]), "check,rewrite,humanize")
    }

    /// The raw values are the Android ones, so a list means the same on both phones.
    func testRawValuesMatchAndroid() {
        XCTAssertEqual(AiAction.allCases.map(\.rawValue), ["check", "rewrite", "humanize", "translate"])
    }
}
