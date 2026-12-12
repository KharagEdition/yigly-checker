import Foundation

/// Extra characters a key offers when it is held down.
///
/// English follows the usual phone-keyboard set (accented Latin letters and
/// punctuation variants). Tibetan puts each Sanskrit letter or mark on the key
/// it is related to, using only the Unicode character names and decompositions
/// (Unicode core spec §13.4; the Shift layer of the CLDR "Tibetan (PRC) -
/// Updated" layout has the same characters). Aspirated Sanskrit letters (GHA,
/// DHA…) are typed decomposed, because the precomposed forms are composition
/// exclusions. Wylie mode has no alternates: its Latin keys spell EWTS.
public enum LongPressAlternates {
    public enum Layout: Sendable { case english, tibetan }

    /// Alternates for the key that types `key`, in display order (the base
    /// character itself is not included). `uppercase` gives the capitals, for
    /// English with Shift on; an alternate without a single-letter capital (ß)
    /// is dropped then.
    public static func alternates(for key: String, layout: Layout, uppercase: Bool = false) -> [String] {
        switch layout {
        case .tibetan:
            return tibetan[key] ?? []
        case .english:
            let base = english[key.lowercased()] ?? []
            guard uppercase else { return base }
            var seen = Set<String>()
            return base.compactMap { alternate in
                let upper = alternate.uppercased()
                guard upper.count == 1, seen.insert(upper).inserted else { return nil }
                return upper
            }
        }
    }

    /// What to print on a key or cell for `text`: combining marks sit on a
    /// dotted circle (◌) so they are visible on their own.
    public static func label(for text: String) -> String {
        guard let first = text.unicodeScalars.first else { return text }
        switch first.properties.generalCategory {
        case .nonspacingMark, .spacingMark, .enclosingMark: return "◌" + text
        default: return text
        }
    }

    static let english: [String: [String]] = [
        "a": ["à", "á", "â", "ä", "æ", "ã", "å", "ā"],
        "c": ["ç", "ć", "č"],
        "e": ["è", "é", "ê", "ë", "ē", "ė", "ę"],
        "i": ["î", "ï", "í", "ī", "į", "ì"],
        "l": ["ł"],
        "n": ["ñ", "ń"],
        "o": ["ô", "ö", "ò", "ó", "œ", "ø", "ō", "õ"],
        "s": ["ß", "ś", "š"],
        "u": ["û", "ü", "ù", "ú", "ū"],
        "y": ["ÿ"],
        "z": ["ž", "ź", "ż"],
        "0": ["°"],
        "-": ["–", "—", "•"],
        "/": ["\\"],
        "$": ["€", "£", "¥", "₹", "¢", "₩"],
        "&": ["§"],
        "\"": ["“", "”", "„", "«", "»"],
        ".": ["…"],
        "?": ["¿"],
        "!": ["¡"],
        "'": ["’", "‘", "`"],
        "%": ["‰"],
    ]

    /// The lists of the Monlam keyboard, then the few characters its pages leave out, each on the
    /// key it is related to. Digits offer their Latin digit. Same as Android.
    static let tibetan: [String: [String]] = [
        "ར": ["\u{0FBC}", "\u{0F6C}"],                             // fixed-form subjoined ra, RRA
        "ད": ["\u{0F51}\u{0FB7}"],                                 // DHA
        "ག": ["\u{0F42}\u{0FB7}"],                                 // GHA
        "ཀ": ["\u{0F40}\u{0FB5}", "\u{0F6B}"],                       // KSSA, KKA
        "ཛ": ["\u{0F5B}\u{0FB7}"],                                 // DZHA
        "བ": ["\u{0F56}\u{0FB7}"],                                 // BHA
        "ཌ": ["\u{0F4C}\u{0FB7}"],                                 // DDHA
        "་": ["\u{0F0C}", "\u{0FD2}"],                             // non-breaking tsheg, nyis tsheg
        "\u{0F7E}": ["\u{0F83}", "\u{0F82}", "\u{0F86}", "\u{0F87}", "\u{0F88}", "\u{0F89}", "\u{0F8A}", "\u{0F85}", "\u{0F8B}"],
        "།": ["༎", "༏", "༐", "༑", "༒", "༓", "༔"],
        "༄": ["༅", "༆", "\u{0FD3}", "\u{0FD4}", "༇", "\u{0FD1}", "༈", "༁", "༂", "༃"],
        "༼": ["(", "༺"],
        "༽": [")", "༻"],
        "༕": ["༖", "༗", "\u{0F18}", "\u{0F19}", "\u{0F3E}", "\u{0F3F}"],
        "࿂": ["\u{0FC0}", "\u{0FC1}", "\u{0FC3}", "\u{0FC4}", "\u{0FC5}", "\u{0FC6}", "\u{0FC7}", "\u{0FC8}"],
        "༜": ["༛", "༚", "༟", "\u{0FCE}", "༝", "༞", "\u{0FCF}"],
        "༴": ["\u{0F35}", "\u{0F37}", "\u{0FBE}", "༶", "༸"],
        "”": ["\"", "“", "„", "«", "»"],
        "-": ["–", "—", "•"],
        "/": ["\\"],
        "$": ["€", "£", "¥", "₩", "₽", "¢", "₹"],
        "༡": ["1"], "༢": ["2"], "༣": ["3"], "༤": ["4"], "༥": ["5"],
        "༦": ["6"], "༧": ["7"], "༨": ["8"], "༩": ["9"], "༠": ["0"],
        // Not on Monlam's pages.
        "ཨ": ["ༀ"],                                          // om
        "འ": ["\u{0F71}"],                                     // a-chung sign
        "ལ": ["\u{0F63}\u{0F80}", "\u{0F63}\u{0F71}\u{0F80}"],          // vocalic l, ll
        "\u{0F72}": ["\u{0F71}\u{0F72}", "\u{0F71}\u{0F80}"],           // ii, long reversed i
        "\u{0F74}": ["\u{0F71}\u{0F74}"],                          // uu
        "\u{0F84}": ["\u{0F39}"],                                // tsa -phru
        "\u{0FB1}": ["\u{0FBB}"],                                // fixed-form subjoined ya
        "\u{0FB2}": ["\u{0F6A}", "\u{0F62}\u{0F80}", "\u{0F62}\u{0F71}\u{0F80}"], // fixed-form ra, vocalic r, rr
    ]

    /// Tibetan strips show the key's own character too, under the finger when the strip opens, as
    /// Monlam's do: holding a key and letting go types that key. English strips only show the others.
    public static func showsBase(_ layout: Layout) -> Bool { layout == .tibetan }
}
