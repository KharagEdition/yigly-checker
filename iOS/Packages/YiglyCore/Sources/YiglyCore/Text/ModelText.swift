import Foundation

/// Model output (corrections, rewrites, translations) is untrusted text that the keyboard
/// types into someone else's app. Before it is shown or inserted:
///
/// - newlines become spaces unless the user's own text had them: a custom keyboard's
///   Return *is* `insertText("\n")`, so a newline in a chat app's field can press Send;
/// - control characters (other than tab and allowed newlines) and format characters
///   (bidi overrides and isolates, zero-width and tag characters, soft hyphen) are
///   removed, so nothing hidden or reordered is inserted. ZWJ/ZWNJ stay (emoji and some
///   scripts need them), and so do the tags of a subdivision flag (🏴 + tag characters);
/// - the text is cut to `maxLength` characters.
public enum ModelText {
    /// Format characters that are kept: ZWNJ and ZWJ.
    static let joiners: Set<UInt32> = [0x200C, 0x200D]
    static let blackFlag: UInt32 = 0x1F3F4
    static let tags: ClosedRange<UInt32> = 0xE0020...0xE007F
    static let cancelTag: UInt32 = 0xE007F
    /// CR, NEL, line and paragraph separators: treated like "\n".
    static let lineBreaks: Set<UInt32> = [0x0A, 0x0D, 0x85, 0x2028, 0x2029]

    public static func clean(_ text: String, allowNewlines: Bool, maxLength: Int) -> String {
        var scalars = String.UnicodeScalarView()
        var previousWasCR = false
        var inFlag = false  // after 🏴, until its tag sequence ends
        for scalar in text.unicodeScalars {
            let value = scalar.value
            defer { previousWasCR = value == 0x0D }
            if lineBreaks.contains(value) {
                inFlag = false
                if value == 0x0A && previousWasCR { continue }  // CRLF counts once
                scalars.append(allowNewlines ? "\n" : " ")
                continue
            }
            if tags.contains(value) {
                if inFlag { scalars.append(scalar) }
                if value == cancelTag { inFlag = false }
                continue
            }
            inFlag = value == blackFlag
            switch scalar.properties.generalCategory {
            case .control where value != 0x09: continue
            case .format where !joiners.contains(value): continue
            default: scalars.append(scalar)
            }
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
                          confidence: confidence, groupId: groupId, options: options)
    }
}
