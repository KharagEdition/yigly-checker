import Foundation

/// A few English rules of our own, run on this device: layer 2 of the iOS keyboard's English checking
/// (decided 2026-12-04). Harper needs 160–290 MB and the keyboard gets about 30–70 MB, so the keyboard
/// runs these cheap rules instead, offline, in the same JavaScriptCore bundle and the same JS context
/// as the Tibetan rules (`YiglyRules.englishRules`, shared/basic-check/english-rules.ts; contract
/// shared/rule-fixtures/english-rules.json). The other apps keep Harper and never call it.
///
/// The rules: a repeated word ("the the"), a/an (an hour, a university), a capital letter after
/// . ! ? and a capital "I", and spacing (a double space, a space before , . ! ? ;, a missing space
/// after a comma or full stop between words). Each fix is a sure fix: "Accept all" applies it, so the
/// rules fire only when certain and leave Tibetan, links, addresses, handles, code, numbers,
/// abbreviations and text that does not look English alone.
///
/// In the instant answer (`InstantAnswer.merge`) a Tibetan fix or the server's Harper fix on the same
/// span wins over one of these, and a spelling alert on one of these spans is dropped. The text never
/// leaves the device and nothing is stored or logged.
public final class EnglishRules: @unchecked Sendable {
    /// The bundle's function.
    public static let function = "englishRules"
    /// Longest text read (UTF-16 units): the bundle's own limit too.
    public static let maxChars = 5000

    /// What the bundle answers: the text and the fixes, offsets in its UTF-16 units.
    struct Answer: Decodable {
        let original: String
        let corrections: [GrammarCorrection]
    }

    private let rules: TibetanRules

    /// - Parameter rules: the Tibetan rules, whose engine (one JS context, one queue) this shares.
    public init(sharing rules: TibetanRules) {
        self.rules = rules
    }

    /// The sure English fixes of `text`, offsets in UTF-16 units of `text`; [] when there are none,
    /// the text is not worth reading or the engine failed. Without `includeUnfinished` the word still
    /// being typed (the last one, when the text does not end with a space) is not read at all, so no
    /// fix depends on it ("a un" may become "a unicorn").
    public func fixes(_ text: String, includeUnfinished: Bool) async -> [GrammarCorrection] {
        let read = includeUnfinished ? text : Self.finishedPart(of: text)
        guard Self.worthChecking(read), let json = await rules.call(Self.function, read) else { return [] }
        return Self.decode(json, for: read)
    }

    /// The fixes of a bundle answer for `text`: none when it is for other text; a fix whose
    /// `original` is not exactly its span, or that fails the shared safety filters, is dropped.
    static func decode(_ json: String, for text: String) -> [GrammarCorrection] {
        guard let answer = try? JSONDecoder().decode(Answer.self, from: Data(json.utf8)),
              answer.original == text else { return [] }
        let units = Array(text.utf16)
        return answer.corrections.filter { c in
            c.startIndex >= 0 && c.startIndex <= c.endIndex && c.endIndex <= units.count
                && String(decoding: units[c.startIndex..<c.endIndex], as: UTF16.self) == c.original
                && c.options == nil && CorrectionLocator.isSafe(c)
        }
    }

    /// Text these rules could say something about: not too long, with a Latin letter.
    public static func worthChecking(_ text: String) -> Bool {
        text.utf16.count <= maxChars && text.utf16.contains { (0x41...0x5A).contains($0) || (0x61...0x7A).contains($0) }
    }

    /// `text` without its last word when that word is still being typed (no space after it).
    static func finishedPart(of text: String) -> String {
        let units = Array(text.utf16)
        var end = units.count
        while end > 0, !isSpace(units[end - 1]) { end -= 1 }
        return String(decoding: units[..<end], as: UTF16.self)
    }

    private static func isSpace(_ u: UInt16) -> Bool {
        u == 0x20 || u == 0x09 || u == 0x0A || u == 0x0D || u == 0xA0 || u == 0x3000
    }
}
