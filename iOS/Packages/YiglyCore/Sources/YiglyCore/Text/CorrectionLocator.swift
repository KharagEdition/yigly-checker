import Foundation

/// Finds where a server correction belongs in the text we sent.
///
/// The backend's `start_index`/`end_index` are UTF-16 offsets into its *own*
/// copy of the text: trimmed (zod `.trim()`), NFC-normalized and stripped of
/// control characters (backend/src/utils/text-sanitizer.ts). So we use the
/// offset only as a hint and anchor on the `original` substring nearest to it.
/// Search is canonical-equivalence aware (no `.literal`), so NFC vs NFD
/// spellings of the same Tibetan stack still match.
public enum CorrectionLocator {

    /// Range (UTF-16, in `text`) of the span the correction replaces, or nil if
    /// `original` can't be found. An empty `original` is an insertion: a
    /// zero-length range at the hinted position.
    public static func range(of correction: GrammarCorrection, in text: String) -> NSRange? {
        let ns = text as NSString
        let hint = min(ns.length, max(0, correction.startIndex + leadingTrimLength(text)))

        guard !correction.original.isEmpty else {
            return NSRange(location: hint, length: 0)
        }

        var best: NSRange?
        var searchRange = NSRange(location: 0, length: ns.length)
        while searchRange.length > 0 {
            let found = ns.range(of: correction.original, options: [], range: searchRange)
            if found.location == NSNotFound { break }
            if best == nil || abs(found.location - hint) < abs(best!.location - hint) {
                best = found
            }
            let next = found.location + max(found.length, 1)
            searchRange = NSRange(location: next, length: ns.length - next)
        }
        return best
    }

    /// Applies every correction that can be located, last first so earlier
    /// ranges stay valid. Overlapping corrections after the first are skipped.
    public static func applying(_ corrections: [GrammarCorrection], to text: String) -> String {
        let located = corrections
            .compactMap { c in range(of: c, in: text).map { (range: $0, replacement: c.replacement) } }
            .sorted { $0.range.location > $1.range.location }

        let result = NSMutableString(string: text)
        var lowestStart = Int.max
        for item in located where NSMaxRange(item.range) <= lowestStart {
            result.replaceCharacters(in: item.range, with: item.replacement)
            lowestStart = item.range.location
        }
        return result as String
    }

    /// UTF-16 length of the leading whitespace JavaScript's `String.prototype.trim`
    /// removes (whitespace and line terminators).
    static func leadingTrimLength(_ text: String) -> Int {
        var count = 0
        for scalar in text.unicodeScalars {
            guard isJSWhitespace(scalar) else { break }
            count += scalar.utf16.count
        }
        return count
    }

    private static func isJSWhitespace(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.value {
        case 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A,
             0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
            return true
        default:
            return false
        }
    }
}
