import Foundation
import XCTest
@testable import YiglyCore

/// The keyboard theme table (docs/design/COLORS.md, "Keyboard themes") and the saved choice.
/// Port of Android's `KeyboardColorThemeTest`: the same values on both phones.
final class KeyboardColorThemeTests: XCTestCase {

    private func freshDefaults() -> UserDefaults {
        let name = "KeyboardColorThemeTests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    private var allSets: [(String, KeyboardTokens)] {
        KeyboardColorTheme.allCases.flatMap { [("\($0.rawValue) light", $0.lightSet), ("\($0.rawValue) dark", $0.darkSet)] }
    }

    func testTheSevenThemesInPickerOrder() {
        XCTAssertEqual(KeyboardColorTheme.allCases.map(\.rawValue),
                       ["paper", "night", "snow", "saffron", "maroon", "turquoise", "juniper"])
    }

    func testLookupByRawValue() {
        for theme in KeyboardColorTheme.allCases {
            XCTAssertEqual(KeyboardColorTheme(raw: theme.rawValue), theme)
        }
    }

    func testUnknownOrMissingValueIsPaper() {
        XCTAssertEqual(KeyboardColorTheme(raw: nil), .paper)
        XCTAssertEqual(KeyboardColorTheme(raw: ""), .paper)
        XCTAssertEqual(KeyboardColorTheme(raw: "SAFFRON"), .paper)
        XCTAssertEqual(KeyboardColorTheme(raw: "rainbow"), .paper)
    }

    func testTokensFollowLightOrDark() {
        for theme in KeyboardColorTheme.allCases {
            XCTAssertEqual(theme.tokens(dark: false), theme.lightSet)
            XCTAssertEqual(theme.tokens(dark: true), theme.darkSet)
        }
    }

    func testSavedChoiceDefaultsToPaperAndIsRemembered() {
        let defaults = freshDefaults()
        XCTAssertEqual(KeyboardLookSettings(defaults: defaults).theme, .paper)
        KeyboardLookSettings(defaults: defaults).theme = .juniper
        // A fresh reader (the keyboard extension) sees the app's choice under the shared key.
        XCTAssertEqual(KeyboardLookSettings(defaults: defaults).theme, .juniper)
        XCTAssertEqual(defaults.string(forKey: "keyboardTheme"), "juniper")
    }

    /// Paper is the keyboard as it looked before themes (the old fixed colours in KeyboardRootView).
    func testPaperIsTodaysKeyboard() {
        let light = KeyboardColorTheme.paper.lightSet
        let dark = KeyboardColorTheme.paper.darkSet
        XCTAssertEqual(light.ground, 0xFFD1D4D9)
        XCTAssertEqual(light.key, 0xFFFFFFFF)
        XCTAssertEqual(light.keyFn, 0xFFABB0BA)
        XCTAssertEqual(light.accent, 0xFF1155CC)
        XCTAssertEqual(dark.ground, 0xFF2B2B2D)
        XCTAssertEqual(dark.key, 0xFF6B6B6D)
        XCTAssertEqual(dark.keyFn, 0xFF464648)
        XCTAssertEqual(dark.accent, 0xFF8AB4F8)
        XCTAssertEqual(dark.onAccent, 0xFF062E6F)
    }

    /// WCAG AA (4.5 : 1) for every text the keyboard draws, Tibetan stacks included.
    func testEverySetKeepsKeyTextReadable() {
        var failures: [String] = []
        for (name, t) in allSets {
            let pairs: [(String, Double)] = [
                ("keyText/key", ColorContrast.ratio(t.keyText, t.key)),
                ("keyText/keyFn", ColorContrast.ratio(t.keyText, t.keyFn)),
                ("keyText/pressed", ColorContrast.ratio(t.keyText, t.pressed)),
                ("keyText/popup", ColorContrast.ratio(t.keyText, t.popup)),
                ("keyText/bar", ColorContrast.ratio(t.keyText, t.bar)),
                ("keyText/ground", ColorContrast.ratio(t.keyText, t.ground)),
                ("keySub/ground", ColorContrast.ratio(t.keySub, t.ground)),
                ("keySub/bar", ColorContrast.ratio(t.keySub, t.bar)),
                ("onAccent/accent", ColorContrast.ratio(t.onAccent, t.accent)),
            ]
            failures += pairs.filter { $0.1 < 4.5 }.map { "\(name) \($0.0) = \(String(format: "%.2f", $0.1))" }
        }
        XCTAssertEqual(failures, [], "below 4.5:1")
    }

    /// Red marks a mistake and green its fix: no theme may use either as its accent.
    func testAccentIsAlwaysABlue() {
        for (name, t) in allSets {
            let r = (t.accent >> 16) & 0xFF, g = (t.accent >> 8) & 0xFF, b = t.accent & 0xFF
            XCTAssertTrue(b > r && b > g, "\(name) accent is not blue")
        }
    }

    func testEveryColourIsOpaqueExceptTheShadow() {
        for (name, t) in allSets {
            for colour in [t.ground, t.bar, t.key, t.keyFn, t.keyText, t.keySub, t.pressed, t.accent, t.onAccent, t.popup] {
                XCTAssertEqual(colour >> 24, 0xFF, "\(name) has a see-through colour")
            }
            XCTAssertLessThan(t.shadow >> 24, 0xFF, "\(name) shadow should be see-through")
        }
    }

    func testContrastMatchesWcagEndPoints() {
        XCTAssertEqual(ColorContrast.ratio(0xFF000000, 0xFFFFFFFF), 21, accuracy: 0.01)
        XCTAssertEqual(ColorContrast.ratio(0xFF777777, 0xFF777777), 1, accuracy: 0.0001)
    }

    func testEveryThemeHasAName() {
        XCTAssertEqual(Set(KeyboardColorTheme.allCases.map(\.title)).count, KeyboardColorTheme.allCases.count)
    }
}
