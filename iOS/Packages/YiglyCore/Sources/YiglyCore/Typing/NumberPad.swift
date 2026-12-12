import Foundation

/// The phone-style pad the keyboard shows in number fields instead of the letters: which fields
/// get it, its keys, and which digits it types. Plain values (no UIKit) so the rules are
/// unit-tested; the keyboard passes `textDocumentProxy.keyboardType?.rawValue`.
///
/// Four rows of four columns, the same grid as Android's pad (`NumberPadLayout.kt`, fixture
/// `shared/keyboard-fixtures/number-pad.json` on the Android side):
/// ```
///  number / decimal          phone
///  1    2  3  ⌫              1  2  3  ⌫
///  4    5  6                 4  5  6  + -
///  7    8  9  🌐*            7  8  9  , ;
///  123* 0  .* return         *  0  #  return
/// ```
/// `.` only on the decimal pad; the 123 ⇄ ༡༢༣ key on every pad but the phone's
/// (`showsDigitToggle`); 🌐 only when iOS asks for it (iOS only; on the phone pad it shares
/// return's place). Empty places are `blank`: nothing drawn, nothing pressed.
///
/// The pad has no suggestion bar: no suggestions, no ✨, no 📋 and no paste chip.
public enum NumberPad {

    /// Which pad a field asks for.
    public enum Kind: String, CaseIterable, Sendable {
        /// `.numberPad` (4) and `.asciiCapableNumberPad` (11): digits only.
        case number
        /// `.decimalPad` (8): digits and ".".
        case decimal
        /// `.phonePad` (5): digits and `* # + - , ;`. iOS shows its own keyboard for phone pads, so
        /// a custom keyboard normally never sees this; the layout is here should that change.
        case phone
    }

    /// `UIKeyboardType` raw values.
    static let numbersAndPunctuation = 2
    static let numberPad = 4
    static let phonePad = 5
    static let decimalPad = 8
    static let asciiCapableNumberPad = 11

    /// The pad for a field's keyboard type, nil for every field that keeps the full keyboard
    /// (text, e-mail, URL, `.namePhonePad`, which needs letters, and `.numbersAndPunctuation`,
    /// which needs the 123 page: `opensOnNumbersPage`).
    public static func kind(keyboardType: Int?) -> Kind? {
        switch keyboardType {
        case numberPad, asciiCapableNumberPad: return .number
        case decimalPad: return .decimal
        case phonePad: return .phone
        default: return nil
        }
    }

    /// `.numbersAndPunctuation` fields keep the full keyboard and open on its 123 page.
    public static func opensOnNumbersPage(keyboardType: Int?) -> Bool {
        keyboardType == numbersAndPunctuation
    }

    /// The 123 ⇄ ༡༢༣ key shows on every pad but the phone's, with either keyboard language.
    public static func showsDigitToggle(kind: Kind) -> Bool { kind != .phone }

    /// The field takes only 0–9: `.asciiCapableNumberPad`, and passwords, PINs, one-time codes and
    /// card fields (`FieldPrivacy.isPassword`). ༡༢༣ still changes what the keys show there, for people
    /// who read Tibetan digits more easily, but ༡ types 1 (the owner's decision of 2026-12-12;
    /// Android's `pin` pad): a code in Tibetan digits would be a wrong code.
    public static func needsASCII(keyboardType: Int?, privacy: FieldPrivacy) -> Bool {
        keyboardType == asciiCapableNumberPad || privacy.isPassword
    }

    /// The keys show ༠–༩. The pad opens on the digits of the keyboard's default language (Settings ›
    /// Default script: Tibetan → ༠–༩, English → 0–9), on 0–9 where the field needs them, and the
    /// toggle switches to the other set; `toggled` is that switch, and it lasts for one field. Where
    /// the toggle does not show, always 0–9. What the keys type is the same, except that a field
    /// that `needsASCII` always gets 0–9.
    public static func showsTibetanDigits(showsToggle: Bool, needsASCII: Bool, defaultTibetan: Bool, toggled: Bool) -> Bool {
        showsToggle && ((defaultTibetan && !needsASCII) != toggled)
    }

    public enum Key: Equatable, Sendable {
        /// 0–9; typed and labelled as ASCII or Tibetan (`text(for:tibetan:)`).
        case digit(Int)
        /// `.`, `*`, `#`, `+`, `-`, `,`, `;`: always typed as is.
        case symbol(String)
        case backspace
        /// 123 ⇄ ༡༢༣.
        case toggleDigits
        case nextKeyboard
        case returnKey
        /// An empty place that keeps the digits in their columns.
        case blank
    }

    /// A key and its width in tenths of the keyboard's width; every row adds up to ten.
    public struct Slot: Equatable, Sendable {
        public let key: Key
        public let width: Double

        public init(_ key: Key, width: Double = NumberPad.columnWidth) {
            self.key = key
            self.width = width
        }
    }

    /// Four columns.
    public static let columnWidth: Double = 2.5

    public static func rows(kind: Kind, showsDigitToggle: Bool, showGlobe: Bool) -> [[Slot]] {
        func row(_ a: Int, _ b: Int, _ c: Int, _ side: [Slot]) -> [Slot] {
            [Slot(.digit(a)), Slot(.digit(b)), Slot(.digit(c))] + side
        }
        let half = columnWidth / 2
        switch kind {
        case .number, .decimal:
            return [
                row(1, 2, 3, [Slot(.backspace)]),
                row(4, 5, 6, [Slot(.blank)]),
                row(7, 8, 9, [Slot(showGlobe ? .nextKeyboard : .blank)]),
                [Slot(showsDigitToggle ? .toggleDigits : .blank), Slot(.digit(0)),
                 Slot(kind == .decimal ? .symbol(".") : .blank), Slot(.returnKey)],
            ]
        case .phone:
            let last: [Slot] = showGlobe ? [Slot(.nextKeyboard, width: half), Slot(.returnKey, width: half)]
                : [Slot(.returnKey)]
            return [
                row(1, 2, 3, [Slot(.backspace)]),
                row(4, 5, 6, [Slot(.symbol("+"), width: half), Slot(.symbol("-"), width: half)]),
                row(7, 8, 9, [Slot(.symbol(","), width: half), Slot(.symbol(";"), width: half)]),
                [Slot(.symbol("*")), Slot(.digit(0)), Slot(.symbol("#"))] + last,
            ]
        }
    }

    // MARK: - The pad between the halves of the split landscape keyboard

    /// "Split with number pad" (`LandscapeLayout.splitWithPad`): three columns in the gap,
    /// `1 2 3 / 4 5 6 / 7 8 9 / 123⇄༡༢༣ 0 .`. ⌫ and return are on the right half, so the pad has
    /// none. Widths are tenths of the pad's own width.
    public static func gapRows(showsDigitToggle: Bool) -> [[Slot]] {
        let third = 10.0 / 3
        func row(_ keys: Key...) -> [Slot] { keys.map { Slot($0, width: third) } }
        return [
            row(.digit(1), .digit(2), .digit(3)),
            row(.digit(4), .digit(5), .digit(6)),
            row(.digit(7), .digit(8), .digit(9)),
            row(showsDigitToggle ? .toggleDigits : .blank, .digit(0), .symbol(".")),
        ]
    }

    /// The gap pad sits beside the letters in any text field, so its toggle shows everywhere
    /// except where the field needs ASCII digits: passwords, one-time codes and card fields.
    /// The digits it opens on follow `showsTibetanDigits`, as on the number-field pad.
    public static func gapShowsDigitToggle(privacy: FieldPrivacy) -> Bool {
        !privacy.isPassword
    }

    public static let asciiDigits = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]
    public static let tibetanDigits = ["༠", "༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩"]

    /// What a key types, nil for keys that type nothing. Values outside 0–9 type nothing.
    public static func text(for key: Key, tibetan: Bool) -> String? {
        switch key {
        case .digit(let value):
            guard asciiDigits.indices.contains(value) else { return nil }
            return (tibetan ? tibetanDigits : asciiDigits)[value]
        case .symbol(let text):
            return text
        case .backspace, .toggleDigits, .nextKeyboard, .returnKey, .blank:
            return nil
        }
    }

    /// The toggle names the digits a tap switches to: 123 while the keys show ༠–༩, ༡༢༣ while they show 0–9.
    public static func toggleLabel(typingTibetan: Bool) -> String {
        typingTibetan ? "123" : "༡༢༣"
    }

    /// The key sound's variant for a pad key (`KeySound`).
    public static func soundKind(for key: Key) -> KeySound.Kind {
        switch key {
        case .digit, .symbol: return .letter
        case .backspace: return .delete
        case .toggleDigits, .nextKeyboard, .returnKey, .blank: return .modifier
        }
    }
}
