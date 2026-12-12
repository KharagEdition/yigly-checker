import XCTest
@testable import YiglyCore

/// English engine stand-in that suggests nothing.
private final class PadNoEnglish: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}

/// The pad for number fields: which `UIKeyboardType` gets which pad, its keys, and which digits
/// it types. The view (iOS/Keyboard/Views/NumberPadView.swift, not compiled here) only draws what
/// these rules return.
///
/// The rows are written the way Android's `shared/keyboard-fixtures/number-pad.json` cases read
/// (labels row by row, `_` for an empty place), so the two pads can be compared; that file is not
/// on this branch yet, and when it is these cases should be read from it.
final class NumberPadTests: XCTestCase {

    // UIKeyboardType raw values.
    private let defaultType = 0, asciiCapable = 1, numbersAndPunctuation = 2, url = 3, numberPad = 4, phonePad = 5,
                namePhonePad = 6, emailAddress = 7, decimalPad = 8, twitter = 9, webSearch = 10, asciiNumberPad = 11

    private let password = FieldPrivacy(isPassword: true, noLearning: false, noSuggestions: false)
    /// What `FieldPrivacy.of` gives a `.numberPad` field.
    private let plainNumber = FieldPrivacy(isPassword: false, noLearning: true, noSuggestions: false)

    /// The pad as text: labels row by row, `_` for an empty place, a half-width key marked `½`.
    private func pad(_ kind: NumberPad.Kind, toggle: Bool, tibetan: Bool = false, globe: Bool = false) -> String {
        NumberPad.rows(kind: kind, showsDigitToggle: toggle, showGlobe: globe).map { row in
            row.map { slot -> String in
                let label: String
                switch slot.key {
                case .digit, .symbol: label = NumberPad.text(for: slot.key, tibetan: tibetan) ?? "?"
                case .backspace: label = "⌫"
                case .toggleDigits: label = NumberPad.toggleLabel(typingTibetan: tibetan)
                case .nextKeyboard: label = "🌐"
                case .returnKey: label = "return"
                case .blank: label = "_"
                }
                return slot.width == NumberPad.columnWidth ? label : label + "½"
            }.joined(separator: " ")
        }.joined(separator: " / ")
    }

    // MARK: - Which fields

    func testKeyboardTypeChoosesThePad() {
        XCTAssertEqual(NumberPad.kind(keyboardType: numberPad), .number)
        XCTAssertEqual(NumberPad.kind(keyboardType: asciiNumberPad), .number)
        XCTAssertEqual(NumberPad.kind(keyboardType: decimalPad), .decimal)
        XCTAssertEqual(NumberPad.kind(keyboardType: phonePad), .phone)
    }

    func testEveryOtherFieldKeepsTheFullKeyboard() {
        for type in [defaultType, asciiCapable, numbersAndPunctuation, url, namePhonePad, emailAddress, twitter,
                     webSearch, 12, 99, -1] {
            XCTAssertNil(NumberPad.kind(keyboardType: type), "\(type)")
        }
        XCTAssertNil(NumberPad.kind(keyboardType: nil), "an app that reports no keyboard type")
    }

    func testNumbersAndPunctuationOpensOn123Only() {
        XCTAssertTrue(NumberPad.opensOnNumbersPage(keyboardType: numbersAndPunctuation))
        for type in [defaultType, numberPad, decimalPad, phonePad, asciiNumberPad] {
            XCTAssertFalse(NumberPad.opensOnNumbersPage(keyboardType: type), "\(type)")
        }
        XCTAssertFalse(NumberPad.opensOnNumbersPage(keyboardType: nil))
    }

    // MARK: - Keys (the grid Android's pad has)

    func testNumberPad() {
        // An ASCII-only number field (Android's `pin`).
        XCTAssertEqual(pad(.number, toggle: false), "1 2 3 ⌫ / 4 5 6 _ / 7 8 9 _ / _ 0 _ return")
        // English default: 0–9, the toggle offers ༡༢༣.
        XCTAssertEqual(pad(.number, toggle: true), "1 2 3 ⌫ / 4 5 6 _ / 7 8 9 _ / ༡༢༣ 0 _ return")
        // Tibetan default: ༠–༩, the toggle offers 123.
        XCTAssertEqual(pad(.number, toggle: true, tibetan: true), "༡ ༢ ༣ ⌫ / ༤ ༥ ༦ _ / ༧ ༨ ༩ _ / 123 ༠ _ return")
    }

    func testDecimalPadAddsOnlyThePoint() {
        XCTAssertEqual(pad(.decimal, toggle: false), "1 2 3 ⌫ / 4 5 6 _ / 7 8 9 _ / _ 0 . return")
        XCTAssertEqual(pad(.decimal, toggle: true), "1 2 3 ⌫ / 4 5 6 _ / 7 8 9 _ / ༡༢༣ 0 . return")
        XCTAssertEqual(pad(.decimal, toggle: true, tibetan: true), "༡ ༢ ༣ ⌫ / ༤ ༥ ༦ _ / ༧ ༨ ༩ _ / 123 ༠ . return")
        XCTAssertFalse(pad(.number, toggle: true).contains("."))
    }

    func testPhonePadHasItsSymbolsAndNeverTheToggle() {
        let phone = "1 2 3 ⌫ / 4 5 6 +½ -½ / 7 8 9 ,½ ;½ / * 0 # return"
        XCTAssertEqual(pad(.phone, toggle: false), phone)
        XCTAssertEqual(pad(.phone, toggle: true), phone, "a toggle is never drawn on the phone pad")
        XCTAssertEqual(pad(.phone, toggle: false, globe: true),
                       "1 2 3 ⌫ / 4 5 6 +½ -½ / 7 8 9 ,½ ;½ / * 0 # 🌐½ return½")
    }

    /// iOS only: 🌐 when the system asks for it, in a place that is otherwise empty.
    func testGlobeTakesAnEmptyPlace() {
        XCTAssertEqual(pad(.number, toggle: true, globe: true), "1 2 3 ⌫ / 4 5 6 _ / 7 8 9 🌐 / ༡༢༣ 0 _ return")
        XCTAssertEqual(pad(.decimal, toggle: false, globe: true), "1 2 3 ⌫ / 4 5 6 _ / 7 8 9 🌐 / _ 0 . return")
    }

    /// Every pad: four rows, ten units wide, each digit once in the phone order, one ⌫, one return.
    func testEveryPadIsComplete() {
        for kind in NumberPad.Kind.allCases {
            for toggle in [false, true] {
                for globe in [false, true] {
                    let rows = NumberPad.rows(kind: kind, showsDigitToggle: toggle, showGlobe: globe)
                    let keys = rows.joined().map(\.key)
                    XCTAssertEqual(rows.count, 4)
                    for row in rows {
                        XCTAssertEqual(row.map(\.width).reduce(0, +), 10, accuracy: 0.0001, "\(kind)")
                    }
                    XCTAssertEqual(rows.prefix(3).map { $0.prefix(3).map(\.key) },
                                   [[.digit(1), .digit(2), .digit(3)], [.digit(4), .digit(5), .digit(6)],
                                    [.digit(7), .digit(8), .digit(9)]])
                    XCTAssertEqual(rows[3][1].key, .digit(0))
                    for value in 0...9 {
                        XCTAssertEqual(keys.filter { $0 == .digit(value) }.count, 1, "\(kind) \(value)")
                    }
                    XCTAssertEqual(keys.filter { $0 == .backspace }.count, 1, "\(kind)")
                    XCTAssertEqual(keys.filter { $0 == .returnKey }.count, 1, "\(kind)")
                    XCTAssertEqual(keys.last, .returnKey)
                    XCTAssertEqual(keys.contains(.nextKeyboard), globe, "\(kind)")
                    XCTAssertEqual(keys.contains(.toggleDigits), toggle && kind != .phone, "\(kind)")
                }
            }
        }
    }

    // MARK: - Digits

    func testToggleShowsWithEitherKeyboardLanguage() {
        XCTAssertTrue(NumberPad.showsDigitToggle(kind: .number, keyboardType: numberPad, privacy: plainNumber))
        XCTAssertTrue(NumberPad.showsDigitToggle(kind: .decimal, keyboardType: decimalPad, privacy: .normal))
    }

    func testPhoneAsciiAndSecretFieldsHaveNoToggle() {
        // Phone numbers.
        XCTAssertFalse(NumberPad.showsDigitToggle(kind: .phone, keyboardType: phonePad, privacy: .normal))
        // The app asked for ASCII digits.
        XCTAssertFalse(NumberPad.showsDigitToggle(kind: .number, keyboardType: asciiNumberPad, privacy: plainNumber))
        // Secure entry, one-time codes and card numbers (what FieldPrivacy calls a password).
        XCTAssertFalse(NumberPad.showsDigitToggle(kind: .number, keyboardType: numberPad, privacy: password))
        let code = FieldPrivacy.of(isSecure: false, contentType: "oneTimeCode", keyboardType: numberPad,
                                   autocorrectionOff: false)
        XCTAssertFalse(NumberPad.showsDigitToggle(kind: .number, keyboardType: numberPad, privacy: code))
        let card = FieldPrivacy.of(isSecure: false, contentType: "creditCardNumber", keyboardType: numberPad,
                                   autocorrectionOff: false)
        XCTAssertFalse(NumberPad.showsDigitToggle(kind: .number, keyboardType: numberPad, privacy: card))
        let secure = FieldPrivacy.of(isSecure: true, contentType: nil, keyboardType: decimalPad, autocorrectionOff: false)
        XCTAssertFalse(NumberPad.showsDigitToggle(kind: .decimal, keyboardType: decimalPad, privacy: secure))
    }

    /// The owner's rule (2026-12-10): the pad opens on the digits of the keyboard's default
    /// language, the toggle switches to the other set, and ASCII-only fields stay ASCII.
    func testThePadOpensOnTheDefaultLanguagesDigits() {
        struct Case { let showsToggle: Bool; let defaultTibetan: Bool; let toggled: Bool; let tibetan: Bool }
        let cases = [
            // Default Tibetan: opens on ༠–༩, the toggle (123) goes to 0–9.
            Case(showsToggle: true, defaultTibetan: true, toggled: false, tibetan: true),
            Case(showsToggle: true, defaultTibetan: true, toggled: true, tibetan: false),
            // Default English: opens on 0–9, the toggle (༡༢༣) goes to ༠–༩.
            Case(showsToggle: true, defaultTibetan: false, toggled: false, tibetan: false),
            Case(showsToggle: true, defaultTibetan: false, toggled: true, tibetan: true),
            // ASCII-only fields (phone, ASCII number pad, one-time code, secure, card): always 0–9,
            // whatever the default is and whatever was toggled in the field before.
            Case(showsToggle: false, defaultTibetan: true, toggled: false, tibetan: false),
            Case(showsToggle: false, defaultTibetan: true, toggled: true, tibetan: false),
            Case(showsToggle: false, defaultTibetan: false, toggled: false, tibetan: false),
            Case(showsToggle: false, defaultTibetan: false, toggled: true, tibetan: false),
        ]
        for c in cases {
            XCTAssertEqual(NumberPad.typesTibetanDigits(showsToggle: c.showsToggle, defaultTibetan: c.defaultTibetan,
                                                        toggled: c.toggled),
                           c.tibetan, "toggle \(c.showsToggle) default \(c.defaultTibetan) toggled \(c.toggled)")
        }
    }

    func testFieldToDigitsEndToEnd() {
        func tibetan(_ type: Int, _ privacy: FieldPrivacy, defaultTibetan: Bool) -> Bool {
            let kind = NumberPad.kind(keyboardType: type)!
            let shows = NumberPad.showsDigitToggle(kind: kind, keyboardType: type, privacy: privacy)
            return NumberPad.typesTibetanDigits(showsToggle: shows, defaultTibetan: defaultTibetan, toggled: false)
        }
        XCTAssertTrue(tibetan(numberPad, plainNumber, defaultTibetan: true))
        XCTAssertTrue(tibetan(decimalPad, .normal, defaultTibetan: true))
        XCTAssertFalse(tibetan(numberPad, plainNumber, defaultTibetan: false))
        XCTAssertFalse(tibetan(decimalPad, .normal, defaultTibetan: false))
        XCTAssertFalse(tibetan(phonePad, .normal, defaultTibetan: true))
        XCTAssertFalse(tibetan(asciiNumberPad, plainNumber, defaultTibetan: true))
        XCTAssertFalse(tibetan(numberPad, password, defaultTibetan: true))
    }

    func testDigitsTypeAsciiOrTibetan() {
        XCTAssertEqual((0...9).map { NumberPad.text(for: .digit($0), tibetan: false) },
                       ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"])
        XCTAssertEqual((0...9).map { NumberPad.text(for: .digit($0), tibetan: true) },
                       ["༠", "༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩"])
        // U+0F20 … U+0F29, one scalar each, in order.
        for (value, digit) in NumberPad.tibetanDigits.enumerated() {
            XCTAssertEqual(digit.unicodeScalars.map(\.value), [0x0F20 + UInt32(value)])
        }
        XCTAssertEqual(NumberPad.asciiDigits.joined(), "0123456789")
        XCTAssertNil(NumberPad.text(for: .digit(10), tibetan: false))
        XCTAssertNil(NumberPad.text(for: .digit(-1), tibetan: true))
    }

    func testSymbolsAreTypedAsTheyAreAndFunctionKeysTypeNothing() {
        for symbol in [".", "*", "#", "+", "-", ",", ";"] {
            XCTAssertEqual(NumberPad.text(for: .symbol(symbol), tibetan: false), symbol)
            XCTAssertEqual(NumberPad.text(for: .symbol(symbol), tibetan: true), symbol)
        }
        for key in [NumberPad.Key.backspace, .toggleDigits, .nextKeyboard, .returnKey, .blank] {
            XCTAssertNil(NumberPad.text(for: key, tibetan: false))
            XCTAssertNil(NumberPad.text(for: key, tibetan: true))
        }
    }

    func testToggleNamesTheDigitsItSwitchesTo() {
        XCTAssertEqual(NumberPad.toggleLabel(typingTibetan: false), "༡༢༣")
        XCTAssertEqual(NumberPad.toggleLabel(typingTibetan: true), "123")
    }

    func testKeySoundVariants() {
        XCTAssertEqual(NumberPad.soundKind(for: .digit(5)), .letter)
        XCTAssertEqual(NumberPad.soundKind(for: .symbol(".")), .letter)
        XCTAssertEqual(NumberPad.soundKind(for: .backspace), .delete)
        for key in [NumberPad.Key.toggleDigits, .nextKeyboard, .returnKey] {
            XCTAssertEqual(NumberPad.soundKind(for: key), .modifier)
        }
    }

    // MARK: - Typed as is

    /// The pad types through `insertLiteral`: in Wylie mode a digit is not fed to the converter,
    /// and a pending syllable is committed first.
    @MainActor
    func testDigitsAreNotFedToWylie() async {
        let defaults = UserDefaults(suiteName: "NumberPadTests-\(UUID().uuidString)")!
        defaults.set("tibetan", forKey: "script")
        defaults.set(true, forKey: "wylie")
        let document = FakeDocument("")
        let engine = TypingEngine(english: PadNoEnglish(), settings: defaults)
        engine.document = document
        engine.refresh()
        XCTAssertTrue(engine.wylie)
        engine.insertLiteral(NumberPad.text(for: .digit(4), tibetan: false)!)
        engine.insertLiteral(NumberPad.text(for: .digit(2), tibetan: false)!)
        XCTAssertEqual(document.textBeforeCursor, "42")
        XCTAssertEqual(engine.wylieBuffer, "")
        engine.insertLiteral(NumberPad.text(for: .digit(7), tibetan: true)!)
        XCTAssertEqual(document.textBeforeCursor, "42༧")

        // A syllable still being typed in Wylie is committed before the digit, not mixed with it.
        engine.handle(.text("k"))
        XCTAssertEqual(engine.wylieBuffer, "k")
        engine.insertLiteral(NumberPad.text(for: .digit(1), tibetan: false)!)
        XCTAssertEqual(engine.wylieBuffer, "")
        XCTAssertEqual(document.textBeforeCursor, "42༧ཀ1")
    }
}
