import Foundation

/// The phone-style pad the keyboard shows in number fields instead of the letters: which fields
/// get it, its keys, and which digits it types. Plain values (no UIKit) so the rules are
/// unit-tested; the keyboard passes `textDocumentProxy.keyboardType?.rawValue`.
///
/// ```
///  number / decimal            phone
///  1  2  3  │ 123⇄༡༢༣*         1  2  3  │ ⌫
///  4  5  6  │ 🌐*              4  5  6  │ +
///  7  8  9  │                  7  8  9  │ 🌐*
///  .* 0  ⌫  │ return           *  0  #  │ return
/// ```
/// `.` only on the decimal pad; the 123 ⇄ ༡༢༣ key only where Tibetan digits are offered
/// (`offersTibetanDigits`); 🌐 only when iOS asks for it. The side column's keys share its height.
///
/// The pad has no suggestion bar: no suggestions, no ✨, no 📋 and no paste chip.
public enum NumberPad {

    /// Which pad a field asks for.
    public enum Kind: String, CaseIterable, Sendable {
        /// `.numberPad` (4) and `.asciiCapableNumberPad` (11): digits only.
        case number
        /// `.decimalPad` (8): digits and ".".
        case decimal
        /// `.phonePad` (5): digits, `*`, `#`, `+`. iOS shows its own keyboard for phone pads, so a
        /// custom keyboard normally never sees this; the layout is here should that change.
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

    /// The 123 ⇄ ༡༢༣ key shows: only with the Tibetan keyboard, and never where the field needs
    /// ASCII digits: phone numbers, `.asciiCapableNumberPad`, and passwords, PINs, one-time codes
    /// and card fields (`FieldPrivacy.isPassword`).
    public static func offersTibetanDigits(kind: Kind, keyboardType: Int?, tibetanKeyboard: Bool,
                                           privacy: FieldPrivacy) -> Bool {
        tibetanKeyboard && kind != .phone && keyboardType != asciiCapableNumberPad && !privacy.isPassword
    }

    /// The pad types ༠–༩: only when offered and chosen with the toggle. It opens on 1 2 3, since
    /// most number fields (amounts, quantities, codes) only accept ASCII digits.
    public static func typesTibetanDigits(offered: Bool, chosen: Bool) -> Bool {
        offered && chosen
    }

    public enum Key: Equatable, Sendable {
        /// 0–9; typed and labelled as ASCII or Tibetan (`text(for:tibetan:)`).
        case digit(Int)
        /// `.`, `*`, `#`, `+`: always typed as is.
        case symbol(String)
        case backspace
        /// 123 ⇄ ༡༢༣.
        case toggleDigits
        case nextKeyboard
        case returnKey
        /// An empty place in the grid (bottom left of the number pad, as on the iPhone's own).
        case blank
    }

    public struct Layout: Equatable, Sendable {
        /// Four rows of three keys.
        public let grid: [[Key]]
        /// The column to the right, top to bottom; its keys share the pad's height.
        public let side: [Key]
    }

    /// Width of a grid key and of the side column, in tenths of the keyboard's width.
    public static let gridKeyWidth: Double = 2.6
    public static let sideWidth: Double = 2.2

    public static func layout(kind: Kind, offersTibetanDigits: Bool, showGlobe: Bool) -> Layout {
        let digits: [[Key]] = [[.digit(1), .digit(2), .digit(3)],
                               [.digit(4), .digit(5), .digit(6)],
                               [.digit(7), .digit(8), .digit(9)]]
        let globe: [Key] = showGlobe ? [.nextKeyboard] : []
        switch kind {
        case .number, .decimal:
            let corner: Key = kind == .decimal ? .symbol(".") : .blank
            let toggle: [Key] = offersTibetanDigits ? [.toggleDigits] : []
            return Layout(grid: digits + [[corner, .digit(0), .backspace]],
                          side: toggle + globe + [.returnKey])
        case .phone:
            return Layout(grid: digits + [[.symbol("*"), .digit(0), .symbol("#")]],
                          side: [.backspace, .symbol("+")] + globe + [.returnKey])
        }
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

    /// The toggle shows the digits a tap changes to: ༡༢༣ while the pad types 1 2 3, and back.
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
