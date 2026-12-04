import Foundation

/// The text Review's fixes apply to, kept up to date as fixes are accepted one by one.
///
/// A check's corrections are placed on the text that was checked. Accepting one changes that
/// text, so "Accept all" afterwards must work on the text *with* the accepted fix, and the fixes
/// after it have moved by the accepted fix's change in length. Before this type the keyboard kept
/// only the checked text, so "Accept one, then Accept all" rebuilt the field from the old text,
/// found the field no longer matched it, and always failed with "That text changed" (audit KBD-2).
public struct ReviewFixes: Equatable, Sendable {
    /// The text the remaining fixes apply to: the checked text plus every accepted fix.
    public private(set) var text: String
    /// How far (UTF-16 units) accepted fixes before a correction moved it, by correction id.
    private var shifts: [String: Int] = [:]

    public init(text: String) {
        self.text = text
    }

    /// `correction` with its offsets moved past the fixes accepted before it.
    public func placed(_ correction: GrammarCorrection) -> GrammarCorrection {
        guard let shift = shifts[correction.id], shift != 0 else { return correction }
        return GrammarCorrection(errorType: correction.errorType, original: correction.original,
                                 replacement: correction.replacement,
                                 startIndex: correction.startIndex + shift, endIndex: correction.endIndex + shift,
                                 explanation: correction.explanation, confidence: correction.confidence,
                                 groupId: correction.groupId, options: correction.options)
    }

    /// The text with every one of `remaining` applied ("Accept all").
    public func applyingAll(_ remaining: [GrammarCorrection]) -> String {
        CorrectionLocator.applying(remaining.map(placed), to: text)
    }

    /// Writes one fix into `doc` ("Accept"). On success the text becomes the field's text after
    /// the write, and the fixes in `others` that come after it move by the change in length.
    /// False, changing nothing here, when the fix can't be found or written (the text changed).
    /// `option` writes that word instead of the fix's `replacement` (a spelling alert's other options).
    @MainActor
    public mutating func accept(_ correction: GrammarCorrection, as option: String? = nil,
                                others: [GrammarCorrection], in doc: TextDocument) -> Bool {
        let replacement = option ?? correction.replacement
        let before = DocumentEditor.snapshot(of: doc).text
        let ns = before as NSString
        guard let range = CorrectionLocator.range(of: placed(correction), in: before),
              DocumentEditor.replace(range, expected: ns.substring(with: range),
                                     with: replacement, in: doc) else { return false }
        let delta = (replacement as NSString).length - range.length
        for other in others where other.id != correction.id {
            guard let at = CorrectionLocator.range(of: placed(other), in: before),
                  at.location >= NSMaxRange(range) else { continue }
            shifts[other.id, default: 0] += delta
        }
        text = ns.replacingCharacters(in: range, with: replacement)
        return true
    }
}
