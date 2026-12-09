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

    static let tibetan: [String: [String]] = [
        // Retroflex and Sanskrit letters on their plain counterparts.
        "\u{0F40}": ["\u{0F40}\u{0FB5}"],                                   // ཀ: ཀྵ KSSA
        "\u{0F42}": ["\u{0F42}\u{0FB7}"],                                   // ག: གྷ GHA
        "\u{0F4F}": ["\u{0F4A}"],                                           // ཏ: ཊ TTA
        "\u{0F50}": ["\u{0F4B}"],                                           // ཐ: ཋ TTHA
        "\u{0F51}": ["\u{0F4C}", "\u{0F51}\u{0FB7}", "\u{0F4C}\u{0FB7}"],   // ད: ཌ DDA, དྷ DHA, ཌྷ DDHA
        "\u{0F53}": ["\u{0F4E}"],                                           // ན: ཎ NNA
        "\u{0F56}": ["\u{0F56}\u{0FB7}"],                                   // བ: བྷ BHA
        "\u{0F5B}": ["\u{0F5B}\u{0FB7}"],                                   // ཛ: ཛྷ DZHA
        "\u{0F64}": ["\u{0F65}"],                                           // ཤ: ཥ SSA
        "\u{0F67}": ["\u{0F7F}"],                                           // ཧ: ཿ visarga
        "\u{0F58}": ["\u{0F7E}", "\u{0F83}", "\u{0F82}"],                   // མ: ཾ anusvara, ྃ sna ldan, ྂ nada
        "\u{0F62}": ["\u{0F6A}", "\u{0F62}\u{0F80}", "\u{0F62}\u{0F71}\u{0F80}"],  // ར: ཪ fixed-form, vocalic r, rr
        "\u{0F63}": ["\u{0F63}\u{0F80}", "\u{0F63}\u{0F71}\u{0F80}"],      // ལ: vocalic l, ll
        "\u{0F68}": ["\u{0F00}"],                                           // ཨ: ༀ om
        "\u{0F60}": ["\u{0F71}"],                                           // འ: ཱ a-chung
        // Long and Sanskrit vowels on their short forms.
        "\u{0F72}": ["\u{0F71}\u{0F72}", "\u{0F80}", "\u{0F71}\u{0F80}"],  // ི: ཱི, ྀ, ཱྀ
        "\u{0F74}": ["\u{0F71}\u{0F74}"],                                   // ུ: ཱུ
        "\u{0F7A}": ["\u{0F7B}"],                                           // ེ: ཻ
        "\u{0F7C}": ["\u{0F7D}"],                                           // ོ: ཽ
        // Punctuation: tsheg and shad variants, head marks.
        "\u{0F0B}": ["\u{0F0C}", "\u{0F14}", "\u{0F84}"],                   // ་: ༌ non-breaking, ༔ gter tsheg, ྄ halanta
        "\u{0F0D}": ["\u{0F0E}", "\u{0F11}", "\u{0F0F}", "\u{0F10}", "\u{0F08}", "\u{0F04}", "\u{0F05}"],
    ]
}
