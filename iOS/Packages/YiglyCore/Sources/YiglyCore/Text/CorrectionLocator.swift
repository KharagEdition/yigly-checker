import Foundation

/// Puts the server's corrections onto the text we sent, by the rules every client shares
/// (`shared/review-fixtures`, run by `ReviewFixtureTests`; ported from the browser extension's
/// `issue.ts` / `offsets.ts`, themselves ports of Desktop's Rust and Android's `ServerOffsets.kt`).
///
/// The backend's `start_index`/`end_index` are UTF-16 offsets into its *own* copy of the text:
/// trimmed (zod `.trim()`) and NFC-normalized (`original` in the response). NFC splits some
/// precomposed letters a keyboard may type, for example Tibetan ཱི (U+0F73) into U+0F71 U+0F72,
/// so every such letter before a fix moves it. `place` therefore:
/// 1. drops unsafe fixes (hidden characters, far too long, removing a list bullet) and fixes
///    that change nothing;
/// 2. maps offsets back cluster by cluster (a fix inside a precomposed letter replaces the
///    whole letter) and undoes the trim;
/// 3. finds each fix at its offset, or the nearest place within `maxDrift` units, drops what
///    is not there, and of overlapping fixes keeps the earlier one.
///
/// All comparisons are exact UTF-16 (Swift's `==` on strings treats NFC and NFD as equal, which
/// would hide exactly the differences this has to handle).
public enum CorrectionLocator {

    /// How far (UTF-16 units) a fix may have drifted from its offset and still be found.
    public static let maxDrift = 40
    /// Longest replacement accepted from the API (UTF-16 units): this many, or 4 × the original.
    public static let maxReplacement = 200

    // MARK: - Placing a check's answer

    /// The corrections of a check placed on `text`, the text that was sent (or, with
    /// `sentFrom`, the part of it sent from that UTF-16 offset). `serverText` is the
    /// response's `original`. The result's offsets are UTF-16 offsets into `text`, in the
    /// server's order, safe to write with `range(of:in:)`.
    public static func place(_ corrections: [GrammarCorrection], serverText: String, in text: String,
                             sentFrom offset: Int = 0) -> [GrammarCorrection] {
        placeIndexed(corrections, serverText: serverText, in: text, sentFrom: offset).map(\.correction)
    }

    /// `place`, with each kept fix's position among the fixes that passed the safety filters
    /// (the fixtures' `id`).
    static func placeIndexed(_ corrections: [GrammarCorrection], serverText: String, in text: String,
                             sentFrom offset: Int = 0) -> [(id: Int, correction: GrammarCorrection)] {
        let units = Array(text.utf16)
        let from = min(max(0, offset), units.count)
        let part = String(decoding: units[from...], as: UTF16.self)
        let safe = corrections.filter(isSafe).enumerated().map { Item(id: $0.offset, correction: $0.element) }
        // Servers that trim send back the trimmed copy; a server that answers on the text as
        // sent (backend fix for API-1) sends it back unchanged, and then there is nothing to undo.
        let untrimmed = same(serverText, part) || (ClusterMap(part)?.nfc.elementsEqual(serverText.utf16) ?? false)
        let onPart = remap(safe, part: untrimmed ? part : trimmed(part), serverText: serverText)
        let lead = untrimmed ? 0 : leadingTrimLength(part)
        // A fix whose offsets would not fit is dropped, never wrapped (offsets come from the server).
        let onText = onPart.compactMap { item -> Item? in
            let start = item.start.addingReportingOverflow(from + lead)
            let end = item.end.addingReportingOverflow(from + lead)
            guard !start.overflow, !end.overflow else { return nil }
            var moved = item
            moved.start = start.partialValue
            moved.end = end.partialValue
            return moved
        }
        return anchor(onText, in: units).map { ($0.id, $0.correction) }
    }

    /// The shared safety filters: the fix changes something, brings in no hidden character
    /// `original` didn't have, isn't far longer, and doesn't remove a list bullet.
    public static func isSafe(_ correction: GrammarCorrection) -> Bool {
        !same(correction.original, correction.replacement)
            && acceptableReplacement(original: correction.original, replacement: correction.replacement)
            && keepsListMarkers(original: correction.original, replacement: correction.replacement)
    }

    /// Model output is untrusted: a fix that fails this is dropped, not cleaned.
    public static func acceptableReplacement(original: String, replacement: String) -> Bool {
        let cap = max(maxReplacement, original.utf16.count * 4)
        guard replacement.utf16.count <= cap else { return false }
        let had = Set(original.unicodeScalars.map(\.value))
        return !replacement.unicodeScalars.contains { isHidden($0.value) && !had.contains($0.value) }
    }

    /// Bullets that a list shows as part of an item's text but that are drawn, not typed.
    static let listMarkers: [UInt16] = [0x2022, 0x25E6, 0x25AA, 0x2023, 0x2043]

    /// False when the fix would remove a list bullet.
    public static func keepsListMarkers(original: String, replacement: String) -> Bool {
        listMarkers.allSatisfy { marker in
            original.utf16.filter { $0 == marker }.count <= replacement.utf16.filter { $0 == marker }.count
        }
    }

    /// Characters that change how text is entered or shown without being visible: C0/C1
    /// controls, bidi controls, zero-width and other format characters, invisible fillers,
    /// variation selectors and tag characters.
    static func isHidden(_ cp: UInt32) -> Bool {
        switch cp {
        case 0...0x1F, 0x7F...0x9F, 0xAD, 0x61C, 0x180E, 0x200B...0x200F, 0x2028...0x202E,
             0x2060...0x206F, 0xFEFF, 0xFFF9...0xFFFB, 0x34F, 0x115F, 0x1160, 0x3164, 0xFFA0,
             0xFE00...0xFE0F, 0xE0000...0xE007F, 0xE0100...0xE01EF:
            return true
        default:
            return false
        }
    }

    /// The API's `error_type` as the apps show it; anything unknown is grammar, as on Android.
    static func issueType(_ value: String) -> String {
        ["spelling", "punctuation", "honorific", "word_choice"].contains(value) ? value : "grammar"
    }

    // MARK: - Finding a placed fix again

    /// Range (UTF-16, in `text`) of a placed correction: at its offsets when `original` is
    /// there, otherwise the nearest place within `maxDrift` units; nil when it is gone.
    /// An empty `original` (an insertion) is found only at its offset.
    public static func range(of correction: GrammarCorrection, in text: String) -> NSRange? {
        let units = Array(text.utf16)
        guard let found = locate(start: correction.startIndex, end: correction.endIndex,
                                 original: Array(correction.original.utf16), in: units) else { return nil }
        return NSRange(location: found.0, length: found.1 - found.0)
    }

    /// Applies every placed correction that can be found; of overlapping ones the earlier
    /// stays. Written last first so earlier ranges stay valid.
    public static func applying(_ corrections: [GrammarCorrection], to text: String) -> String {
        let items = corrections.enumerated().map { Item(id: $0.offset, correction: $0.element) }
        let result = NSMutableString(string: text)
        for item in anchor(items, in: Array(text.utf16)).sorted(by: { $0.start > $1.start }) {
            result.replaceCharacters(in: NSRange(location: item.start, length: item.end - item.start),
                                     with: item.replacement)
        }
        return result as String
    }

    // MARK: - Rules

    /// A correction while it is being placed (offsets change, the id doesn't).
    struct Item {
        let id: Int
        var start: Int
        var end: Int
        var original: String
        var replacement: String
        let base: GrammarCorrection

        init(id: Int, correction: GrammarCorrection) {
            self.id = id
            start = correction.startIndex
            end = correction.endIndex
            original = correction.original
            replacement = correction.replacement
            base = correction
        }

        var correction: GrammarCorrection {
            GrammarCorrection(errorType: CorrectionLocator.issueType(base.errorType), original: original,
                              replacement: replacement, startIndex: start, endIndex: end,
                              explanation: base.explanation, confidence: base.confidence, groupId: base.groupId,
                              options: base.options)
        }
    }

    /// Where `original` really is: at start..<end when it matches, otherwise the nearest
    /// place within `maxDrift`. nil when it is not there.
    static func locate(start s: Int, end e: Int, original: [UInt16], in text: [UInt16]) -> (Int, Int)? {
        guard s >= 0, e >= 0 else { return nil }
        if s <= e, e <= text.count, e - s == original.count, text[s..<e].elementsEqual(original) {
            return (s, e)
        }
        guard !original.isEmpty, s <= text.count + maxDrift else { return nil }
        let lower = max(0, s - maxDrift)
        let upper = min(s + maxDrift, text.count)
        var best: Int?
        var at = lower
        while at <= upper, at + original.count <= text.count {
            if text[at..<(at + original.count)].elementsEqual(original),
               best.map({ abs(at - s) < abs($0 - s) }) ?? true {
                best = at
            }
            at += 1
        }
        return best.map { ($0, $0 + original.count) }
    }

    /// Puts each fix where its `original` is and drops fixes that can't be found or that
    /// overlap an earlier one. Returned in id order.
    static func anchor(_ items: [Item], in text: [UInt16]) -> [Item] {
        let placed = items.compactMap { item -> Item? in
            guard let found = locate(start: item.start, end: item.end, original: Array(item.original.utf16),
                                     in: text) else { return nil }
            var moved = item
            moved.start = found.0
            moved.end = found.1
            return moved
        }.sorted { ($0.start, $0.end) < ($1.start, $1.end) }

        var kept: [Item] = []
        var lastEnd = -1
        var lastStart = -1
        for item in placed {
            let overlaps = item.start < lastEnd || (item.start == lastStart && item.start == item.end)
            if overlaps { continue }
            lastEnd = max(lastEnd, item.end)
            lastStart = item.start
            kept.append(item)
        }
        return kept.sorted { $0.id < $1.id }
    }

    /// Offsets into `serverText` (the NFC copy of `part`) moved onto `part`. Unchanged when
    /// the texts are equal, or when `serverText` isn't `part` normalised (then `anchor` still
    /// places each fix by drift).
    static func remap(_ items: [Item], part: String, serverText: String) -> [Item] {
        guard !items.isEmpty, !serverText.isEmpty, !same(serverText, part),
              let map = ClusterMap(part), map.nfc.elementsEqual(serverText.utf16) else { return items }
        let client = Array(part.utf16)
        return items.map { map.toClient($0, client: client) }
    }

    /// The text cluster by cluster (grapheme clusters), with where each starts in the text
    /// and in its NFC form.
    struct ClusterMap {
        let nfc: [UInt16]
        let clientStarts: [Int]
        let nfcStarts: [Int]

        init?(_ text: String) {
            var nfc: [UInt16] = []
            var clientStarts: [Int] = []
            var nfcStarts: [Int] = []
            var clientAt = 0
            for cluster in text {
                let units = String(cluster)
                clientStarts.append(clientAt)
                nfcStarts.append(nfc.count)
                nfc += Array(units.precomposedStringWithCanonicalMapping.utf16)
                clientAt += units.utf16.count
            }
            clientStarts.append(clientAt)
            nfcStarts.append(nfc.count)
            // Cluster by cluster must give the same as the whole text, or the map would be wrong.
            guard nfc.elementsEqual(text.precomposedStringWithCanonicalMapping.utf16) else { return nil }
            self.nfc = nfc
            self.clientStarts = clientStarts
            self.nfcStarts = nfcStarts
        }

        /// Index of the cluster that holds NFC offset `n` (the last one starting at or before it).
        func cluster(at n: Int) -> Int {
            var lo = 0
            var hi = nfcStarts.count - 1
            while lo < hi {
                let mid = (lo + hi + 1) / 2
                if nfcStarts[mid] <= n { lo = mid } else { hi = mid - 1 }
            }
            return lo
        }

        func toClient(_ item: Item, client: [UInt16]) -> Item {
            let s = item.start
            let e = item.end
            guard s >= 0, e >= s, e <= nfc.count, nfc[s..<e].elementsEqual(item.original.utf16) else { return item }
            // Widen to whole clusters, so a fix inside a precomposed letter replaces the whole letter.
            let first = cluster(at: s)
            let nfcStart = nfcStarts[first]
            let last = e == s ? first : cluster(at: e - 1)
            let nfcEnd = e == s && e == nfcStart ? nfcStart : nfcStarts[last + 1]
            let start = clientStarts[first]
            let end = nfcEnd == nfcStart ? start : clientStarts[last + 1]
            var moved = item
            moved.start = start
            moved.end = end
            moved.original = String(decoding: client[start..<end], as: UTF16.self)
            moved.replacement = String(decoding: nfc[nfcStart..<s], as: UTF16.self) + item.replacement
                + String(decoding: nfc[e..<nfcEnd], as: UTF16.self)
            return moved
        }
    }

    /// Exact UTF-16 equality (JavaScript `===`), not Swift's canonical equivalence.
    static func same(_ a: String, _ b: String) -> Bool { a.utf16.elementsEqual(b.utf16) }

    // MARK: - The server's trim (zod `.trim()`, i.e. JavaScript `String.prototype.trim`)

    /// `text` without the whitespace and line terminators JavaScript's `trim` removes.
    static func trimmed(_ text: String) -> String {
        var scalars = Substring(text).unicodeScalars[...]
        while let first = scalars.first, isJSWhitespace(first) { scalars = scalars.dropFirst() }
        while let last = scalars.last, isJSWhitespace(last) { scalars = scalars.dropLast() }
        return String(scalars)
    }

    /// UTF-16 length of the leading whitespace JavaScript's `String.prototype.trim` removes.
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
