import CoreGraphics
import YiglyCore

/// Tibetan pages.
///
/// The letter page is a phone-sized adaptation of the Windows "Tibetan (PRC) -
/// Updated" layout (CLDR keyboards/windows/bo-t-k0-windows-extended.xml,
/// © Unicode, Inc., Unicode License V3 — see iOS/THIRD_PARTY_NOTICES.md). It
/// keeps that layout's relative key positions; keys from the outer columns
/// move to a top row, and the `m` stack dead key becomes a visible Stack key.
/// Vowel signs are labelled on a dotted circle (◌) but insert the bare sign.
///
/// Apple's built-in iOS Tibetan layout is not published, so this is not a copy
/// of it; check it against a device before claiming parity.
enum TibetanLayout {

    private static func vowel(_ sign: String) -> KeySpec {
        KeySpec("◌" + sign, .text(sign), id: "v:" + sign)
    }

    private static func keys(_ items: [String], width: CGFloat = 1, prefix: String) -> [KeySpec] {
        items.map { item in
            // Combining marks get a dotted-circle label so they are visible.
            let isMark = item.unicodeScalars.first.map { (0x0F71...0x0F87).contains($0.value)
                || (0x0F90...0x0FBC).contains($0.value) || $0.value == 0x0F39 } ?? false
            return KeySpec(isMark ? "◌" + item : item, .text(item), width: width, id: prefix + item)
        }
    }

    static func rows(page: KeyboardPage, shifted: Bool, showGlobe: Bool, returnLabel: String) -> KeyRows {
        switch page {
        case .letters:
            return shifted
                ? shiftedLetters(showGlobe: showGlobe, returnLabel: returnLabel)
                : letters(showGlobe: showGlobe, returnLabel: returnLabel)
        case .numbers, .symbols:
            return [
                keys(["༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩", "༠"], prefix: "n:"),
                keys(["།", "༎", "༔", "༑", "༏", "༈", "༼", "༽", "༺", "༻"], prefix: "p:"),
                keys(["-", "/", ":", "(", ")", ".", ",", "?", "!"], width: 0.9, prefix: "l:")
                    + [KeySpec("⌫", .backspace, width: 1.9, style: .function)],
                // A symbol row, so every Tibetan page has five rows and keys keep their height.
                keys(["@", "#", "&", "%", "*", "\"", "'", ";", "=", "~"], prefix: "q:"),
                bottomRow(pageKey: KeySpec("ཀཁག", .page(.letters), width: 1.25, style: .function),
                          showGlobe: showGlobe, returnLabel: returnLabel),
            ]
        }
    }

    private static func letters(showGlobe: Bool, returnLabel: String) -> KeyRows {
        [
            keys(["ཨ", "ཙ", "ཚ", "ཛ", "ཝ", "ཧ", "ཞ", "།"], width: 1.25, prefix: "r0:"),
            [KeySpec.char("ཅ"), KeySpec.char("ཆ"), vowel("ེ"), KeySpec.char("ར"), KeySpec.char("ཏ"),
             KeySpec.char("ཡ"), vowel("ུ"), vowel("ི"), vowel("ོ"), KeySpec.char("ཕ")],
            keys(["འ", "ས", "ད", "བ", "ང", "མ", "་", "ག", "ལ"], prefix: "r2:"),
            stackRow,
            bottomRow(pageKey: KeySpec("༡༢༣", .page(.numbers), width: 1.25, style: .function),
                      showGlobe: showGlobe, returnLabel: returnLabel),
        ]
    }

    /// Shift layer (one-shot): Sanskrit letters, marks and ornaments.
    private static func shiftedLetters(showGlobe: Bool, returnLabel: String) -> KeyRows {
        [
            keys(["༄", "༅", "༔", "༑", "༈", "༎", "༼", "༽"], width: 1.25, prefix: "s0:"),
            keys(["ཊ", "ཋ", "ཌ", "ཎ", "ཥ"], prefix: "s1:")
                // KSSA as ཀ + subjoined ཥ: the precomposed U+0F69 is a composition exclusion.
                + [KeySpec("ཀྵ", .text("\u{0F40}\u{0FB5}"), id: "s1:kssa")]
                + keys(["\u{0F71}", "\u{0FBB}", "\u{0FBC}", "\u{0F7E}"], prefix: "s1:"),
            keys(["\u{0F7F}", "\u{0F83}", "\u{0F84}", "\u{0F80}", "\u{0F7B}", "\u{0F7D}", "\u{0F39}", "ཪ", "༌"],
                 prefix: "s2:"),
            stackRow,
            bottomRow(pageKey: KeySpec("༡༢༣", .page(.numbers), width: 1.25, style: .function),
                      showGlobe: showGlobe, returnLabel: returnLabel),
        ]
    }

    private static var stackRow: [KeySpec] {
        [KeySpec("⇧", .shift, width: 1, style: .function)]
            + keys(["ཟ", "ཤ", "ཀ", "ཁ", "པ", "ན"], width: 0.8, prefix: "r3:")
            + [KeySpec("◌ྐ", .subjoin, width: 0.8, style: .function, id: "stack")]
            + keys(["ཐ", "ཇ", "ཉ"], width: 0.8, prefix: "r3:")
            + [KeySpec("⌫", .backspace, width: 1, style: .function)]
    }

    private static func bottomRow(pageKey: KeySpec, showGlobe: Bool, returnLabel: String) -> [KeySpec] {
        var row = [pageKey]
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
            bottomRow(pageKey: KeySpec("༡༢༣", .page(.numbers), width: 1.25, style: .function),
                      showGlobe: showGlobe, returnLabel: returnLabel),
        ]
    }
}
