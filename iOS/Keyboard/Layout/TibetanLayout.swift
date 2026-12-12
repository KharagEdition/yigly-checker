import CoreGraphics
import YiglyCore

/// Tibetan pages: the key positions of the Monlam Tibetan keyboard, which Tibetan typists already
/// know (decision of 2026-12-12; it replaces the layout adapted from Windows' Tibetan keyboard).
/// Only the arrangement of the keys follows Monlam; the code and the drawings are Yigly's own.
/// Same as Android: `shared/keyboard-fixtures/layout.json` lists every key.
///
/// Four pages of four rows: the letters, the upper letters (Shift), numbers and Tibetan marks
/// (༡༢༣), and Latin symbols (#+=). The ྄ key stacks: it is typed, and the next consonant takes its
/// place in subjoined form (`TypingEngine`). Vowel signs and marks are labelled on a dotted circle
/// (◌) but insert the bare sign. The wide bar types ་; ␣ beside it types a real space.
enum TibetanLayout {
    /// Row 3 of the letter pages: Shift and ⌫ at the edges, seven letters between them (ten units).
    private static let edge: CGFloat = 1.395
    private static let letter: CGFloat = 1.03
    /// The keyboard switch key's label; drawn as a globe.
    static let switchLabel = "🌐"

    private static func isMark(_ item: String) -> Bool {
        guard let value = item.unicodeScalars.first?.value else { return false }
        return (0x0F71...0x0F87).contains(value) || (0x0F90...0x0FBC).contains(value) || value == 0x0F39
    }

    /// Keys from a space-separated row. Split on scalars: a mark after a space is one character with it in Swift.
    private static func keys(_ items: String, width: CGFloat = 1, prefix: String) -> [KeySpec] {
        items.unicodeScalars.split(separator: " ").map { part in
            let item = String(String.UnicodeScalarView(part))
            return KeySpec(isMark(item) ? "◌" + item : item, .text(item), width: width, id: prefix + item)
        }
    }

    /// The same, with the place in the row as the id, so a key is the same key on the letters and the
    /// upper letters: a finger that is on it while Shift goes off still types (two-thumb typing).
    private static func placed(_ items: String, width: CGFloat = 1, prefix: String) -> [KeySpec] {
        keys(items, width: width, prefix: prefix).enumerated().map { index, key in
            KeySpec(key.label, key.action, width: width, id: prefix + String(index))
        }
    }

    static func rows(page: KeyboardPage, shifted: Bool, showGlobe: Bool, returnLabel: String) -> KeyRows {
        switch page {
        case .letters:
            return shifted
                ? letterPage("྄ ཝ ཻ ྲ ཐ ྱ ྭ ྀ ཽ ཕ", "ཨ ཤ ཌ ཋ ཊ ཿ ཇ ཁ ླ", "ཞ ཥ ཆ ཚ བ ཎ ཾ",
                             showGlobe: showGlobe, returnLabel: returnLabel)
                : letterPage("྄ ཉ ེ ར ཏ ཡ ུ ི ོ པ", "འ ས ད ང ག ཧ ཇ ཀ ལ", "ཟ ཛ ཅ ཙ བ ན མ",
                             showGlobe: showGlobe, returnLabel: returnLabel)
        case .numbers:
            return symbolPage("༡ ༢ ༣ ༤ ༥ ༦ ༧ ༨ ༩ ༠", "- / : ; ༼ ༽ $ ༕ @ ”",
                              pageKey: KeySpec("#+=", .page(.symbols), width: 1.44, style: .function, id: "page:symbols"),
                              "࿂ ༜ ༴ ། ༄", id: "n", showGlobe: showGlobe, returnLabel: returnLabel)
        case .symbols:
            return symbolPage("[ ] { } # % ^ * + =", "_ \\ | ~ < > ( ) & •",
                              pageKey: KeySpec("༡༢༣", .page(.numbers), width: 1.44, style: .function, id: "page:numbers"),
                              ". , ? ! '", id: "s", showGlobe: showGlobe, returnLabel: returnLabel)
        }
    }

    private static func letterPage(_ first: String, _ second: String, _ third: String,
                                   showGlobe: Bool, returnLabel: String) -> KeyRows {
        [
            placed(first, prefix: "t1:"),
            placed(second, prefix: "t2:"),
            [KeySpec("⇧", .shift, width: edge, style: .function)]
                + placed(third, width: letter, prefix: "t3:")
                + [KeySpec("⌫", .backspace, width: edge, style: .function)],
            [KeySpec("༡༢༣", .page(.numbers), width: 1.35, style: .function)]
                + switchKeys(showGlobe: showGlobe, width: 1)
                + [KeySpec(L("space"), .space, width: 1, id: "space"),
                   KeySpec("་", .text("་"), width: showGlobe ? 3.3 : 4.3, id: "tsheg"),
                   KeySpec("།", .text("།"), width: 1, id: "shad"),
                   KeySpec(returnLabel, .returnKey, width: 1.35, style: .function, id: "return")],
        ]
    }

    private static func symbolPage(_ first: String, _ second: String, pageKey: KeySpec, _ third: String, id: String,
                                   showGlobe: Bool, returnLabel: String) -> KeyRows {
        [
            keys(first, prefix: id + "1:"),
            keys(second, width: 0.91, prefix: id + "2:"),
            [pageKey, KeySpec.spacer(id + "3:left", width: 0.885)]
                + keys(third, width: 1.07, prefix: id + "3:")
                + [KeySpec.spacer(id + "3:right", width: 0.885),
                   KeySpec("⌫", .backspace, width: 1.44, style: .function)],
            [KeySpec("ཀཁག", .page(.letters), width: edge, style: .function)]
                + switchKeys(showGlobe: showGlobe, width: letter)
                + [KeySpec(L("space"), .space, width: showGlobe ? 6.18 - letter : 6.18, id: "space"),
                   KeySpec(returnLabel, .returnKey, width: edge, style: .function, id: "return")],
        ]
    }

    /// Where Monlam has its 🌐: the key to the English keyboard (held: English or Wylie). On phones
    /// where iOS needs its own 🌐 key in the row, that one takes the slot and English gets an ABC
    /// key beside it.
    private static func switchKeys(showGlobe: Bool, width: CGFloat) -> [KeySpec] {
        showGlobe
            ? [KeySpec("🌐", .nextKeyboard, width: width, style: .function, id: "next"),
               KeySpec("ABC", .switchScript, width: width, style: .function, id: "script")]
            : [KeySpec(switchLabel, .switchScript, width: width, style: .function, id: "script")]
    }

    /// The Wylie page's bottom row, with the key back to the Tibetan letters.
    private static func wylieBottomRow(showGlobe: Bool, returnLabel: String) -> [KeySpec] {
        var row = [KeySpec("༡༢༣", .page(.numbers), width: 1.25, style: .function)]
        if showGlobe { row.append(KeySpec("🌐", .nextKeyboard, width: 1.25, style: .function)) }
        row.append(KeySpec("ABC", .switchScript, width: 1.25, style: .function))
        row.append(KeySpec("wylie", .toggleWylie, width: 1.25, style: .function))
        row.append(KeySpec(L("space") + " ་", .space, width: showGlobe ? 3.25 : 4.5, id: "space"))
        row.append(KeySpec(returnLabel, .returnKey, width: 1.75, style: .primary, id: "return"))
        return row
    }

    /// Wylie mode: Latin keys feed the converter. `'` is a-chung, `.` blocks
    /// stacking (g.yag), `/` is a shad; space commits the syllable with a tsheg.
    static func wylieRows(showGlobe: Bool, returnLabel: String) -> KeyRows {
        [
            "qwertyuiop".map { KeySpec.char(String($0)) },
            "asdfghjkl".map { KeySpec.char(String($0)) } + [KeySpec.char("'")],
            [KeySpec("⇧", .shift, width: 1.2, style: .function)]
                + "zxcvbnm".map { KeySpec(String($0), .text(String($0)), width: 0.85, id: "c:" + String($0)) }
                + [KeySpec(".", .text("."), width: 0.85, id: "w:."), KeySpec("/", .text("/"), width: 0.85, id: "w:/")]
                + [KeySpec("⌫", .backspace, width: 1.15, style: .function)],
            wylieBottomRow(showGlobe: showGlobe, returnLabel: returnLabel),
        ]
    }
}
