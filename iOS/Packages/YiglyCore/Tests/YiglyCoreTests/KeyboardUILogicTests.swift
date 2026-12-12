import XCTest
@testable import YiglyCore

/// Long-press alternates, the strip's drag math, and the feedback/theme switches.
final class KeyboardUILogicTests: XCTestCase {

    // MARK: - Alternates

    func testEnglishAccentsAndCapitals() {
        XCTAssertEqual(LongPressAlternates.alternates(for: "e", layout: .english),
                       ["è", "é", "ê", "ë", "ē", "ė", "ę"])
        XCTAssertEqual(LongPressAlternates.alternates(for: "e", layout: .english, uppercase: true).first, "È")
        XCTAssertEqual(LongPressAlternates.alternates(for: "E", layout: .english).first, "è",
                       "the table is keyed by the lowercase letter")
        XCTAssertEqual(LongPressAlternates.alternates(for: "s", layout: .english, uppercase: true), ["Ś", "Š"],
                       "ß has no single-letter capital, so it is dropped")
        XCTAssertEqual(LongPressAlternates.alternates(for: "-", layout: .english, uppercase: true), ["–", "—", "•"])
        XCTAssertEqual(LongPressAlternates.alternates(for: "q", layout: .english), [])
    }

    func testTibetanAlternatesSitOnRelatedKeys() {
        XCTAssertEqual(LongPressAlternates.alternates(for: "ད", layout: .tibetan),
                       ["\u{0F51}\u{0FB7}"])
        XCTAssertEqual(LongPressAlternates.alternates(for: "།", layout: .tibetan).first, "༎")
        XCTAssertEqual(LongPressAlternates.alternates(for: "ཀ", layout: .tibetan), ["\u{0F40}\u{0FB5}", "\u{0F6B}"])
        XCTAssertEqual(LongPressAlternates.alternates(for: "ཞ", layout: .tibetan), [])
        XCTAssertEqual(LongPressAlternates.alternates(for: "e", layout: .tibetan), [],
                       "Wylie's Latin keys never get English accents")
    }

    func testTibetanAlternatesAreAllTibetanAndNeverPrecomposedExclusions() {
        let exclusions: Set<UInt32> = [0x0F43, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69, 0x0F73, 0x0F75, 0x0F76,
                                       0x0F77, 0x0F78, 0x0F79, 0x0F81]
        for (key, alternates) in LongPressAlternates.tibetan {
            XCTAssertFalse(alternates.contains(key), "\(key) lists itself")
            XCTAssertEqual(Set(alternates).count, alternates.count, "\(key) has duplicates")
            for alternate in alternates {
                for scalar in alternate.unicodeScalars {
                    // The letter pages type Tibetan only; signs and digits also offer their Latin form.
                    if (0x0F40...0x0FBC).contains(key.unicodeScalars.first!.value) {
                        XCTAssertTrue((0x0F00...0x0FFF).contains(scalar.value), "\(alternate) under \(key)")
                    }
                    XCTAssertFalse(exclusions.contains(scalar.value), "\(alternate) is a discouraged precomposed form")
                }
                XCTAssertEqual(alternate, alternate.decomposedStringWithCanonicalMapping,
                               "\(alternate) under \(key) is not in canonical order")
            }
        }
    }

    func testLabelsPutMarksOnADottedCircle() {
        XCTAssertEqual(LongPressAlternates.label(for: "\u{0F7E}"), "◌\u{0F7E}")
        XCTAssertEqual(LongPressAlternates.label(for: "\u{0F7F}"), "◌\u{0F7F}", "visarga is a spacing mark")
        XCTAssertEqual(LongPressAlternates.label(for: "ཀྵ"), "ཀྵ")
        XCTAssertEqual(LongPressAlternates.label(for: "é"), "é")
    }

    // MARK: - Strip geometry

    func testLeftKeyGrowsRightAndStartsOnFirstCell() {
        // 375 pt keyboard, "e" key at x 75…112.5, 8 cells of 34.
        let strip = AlternatesStrip(count: 7, keyMinX: 75, keyWidth: 37.5, preferredCellWidth: 34,
                                    containerWidth: 375)
        XCTAssertEqual(strip.originX, 93.75 - 17, accuracy: 0.001)
        XCTAssertEqual(strip.initialIndex, 0)
        XCTAssertEqual(strip.index(atX: strip.cellMinX(3) + 1), 3)
        XCTAssertEqual(strip.index(atX: -50), 0)
        XCTAssertEqual(strip.index(atX: 1000), 6)
    }

    func testRightKeyGrowsLeftAndStartsOnLastCell() {
        let strip = AlternatesStrip(count: 4, keyMinX: 300, keyWidth: 37.5, preferredCellWidth: 34,
                                    containerWidth: 375)
        XCTAssertEqual(strip.originX + strip.width, 318.75 + 17, accuracy: 0.001)
        XCTAssertEqual(strip.initialIndex, 3)
    }

    func testStripIsClampedInsideTheKeyboard() {
        // "a" at the far left; a right-edge key whose strip would overflow.
        let left = AlternatesStrip(count: 8, keyMinX: 0, keyWidth: 20, preferredCellWidth: 34,
                                   containerWidth: 375, margin: 3)
        XCTAssertEqual(left.originX, 3)
        XCTAssertEqual(left.initialIndex, 0)

        let right = AlternatesStrip(count: 3, keyMinX: 360, keyWidth: 15, preferredCellWidth: 34,
                                    containerWidth: 375, margin: 3)
        XCTAssertEqual(right.originX + right.width, 372, accuracy: 0.001)
        XCTAssertEqual(right.initialIndex, 2)
    }

    func testCellsShrinkWhenTheyDoNotFit() {
        let strip = AlternatesStrip(count: 10, keyMinX: 150, keyWidth: 30, preferredCellWidth: 50,
                                    containerWidth: 306, margin: 3)
        XCTAssertEqual(strip.cellWidth, 30, accuracy: 0.001)
        XCTAssertEqual(strip.originX, 3, accuracy: 0.001)
        XCTAssertEqual(strip.index(atX: 165), 5)
    }

    func testSlidingFarBelowTheKeyCancels() {
        let strip = AlternatesStrip(count: 3, keyMinX: 100, keyWidth: 30, preferredCellWidth: 30,
                                    containerWidth: 375)
        XCTAssertEqual(strip.selection(atX: 115, belowKeyBottomBy: -20, cancelDistance: 30), strip.initialIndex)
        XCTAssertEqual(strip.selection(atX: 175, belowKeyBottomBy: 10, cancelDistance: 30), 2)
        XCTAssertNil(strip.selection(atX: 115, belowKeyBottomBy: 31, cancelDistance: 30))
    }

    /// The ་ bar (5 cells), a letter, and ༄ near the edge (11 cells) on a 360 pt screen. Held anywhere
    /// on the key, also with a trembling finger, it types the key's own character; and from every
    /// place every cell can be chosen.
    func testHoldingAKeyKeepsItsCharacterAndEveryCellIsReachable() {
        for (count, x, width) in [(5, 120.0, 150.0), (4, 150, 33), (11, 260, 36)] {
            let strip = AlternatesStrip(count: count, keyMinX: x, keyWidth: width,
                                        preferredCellWidth: min(max(width, 30), 48), containerWidth: 360)
            for start in [x + 1, x + width / 3, x + width / 2, x + width - 1] {
                var still = AlternatesHold(strip: strip, startX: start)
                for tremble in [0.0, -8, 8, 0] {
                    XCTAssertEqual(still.selection(atX: start + tremble, belowKeyBottomBy: -20, cancelDistance: 45),
                                   strip.initialIndex, "\(count) \(start) \(tremble)")
                }
                XCTAssertNil(still.selection(atX: start, belowKeyBottomBy: 46, cancelDistance: 45))
                for cell in 0..<count {
                    var hold = AlternatesHold(strip: strip, startX: start)
                    _ = hold.selection(atX: start < 180 ? 350 : 10, belowKeyBottomBy: -20, cancelDistance: 45)
                    XCTAssertEqual(hold.selection(atX: strip.cellMinX(cell) + strip.cellWidth / 2, belowKeyBottomBy: -20,
                                                  cancelDistance: 45), cell, "\(count) \(start)")
                }
            }
        }
    }

    // MARK: - Feedback and theme

    func testFeedbackSwitchesDefaultOnAndNeedFullAccess() {
        let defaults = UserDefaults(suiteName: "KeyboardUILogicTests-\(UUID().uuidString)")!
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults), KeyFeedbackSettings(sound: true, haptics: true))
        XCTAssertEqual(KeyFeedbackSettings(defaults: nil), KeyFeedbackSettings(sound: true, haptics: true))

        defaults.set(false, forKey: KeyFeedbackSettings.soundKey)
        let settings = KeyFeedbackSettings(defaults: defaults)
        XCTAssertEqual(settings, KeyFeedbackSettings(sound: false, haptics: true))
        XCTAssertEqual(settings.effective(hasFullAccess: true), settings)
        XCTAssertEqual(settings.effective(hasFullAccess: false), KeyFeedbackSettings(sound: false, haptics: false))
    }

    func testThemeFollowsHostThenSystem() {
        XCTAssertEqual(KeyboardTheme.resolve(host: .dark, systemIsDark: false), .dark)
        XCTAssertEqual(KeyboardTheme.resolve(host: .light, systemIsDark: true), .light)
        XCTAssertEqual(KeyboardTheme.resolve(host: .default, systemIsDark: true), .dark)
        XCTAssertEqual(KeyboardTheme.resolve(host: .default, systemIsDark: false), .light)
    }
}
