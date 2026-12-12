import Foundation

/// Tibetan script rules the keyboard needs while typing.
///
/// Sources: Unicode core spec §13.4 (Tibetan) and the Windows "Tibetan (PRC) -
/// Updated" layout's stack dead key (CLDR keyboards/windows/
/// bo-t-k0-windows-extended.xml, Unicode License V3).
public enum TibetanScript {
    /// Intersyllabic tsheg U+0F0B.
    public static let tsheg = "\u{0F0B}"
    /// Shad U+0F0D.
    public static let shad = "\u{0F0D}"

    /// The text has Tibetan script (U+0F00–U+0FFF). The app shows such text one step larger
    /// with more line height, as the design asks for Tibetan (stacks are tall).
    public static func contains(_ text: String) -> Bool {
        text.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) }
    }

    /// Head consonants U+0F40–U+0F6C.
    public static func isConsonant(_ scalar: Unicode.Scalar) -> Bool {
        (0x0F40...0x0F6C).contains(scalar.value)
    }

    /// Subjoined (stacked) consonants U+0F90–U+0FBC.
    public static func isSubjoined(_ scalar: Unicode.Scalar) -> Bool {
        (0x0F90...0x0FBC).contains(scalar.value)
    }

    /// Anything that belongs inside a syllable: consonants, subjoined letters,
    /// vowel signs and syllable marks (U+0F71–U+0F87, U+0F39).
    public static func isSyllablePart(_ scalar: Unicode.Scalar) -> Bool {
        isConsonant(scalar) || isSubjoined(scalar)
            || (0x0F71...0x0F87).contains(scalar.value) || scalar.value == 0x0F39
    }

    /// The form the Stack key produces for `key`, or nil if the key has none.
    ///
    /// Consonants: base + 0x50, except འ → U+0F71 (a-chung), ཝ → U+0FAD
    /// (wa-zur) and fixed-form ཪ → U+0FBC. Vowel keys give their variants as in
    /// the PRC layout: ི → U+0F80, ེ → U+0F7B, ོ → U+0F7D, ུ → U+0FAD.
    public static func subjoined(_ key: String) -> String? {
        let scalars = Array(key.unicodeScalars)
        guard scalars.count == 1, let scalar = scalars.first else { return nil }
        let value: UInt32
        switch scalar.value {
        case 0x0F60: value = 0x0F71
        case 0x0F5D: value = 0x0FAD
        case 0x0F6A: value = 0x0FBC
        case 0x0F72: value = 0x0F80
        case 0x0F7A: value = 0x0F7B
        case 0x0F7C: value = 0x0F7D
        case 0x0F74: value = 0x0FAD
        // Precomposed letters (GHA, DDHA, DHA, BHA, DZHA, KSSA) are composition
        // exclusions; they have no subjoined counterpart we may emit.
        case 0x0F43, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69:
            return nil
        case 0x0F40...0x0F6C:
            value = scalar.value + 0x50
        default:
            return nil
        }
        return Unicode.Scalar(value).map { String(Character($0)) }
    }

    /// Halanta U+0F84: the stack key. The next consonant takes its place, subjoined.
    public static let halanta = "\u{0F84}"

    /// The text before a ྄ that waits for the letter to stack, or nil when there is none. Compared
    /// as scalars: to Swift, ས྄ is one character and does not end with ྄.
    public static func beforePendingStack(_ textBeforeCursor: String) -> String? {
        var scalars = textBeforeCursor.unicodeScalars
        guard scalars.last?.value == 0x0F84 else { return nil }
        scalars.removeLast()
        let rest = String(scalars)
        return canStack(after: rest) ? rest : nil
    }

    /// Stacking only makes sense under a consonant or another subjoined letter;
    /// anywhere else ྄ stays as it was typed.
    public static func canStack(after textBeforeCursor: String) -> Bool {
        guard let last = textBeforeCursor.unicodeScalars.last else { return false }
        return isConsonant(last) || isSubjoined(last)
    }

    /// True when the cursor is right after a syllable, so the space key should
    /// type a tsheg rather than a real space.
    public static func isAfterSyllable(_ textBeforeCursor: String) -> Bool {
        guard let last = textBeforeCursor.unicodeScalars.last else { return false }
        return isSyllablePart(last)
    }

    /// What to insert for a shad given the text before the cursor, following
    /// Tibetan orthography: after ང a tsheg is kept (ང་།); after any other
    /// syllable a pending tsheg is dropped (ཀ། not ཀ་།).
    /// Returns the number of characters to delete first, and the text to insert.
    public static func shadInsertion(after textBeforeCursor: String) -> (deleteBackward: Int, insert: String) {
        let scalars = Array(textBeforeCursor.unicodeScalars)
        guard let last = scalars.last else { return (0, shad) }
        if last.value == 0x0F44 {                      // ང + ། → ང་།
            return (0, tsheg + shad)
        }
        if last.value == 0x0F0B, scalars.count >= 2 {  // syllable + ་ + ། → syllable + །
            return scalars[scalars.count - 2].value == 0x0F44 ? (0, shad) : (1, shad)
        }
        return (0, shad)
    }
}
