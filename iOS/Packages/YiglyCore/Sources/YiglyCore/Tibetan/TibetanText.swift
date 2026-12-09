import Foundation

/// Normalization and context parsing for Tibetan suggestions. Same rules as
/// the model build (tools/tibetan-lm/ylm/tibetan.py), so live input and
/// training text look alike.
public enum TibetanText {

    /// Discouraged or deprecated code points and their recommended spellings
    /// (Unicode core spec §13.4).
    private static let replacements: [Unicode.Scalar: [Unicode.Scalar]] = [
        "\u{0F0C}": ["\u{0F0B}"],
        "\u{0F73}": ["\u{0F71}", "\u{0F72}"],
        "\u{0F75}": ["\u{0F71}", "\u{0F74}"],
        "\u{0F81}": ["\u{0F71}", "\u{0F80}"],
        "\u{0F77}": ["\u{0FB2}", "\u{0F71}", "\u{0F80}"],
        "\u{0F79}": ["\u{0FB3}", "\u{0F71}", "\u{0F80}"],
    ]

    /// NFC plus the replacements above.
    public static func normalize(_ text: String) -> String {
        var scalars = String.UnicodeScalarView()
        var changed = false
        for scalar in text.unicodeScalars {
            if let replacement = replacements[scalar] {
                scalars.append(contentsOf: replacement)
                changed = true
            } else {
                scalars.append(scalar)
            }
        }
        return (changed ? String(scalars) : text).precomposedStringWithCanonicalMapping
    }

    /// Letters that make up a syllable: consonants, subjoined letters, vowel
    /// signs and in-syllable marks.
    public static func isSyllableScalar(_ s: Unicode.Scalar) -> Bool {
        switch s.value {
        case 0x0F40...0x0F6C, 0x0F71...0x0F84, 0x0F86, 0x0F87, 0x0F90...0x0FBC, 0x0F35, 0x0F37, 0x0F39:
            return true
        default:
            return false
        }
    }

    /// The syllable letters right before the cursor, exactly as typed
    /// (what has to be deleted to replace that syllable).
    public static func trailingSyllable(_ text: String) -> String {
        var scalars: [Unicode.Scalar] = []
        for scalar in text.unicodeScalars.reversed() {
            guard isSyllableScalar(scalar) else { break }
            scalars.append(scalar)
        }
        return String(String.UnicodeScalarView(scalars.reversed()))
    }

    /// Prefix test on Unicode scalars. `String.hasPrefix` compares whole
    /// grapheme clusters, so it says "བྱ" does not start with "བ".
    public static func hasPrefix(_ text: String, _ prefix: String) -> Bool {
        text.unicodeScalars.starts(with: prefix.unicodeScalars)
    }

    static func isSeparator(_ s: Unicode.Scalar) -> Bool {
        s == "\u{0F0B}" || s == "\u{0F0C}" || s == " " || s == "\t"
    }

    /// The syllables of the current context run before the cursor, and the
    /// partial syllable being typed. A run ends at a shad, digit, Latin text
    /// or newline; inside it, syllables are separated by tsheg or space.
    public static func context(before text: String, maxHistory: Int = 3) -> (history: [String], current: String) {
        // Walk back to the start of the run, but no further than a few syllables need.
        var run: [Unicode.Scalar] = []
        for scalar in text.unicodeScalars.reversed() {
            guard isSyllableScalar(scalar) || isSeparator(scalar), run.count < 24 * (maxHistory + 1) else { break }
            run.append(scalar)
        }
        run.reverse()
        var pieces: [String] = []
        var piece = String.UnicodeScalarView()
        for scalar in run {
            if isSeparator(scalar) {
                pieces.append(String(piece))
                piece = String.UnicodeScalarView()
            } else {
                piece.append(scalar)
            }
        }
        let history = pieces.filter { !$0.isEmpty }.suffix(maxHistory).map(normalize)
        return (Array(history), normalize(String(piece)))
    }
}

extension TypingContext {
    /// Context for Tibetan: `currentWord` is the syllable being typed and
    /// `previousWords` the up to three syllables before it in the same run.
    public static func tibetan(textBeforeCursor: String) -> TypingContext {
        let parsed = TibetanText.context(before: textBeforeCursor)
        return TypingContext(currentWord: parsed.current, previousWords: parsed.history)
    }
}
