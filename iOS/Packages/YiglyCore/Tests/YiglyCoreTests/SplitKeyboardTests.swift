import XCTest
@testable import YiglyCore

/// The split landscape keyboard: the setting, which keys of each row go to which half, and the
/// widths. The rows themselves live in the keyboard target (iOS/Keyboard/Layout, not compiled
/// here), so each test row below is a copy of that row's labels and widths: when a layout changes,
/// change its row here too. The view (`SplitKeysView`) only places what `SplitKeyboard.split` returns.
final class SplitKeyboardTests: XCTestCase {

    /// A row as `label:width` (width 1 when left out); the space bar is the key named `space`.
    private struct Row {
        let labels: [String]
        let widths: [Double]

        init(_ text: String) {
            var labels: [String] = []
            var widths: [Double] = []
            for item in text.split(separator: " ") {
                // The width is what follows the last ":" (the ":" key itself is written ":" or "::0.9").
                if let colon = item.lastIndex(of: ":"), colon != item.startIndex,
                   let width = Double(item[item.index(after: colon)...]) {
                    labels.append(String(item[..<colon]))
                    widths.append(width)
                } else {
                    labels.append(String(item))
                    widths.append(1)
                }
            }
            self.labels = labels
            self.widths = widths
        }

        var halves: SplitKeyboard.Halves {
            SplitKeyboard.split(widths: widths, spaceIndex: labels.firstIndex(of: "space"))
        }

        /// `q w e r t | y u i o p`
        var split: String {
            let halves = self.halves
            return halves.left.map { labels[$0.index] }.joined(separator: " ") + " | "
                + halves.right.map { labels[$0.index] }.joined(separator: " ")
        }
    }

    private func assertSplit(_ row: String, _ expected: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(Row(row).split, expected, file: file, line: line)
    }

    // MARK: - The setting

    func testThreeChoicesAndSplitIsTheDefault() {
        XCTAssertEqual(LandscapeLayout.allCases, [.full, .split, .splitWithPad])
        XCTAssertEqual(LandscapeLayout.allCases.map(\.rawValue), ["full", "split", "splitPad"])
        XCTAssertEqual(LandscapeLayout.allCases.map(\.title), ["Full width", "Split", "Split with number pad"])
        XCTAssertEqual(LandscapeLayout.key, "landscapeLayout")
        XCTAssertEqual(LandscapeLayout.default, .split)
        XCTAssertEqual(LandscapeLayout(raw: nil), .split)
        XCTAssertEqual(LandscapeLayout(raw: ""), .split)
        XCTAssertEqual(LandscapeLayout(raw: "sideways"), .split)
        XCTAssertEqual(LandscapeLayout(raw: "full"), .full)
        XCTAssertEqual(LandscapeLayout(raw: "splitPad"), .splitWithPad)
    }

    func testSettingIsSavedUnderItsKey() {
        let defaults = UserDefaults(suiteName: "SplitKeyboardTests-\(UUID().uuidString)")!
        let settings = KeyboardSettings(defaults: defaults)
        XCTAssertEqual(settings.landscapeLayout, .split)
        settings.landscapeLayout = .splitWithPad
        XCTAssertEqual(defaults.string(forKey: "landscapeLayout"), "splitPad")
        settings.landscapeLayout = .full
        XCTAssertEqual(KeyboardSettings(defaults: defaults).landscapeLayout, .full)
    }

    func testPortraitAndIPadAreAlwaysFullWidth() {
        for layout in LandscapeLayout.allCases {
            XCTAssertEqual(layout.onScreen(landscape: false), .full)
            XCTAssertEqual(layout.onScreen(landscape: true), layout)
            XCTAssertEqual(layout.onScreen(landscape: true, phone: false), .full)
            XCTAssertEqual(layout.onScreen(landscape: false, phone: false), .full)
        }
    }

    // MARK: - English (EnglishLayout)

    func testEnglishLetters() {
        assertSplit("q w e r t y u i o p", "q w e r t | y u i o p")
        assertSplit("a s d f g h j k l", "a s d f g | h j k l")
        assertSplit("⇧:1.4 z x c v b n m ⌫:1.4", "⇧ z x c v | b n m ⌫")
    }

    func testEnglishBottomRowHasSpaceOnBothHalves() {
        // No 🌐 (Face ID phones): comma and period either side of space.
        assertSplit("123:1.25 བོད:1.25 ,:1 space:3.75 .:1 return:1.5", "123 བོད , space | space . return")
        // With 🌐.
        assertSplit("123:1.25 🌐:1.25 བོད:1.25 space:4.5 return:1.75", "123 🌐 བོད space | space return")
        // The symbol pages with 🌐 keep their period.
        assertSplit("ABC:1.25 🌐:1.25 བོད:1.25 space:3.5 .:1 return:1.75", "ABC 🌐 བོད space | space . return")
    }

    func testEnglishSymbolPages() {
        assertSplit("1 2 3 4 5 6 7 8 9 0", "1 2 3 4 5 | 6 7 8 9 0")
        assertSplit("+ × ÷ = / _ < > [ ]", "+ × ÷ = / | _ < > [ ]")
        assertSplit("1/2:1.4 - ' \" : ; , ? ⌫:1.4", "1/2 - ' \" : | ; , ? ⌫")
    }

    // MARK: - Tibetan (TibetanLayout)

    func testTibetanLetters() {
        // Vowel keys are labelled on a dotted circle, as in the layout.
        assertSplit("◌྄ ཉ ◌ེ ར ཏ ཡ ◌ུ ◌ི ◌ོ པ", "◌྄ ཉ ◌ེ ར ཏ | ཡ ◌ུ ◌ི ◌ོ པ")
        assertSplit("འ ས ད ང ག ཧ ཇ ཀ ལ", "འ ས ད ང ག | ཧ ཇ ཀ ལ")
        assertSplit("⇧:1.395 ཟ:1.03 ཛ:1.03 ཅ:1.03 ཙ:1.03 བ:1.03 ན:1.03 མ:1.03 ⌫:1.395", "⇧ ཟ ཛ ཅ ཙ | བ ན མ ⌫")
    }

    func testTibetanBottomRow() {
        assertSplit("༡༢༣:1.25 ABC:1.25 wylie:1.25 space:4.5 return:1.75", "༡༢༣ ABC wylie space | space return")
        assertSplit("༡༢༣:1.25 🌐:1.25 ABC:1.25 wylie:1.25 space:3.25 return:1.75",
                    "༡༢༣ 🌐 ABC wylie space | space return")
    }

    func testTibetanNumbersPageAndNumberRow() {
        assertSplit("༡ ༢ ༣ ༤ ༥ ༦ ༧ ༨ ༩ ༠", "༡ ༢ ༣ ༤ ༥ | ༦ ༧ ༨ ༩ ༠")
        assertSplit("། ༎ ༔ ༑ ༏ ༈ ༼ ༽ ༺ ༻", "། ༎ ༔ ༑ ༏ | ༈ ༼ ༽ ༺ ༻")
        assertSplit("-:0.9 /:0.9 ::0.9 (:0.9 ):0.9 .:0.9 ,:0.9 ?:0.9 !:0.9 ⌫:1.9", "- / : ( ) . | , ? ! ⌫")
    }

    func testWylieRows() {
        assertSplit("q w e r t y u i o p", "q w e r t | y u i o p")
        assertSplit("a s d f g h j k l '", "a s d f g | h j k l '")
        assertSplit("⇧:1.2 z:0.85 x:0.85 c:0.85 v:0.85 b:0.85 n:0.85 m:0.85 .:0.85 /:0.85 ⌫:1.15",
                    "⇧ z x c v | b n m . / ⌫")
    }

    // MARK: - Widths

    /// Every row above: each half's widths add up to 1, every key is in exactly one half, in
    /// order, and only the space bar is in both.
    func testNoKeyIsLostOrDoubledAndHalvesAreFull() {
        let rows = [
            "q w e r t y u i o p", "a s d f g h j k l", "⇧:1.4 z x c v b n m ⌫:1.4",
            "123:1.25 བོད:1.25 ,:1 space:3.75 .:1 return:1.5", "123:1.25 🌐:1.25 བོད:1.25 space:4.5 return:1.75",
            "ཨ:1.25 ཙ:1.25 ཚ:1.25 ཛ:1.25 ཝ:1.25 ཧ:1.25 ཞ:1.25 །:1.25",
            "⇧:1 ཟ:0.8 ཤ:0.8 ཀ:0.8 ཁ:0.8 པ:0.8 ན:0.8 stack:0.8 ཐ:0.8 ཇ:0.8 ཉ:0.8 ⌫:1",
            "༡༢༣:1.25 🌐:1.25 ABC:1.25 wylie:1.25 space:3.25 return:1.75",
            "-:0.9 /:0.9 ::0.9 (:0.9 ):0.9 .:0.9 ,:0.9 ?:0.9 !:0.9 ⌫:1.9",
        ].map(Row.init)
        for row in rows {
            let halves = row.halves
            XCTAssertEqual(halves.left.map(\.width).reduce(0, +), 1, accuracy: 1e-9, row.split)
            XCTAssertEqual(halves.right.map(\.width).reduce(0, +), 1, accuracy: 1e-9, row.split)
            let space = row.labels.firstIndex(of: "space")
            let indices = halves.left.map(\.index) + halves.right.map(\.index).filter { $0 != space }
            XCTAssertEqual(indices, Array(row.labels.indices), row.split)
            XCTAssertTrue((halves.left + halves.right).allSatisfy { $0.width > 0 }, row.split)
        }
    }

    func testLetterRowsKeepTheirProportions() {
        let row = Row("⇧:1.4 z x c v b n m ⌫:1.4").halves
        // Left: ⇧ 1.4 of 5.4 units, each letter 1 of 5.4.
        XCTAssertEqual(row.left.map(\.width), [1.4 / 5.4, 1 / 5.4, 1 / 5.4, 1 / 5.4, 1 / 5.4].map { $0 },
                       "left")
        XCTAssertEqual(row.right.last!.width, 1.4 / 4.4, accuracy: 1e-9)
        let top = Row("q w e r t y u i o p").halves
        XCTAssertTrue(top.left.allSatisfy { abs($0.width - 0.2) < 1e-9 })
        XCTAssertTrue(top.right.allSatisfy { abs($0.width - 0.2) < 1e-9 })
    }

    func testSpaceFillsItsHalfAndIsNeverTooSmall() {
        // No 🌐: 3.5 units of keys on the left, so space gets 1.5 of the half's 5; right 2.5 of 5.
        let plain = Row("123:1.25 བོད:1.25 ,:1 space:3.75 .:1 return:1.5").halves
        XCTAssertEqual(plain.left.last!.width, 1.5 / 5, accuracy: 1e-9)
        XCTAssertEqual(plain.right.first!.width, 2.5 / 5, accuracy: 1e-9)
        XCTAssertEqual(plain.left.first!.width, 1.25 / 5, accuracy: 1e-9)
        // Tibetan with 🌐: 5 units of keys on the left, so space gets the minimum and the half is 6.25.
        let crowded = Row("༡༢༣:1.25 🌐:1.25 ABC:1.25 wylie:1.25 space:3.25 return:1.75").halves
        XCTAssertEqual(crowded.left.last!.width, SplitKeyboard.minSpaceUnits / 6.25, accuracy: 1e-9)
        XCTAssertEqual(crowded.left.first!.width, 1.25 / 6.25, accuracy: 1e-9)
        XCTAssertEqual(crowded.right.first!.width, 3.25 / 5, accuracy: 1e-9)
    }

    func testOddRows() {
        XCTAssertEqual(SplitKeyboard.split(widths: []), SplitKeyboard.Halves(left: [], right: []))
        // One key: its centre is the middle, so it goes left.
        XCTAssertEqual(SplitKeyboard.split(widths: [3]),
                       SplitKeyboard.Halves(left: [.init(index: 0, width: 1)], right: []))
        // A space index outside the row is ignored.
        XCTAssertEqual(SplitKeyboard.split(widths: [1, 1], spaceIndex: 7), SplitKeyboard.split(widths: [1, 1]))
        XCTAssertEqual(SplitKeyboard.split(widths: [1, 1], spaceIndex: -1), SplitKeyboard.split(widths: [1, 1]))
        // Only a space bar: one on each half.
        XCTAssertEqual(SplitKeyboard.split(widths: [10], spaceIndex: 0),
                       SplitKeyboard.Halves(left: [.init(index: 0, width: 1)], right: [.init(index: 0, width: 1)]))
        // Bad widths never give a negative or not-a-number fraction.
        let bad = SplitKeyboard.split(widths: [-1, 0, 2])
        XCTAssertTrue((bad.left + bad.right).allSatisfy { $0.width >= 0 && $0.width.isFinite })
        let zeros = SplitKeyboard.split(widths: [0, 0])
        XCTAssertTrue((zeros.left + zeros.right).allSatisfy { $0.width == 0 })
    }

    // MARK: - Columns

    func testColumnsFitTheScreenAtEveryGap() {
        XCTAssertNil(SplitKeyboard.columns(.full, gapPercent: 16))
        for gap in SplitGap.min...SplitGap.max {
            let split = SplitKeyboard.columns(.split, gapPercent: gap)!
            XCTAssertNil(split.pad)
            XCTAssertEqual(split.gap, Double(gap) / 100, accuracy: 1e-9)
            XCTAssertGreaterThanOrEqual(split.half, 0.3 - 1e-9, "a half keeps its keys")

            let withPad = SplitKeyboard.columns(.splitWithPad, gapPercent: gap)!
            XCTAssertEqual(withPad.half * 2 + withPad.gap, 1, accuracy: 1e-9)
            XCTAssertGreaterThanOrEqual(withPad.pad!, 0.22 - 1e-9, "the pad is never squashed")
            XCTAssertLessThan(withPad.pad!, withPad.gap, "the pad fits between the halves with a margin")
        }
    }

    /// The shared numbers (shared/keyboard-fixtures/split-layout.json).
    func testGapRangeMatchesAndroid() throws {
        let gap = try SharedFixtures.json("split-layout.json")["shares"]!["gapPercent"]!
        XCTAssertEqual(SplitGap.min, gap["min"]!.int)
        XCTAssertEqual(SplitGap.max, gap["max"]!.int)
        XCTAssertEqual(SplitGap.step, gap["step"]!.int)
        XCTAssertEqual(SplitGap.defaultPercent, gap["default"]!.int)
        XCTAssertEqual(SplitKeyboard.minPad * 100, gap["minWithNumberPad"]!.double!, accuracy: 1e-9)
    }

    func testTheSlidersFirstStepWithThePadIsTheMiddlesWidth() {
        for gap in [SplitGap.min, SplitGap.minWithPad] {
            XCTAssertEqual(SplitKeyboard.columns(.splitWithPad, gapPercent: gap)!.gap, Double(SplitGap.minWithPad) / 100, accuracy: 1e-9)
        }
    }

    func testGapSettingIsKeptWithinItsRange() {
        let name = "SplitGap-" + String(describing: Self.self)
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        defer { defaults.removePersistentDomain(forName: name) }
        let settings = KeyboardSettings(defaults: defaults)
        XCTAssertEqual(settings.splitGap, 16)
        settings.splitGap = 30
        XCTAssertEqual(KeyboardSettings(defaults: defaults).splitGap, 30)
        settings.splitGap = 90
        XCTAssertEqual(settings.splitGap, SplitGap.max)
    }

    // MARK: - The pad in the gap

    func testGapPadRows() {
        let with = NumberPad.gapRows(showsDigitToggle: true)
        XCTAssertEqual(with.map { $0.map(\.key) }, [
            [.digit(1), .digit(2), .digit(3)],
            [.digit(4), .digit(5), .digit(6)],
            [.digit(7), .digit(8), .digit(9)],
            [.toggleDigits, .digit(0), .symbol(".")],
        ])
        XCTAssertEqual(NumberPad.gapRows(showsDigitToggle: false)[3].map(\.key), [.blank, .digit(0), .symbol(".")])
        for row in with {
            XCTAssertEqual(row.map(\.width).reduce(0, +), 10, accuracy: 1e-9)
        }
        // ⌫ and return are on the right half.
        let keys = with.joined().map(\.key)
        XCTAssertFalse(keys.contains(.backspace))
        XCTAssertFalse(keys.contains(.returnKey))
    }

    /// The same digit rule as the number-field pad: opens on the default language's digits, the
    /// toggle switches, and password, code and card fields are ASCII with no toggle.
    func testGapPadDigitRule() {
        XCTAssertTrue(NumberPad.gapShowsDigitToggle(privacy: .normal))
        let noAutocorrect = FieldPrivacy.of(isSecure: false, contentType: nil, keyboardType: 0, autocorrectionOff: true)
        XCTAssertTrue(NumberPad.gapShowsDigitToggle(privacy: noAutocorrect))
        for type in ["password", "oneTimeCode", "creditCardNumber"] {
            let privacy = FieldPrivacy.of(isSecure: false, contentType: type, keyboardType: 0, autocorrectionOff: false)
            XCTAssertFalse(NumberPad.gapShowsDigitToggle(privacy: privacy), type)
            XCTAssertFalse(NumberPad.showsTibetanDigits(showsToggle: false, needsASCII: false, defaultTibetan: true, toggled: false), type)
        }
        let shows = NumberPad.gapShowsDigitToggle(privacy: .normal)
        XCTAssertTrue(NumberPad.showsTibetanDigits(showsToggle: shows, needsASCII: false, defaultTibetan: true, toggled: false))
        XCTAssertFalse(NumberPad.showsTibetanDigits(showsToggle: shows, needsASCII: false, defaultTibetan: true, toggled: true))
        XCTAssertFalse(NumberPad.showsTibetanDigits(showsToggle: shows, needsASCII: false, defaultTibetan: false, toggled: false))
        XCTAssertTrue(NumberPad.showsTibetanDigits(showsToggle: shows, needsASCII: false, defaultTibetan: false, toggled: true))
    }
}
