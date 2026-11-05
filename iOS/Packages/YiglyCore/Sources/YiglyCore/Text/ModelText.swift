import Foundation

/// Model output (corrections, rewrites, translations) is untrusted text that the keyboard
/// types into someone else's app. Before it is shown or inserted:
///
/// - newlines become spaces unless the user's own text had them: a custom keyboard's
///   Return *is* `insertText("\n")`, so a newline in a chat app's field can press Send;
/// - control characters (other than tab and allowed newlines), bidi overrides and
///   isolates, and invisible zero-width characters are removed, so nothing hidden or
///   reordered is inserted (ZWJ/ZWNJ stay: emoji and some scripts need them);
/// - the text is cut to `maxLength` characters.
public enum ModelText {
    /// Bidi embeddings/overrides, isolates and directional marks.
    static let bidiControls: Set<UInt32> = [0x061C, 0x200E, 0x200F,
                                            0x202A, 0x202B, 0x202C, 0x202D, 0x202E,
                                            0x2066, 0x2067, 0x2068, 0x2069]
    /// Zero-width space, word joiner, invisible operators, BOM.
    static let invisibles: Set<UInt32> = [0x200B, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0xFEFF]
    /// CR, NEL, line and paragraph separators: treated like "\n".
    static let lineBreaks: Set<UInt32> = [0x0A, 0x0D, 0x85, 0x2028, 0x2029]

    public static func clean(_ text: String, allowNewlines: Bool, maxLength: Int) -> String {
        var scalars = String.UnicodeScalarView()
        var previousWasCR = false
        for scalar in text.unicodeScalars {
            let value = scalar.value
            defer { previousWasCR = value == 0x0D }
            if lineBreaks.contains(value) {
                if value == 0x0A && previousWasCR { continue }  // CRLF counts once
                scalars.append(allowNewlines ? "\n" : " ")
                continue
            }
            if bidiControls.contains(value) || invisibles.contains(value) { continue }
            if scalar.properties.generalCategory == .control && value != 0x09 { continue }
            scalars.append(scalar)
        }
        return String(String(scalars).prefix(max(0, maxLength)))
    }

    /// Cleans `output` for a place where it replaces `source`: newlines only if the
    /// source had them, and at most four times its length (1000 characters at least).
    public static func clean(_ output: String, replacing source: String) -> String {
        clean(output, allowNewlines: source.unicodeScalars.contains { lineBreaks.contains($0.value) },
              maxLength: max(4 * source.count, 1000))
    }
}

public extension GrammarCorrection {
    /// The same correction with its replacement cleaned for `original`'s place (`ModelText`).
    var cleaned: GrammarCorrection {
        GrammarCorrection(errorType: errorType, original: original,
                          replacement: ModelText.clean(replacement, replacing: original),
                          startIndex: startIndex, endIndex: endIndex,
                          explanation: ModelText.clean(explanation, allowNewlines: true, maxLength: 2000),
                          confidence: confidence)
    }
}
