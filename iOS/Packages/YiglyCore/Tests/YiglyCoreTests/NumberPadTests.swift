import XCTest
@testable import YiglyCore

/// English engine stand-in that suggests nothing.
private final class PadNoEnglish: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}

/// The pad for number fields: which `UIKeyboardType` gets which pad, its keys, and when it may
/// type Tibetan digits. The view (iOS/Keyboard/Views/NumberPadView.swift, not compiled here)
/// only draws what these rules return.
final class NumberPadTests: XCTestCase {

    // UIKeyboardType raw values.
    private let defaultType = 0, asciiCapable = 1, numbersAndPunctuation = 2, url = 3, numberPad = 4, phonePad = 5,
                namePhonePad = 6, emailAddress = 7, decimalPad = 8, twitter = 9, webSearch = 10, asciiNumberPad = 11

    private let password = FieldPrivacy(isPassword: true, noLearning: false, noSuggestions: false)
    /// What `FieldPrivacy.of` gives a `.numberPad` field.
    private let pin = FieldPrivacy(isPassword: false, noLearning: true, noSuggestions: false)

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

    // MARK: - Keys

    func testNumberPadIsThePhoneGridWithZeroAndDelete() {
        let pad = NumberPad.layout(kind: .number, offersTibetanDigits: false, showGlobe: false)
        XCTAssertEqual(pad.grid, [
            [.digit(1), .digit(2), .digit(3)],
            [.digit(4), .digit(5), .digit(6)],
            [.digit(7), .digit(8), .digit(9)],
            [.blank, .digit(0), .backspace],
        ])
        XCTAssertEqual(pad.side, [.returnKey])
    }

    func testDecimalPadAddsOnlyThePoint() {
        let number = NumberPad.layout(kind: .number, offersTibetanDigits: true, showGlobe: true)
        let decimal = NumberPad.layout(kind: .decimal, offersTibetanDigits: true, showGlobe: true)
        XCTAssertEqual(decimal.grid[3], [.symbol("."), .digit(0), .backspace])
        XCTAssertEqual(Array(decimal.grid.prefix(3)), Array(number.grid.prefix(3)))
        XCTAssertEqual(decimal.side, number.side)
        XCTAssertFalse(number.grid.joined().contains(.symbol(".")))
    }

    func testPhonePadHasStarHashPlusAndNeverTheToggle() {
        for offers in [false, true] {
            let pad = NumberPad.layout(kind: .phone, offersTibetanDigits: offers, showGlobe: false)
            XCTAssertEqual(pad.grid[3], [.symbol("*"), .digit(0), .symbol("#")])
            XCTAssertEqual(pad.side, [.backspace, .symbol("+"), .returnKey])
        }
        XCTAssertEqual(NumberPad.layout(kind: .phone, offersTibetanDigits: false, showGlobe: true).side,
                       [.backspace, .symbol("+"), .nextKeyboard, .returnKey])
    }

    func testSideColumnHoldsToggleGlobeAndReturn() {
        XCTAssertEqual(NumberPad.layout(kind: .number, offersTibetanDigits: true, showGlobe: false).side,
                       [.toggleDigits, .returnKey])
        XCTAssertEqual(NumberPad.layout(kind: .number, offersTibetanDigits: false, showGlobe: true).side,
                       [.nextKeyboard, .returnKey])
        XCTAssertEqual(NumberPad.layout(kind: .decimal, offersTibetanDigits: true, showGlobe: true).side,
                       [.toggleDigits, .nextKeyboard, .returnKey])
    }

    /// Every pad: four rows of three, each digit once, one ⌫, one return, and the row is ten units wide.
    func testEveryPadIsComplete() {
        for kind in NumberPad.Kind.allCases {
            for offers in [false, true] {
                for globe in [false, true] {
                    let pad = NumberPad.layout(kind: kind, offersTibetanDigits: offers, showGlobe: globe)
                    let keys = Array(pad.grid.joined()) + pad.side
                    XCTAssertEqual(pad.grid.count, 4)
                    XCTAssertTrue(pad.grid.allSatisfy { $0.count == 3 })
                    for value in 0...9 {
                        XCTAssertEqual(keys.filter { $0 == .digit(value) }.count, 1, "\(kind) \(value)")
                    }
                    XCTAssertEqual(keys.filter { $0 == .backspace }.count, 1, "\(kind)")
                    XCTAssertEqual(keys.filter { $0 == .returnKey }.count, 1, "\(kind)")
                    XCTAssertEqual(keys.contains(.nextKeyboard), globe, "\(kind)")
                    XCTAssertEqual(pad.side.last, .returnKey)
                }
            }
        }
        XCTAssertEqual(NumberPad.gridKeyWidth * 3 + NumberPad.sideWidth, 10, accuracy: 0.0001)
    }

    // MARK: - Digits

    func testTibetanDigitsAreOfferedOnlyWithTheTibetanKeyboard() {
        XCTAssertTrue(NumberPad.offersTibetanDigits(kind: .number, keyboardType: numberPad, tibetanKeyboard: true,
                                                    privacy: pin))
        XCTAssertTrue(NumberPad.offersTibetanDigits(kind: .decimal, keyboardType: decimalPad, tibetanKeyboard: true,
                                                    privacy: .normal))
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .number, keyboardType: numberPad, tibetanKeyboard: false,
                                                     privacy: pin))
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .decimal, keyboardType: decimalPad, tibetanKeyboard: false,
                                                     privacy: .normal))
    }

    func testPhoneAsciiAndSecretFieldsAlwaysTypeAsciiDigits() {
        // Phone numbers.
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .phone, keyboardType: phonePad, tibetanKeyboard: true,
                                                     privacy: .normal))
        // The app asked for ASCII digits.
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .number, keyboardType: asciiNumberPad, tibetanKeyboard: true,
                                                     privacy: pin))
        // Secure entry, one-time codes and card numbers (what FieldPrivacy calls a password).
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .number, keyboardType: numberPad, tibetanKeyboard: true,
                                                     privacy: password))
        let code = FieldPrivacy.of(isSecure: false, contentType: "oneTimeCode", keyboardType: numberPad,
                                   autocorrectionOff: false)
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .number, keyboardType: numberPad, tibetanKeyboard: true,
                                                     privacy: code))
        let card = FieldPrivacy.of(isSecure: false, contentType: "creditCardNumber", keyboardType: numberPad,
                                   autocorrectionOff: false)
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .number, keyboardType: numberPad, tibetanKeyboard: true,
                                                     privacy: card))
        let secure = FieldPrivacy.of(isSecure: true, contentType: nil, keyboardType: decimalPad, autocorrectionOff: false)
        XCTAssertFalse(NumberPad.offersTibetanDigits(kind: .decimal, keyboardType: decimalPad, tibetanKeyboard: true,
                                                     privacy: secure))
    }

    func testThePadOpensOnAsciiAndTypesTibetanOnlyWhenOfferedAndChosen() {
        XCTAssertFalse(NumberPad.typesTibetanDigits(offered: true, chosen: false), "opens on 1 2 3")
        XCTAssertTrue(NumberPad.typesTibetanDigits(offered: true, chosen: true))
        // A choice left over from another field never reaches a field that needs ASCII.
        XCTAssertFalse(NumberPad.typesTibetanDigits(offered: false, chosen: true))
        XCTAssertFalse(NumberPad.typesTibetanDigits(offered: false, chosen: false))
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
        for symbol in [".", "*", "#", "+"] {
            XCTAssertEqual(NumberPad.text(for: .symbol(symbol), tibetan: false), symbol)
            XCTAssertEqual(NumberPad.text(for: .symbol(symbol), tibetan: true), symbol)
        }
        for key in [NumberPad.Key.backspace, .toggleDigits, .nextKeyboard, .returnKey, .blank] {
            XCTAssertNil(NumberPad.text(for: key, tibetan: false))
            XCTAssertNil(NumberPad.text(for: key, tibetan: true))
        }
    }

    func testToggleShowsTheDigitsItSwitchesTo() {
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
