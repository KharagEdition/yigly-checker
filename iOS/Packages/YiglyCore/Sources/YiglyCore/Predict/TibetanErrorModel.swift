import Foundation

/// How a typed Tibetan syllable may differ from the one the user meant: the
/// channel half of the noisy-channel corrector. Each edit has a cost in nats
/// (−ln probability); `neighbours` lists the strings one or two cheap edits away.
///
/// Error sources covered:
/// - key proximity on our standard layout (`TibetanKeyGrid`),
/// - stacking: a letter typed full-size instead of subjoined, or the reverse
///   (forgot or misused the Stack key),
/// - sound-alikes: silent prefix/superscript/second-suffix letters, letters
///   pronounced alike in Central Tibetan, ya/ra/la-subscript stacks that merge
///   with plain letters (ཀྱ~ཅ, གྲ~ད, ཟླ~ད ...),
/// - visually similar letters, inner swaps and random insert/delete — the
///   synthetic corruptions of TiSpell (Lyric0620/TiSpell, MIT),
/// - a missing tsheg (two syllables run together) — handled by the engine.
public struct TibetanErrorModel: Sendable {
    public struct Costs: Sendable {
        public var proximity: Float = 3.0
        public var stacking: Float = 2.5
        public var soundAlike: Float = 3.0
        public var lookAlike: Float = 3.5
        public var silentInsertOrDelete: Float = 3.0
        public var doubleTap: Float = 2.5
        public var swap: Float = 3.0
        public var otherSubstitution: Float = 6.0
        public var otherInsertOrDelete: Float = 5.5
        public var missingTsheg: Float = 2.5
        public init() {}
    }

    public var costs = Costs()
    public init(costs: Costs = Costs()) { self.costs = costs }

    typealias Scalars = [Unicode.Scalar]

    static let consonants: Scalars = (0x0F40...0x0F6A).compactMap(Unicode.Scalar.init)
        .filter { ![0x0F43, 0x0F48, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69].contains($0.value) }
    static let subjoinedLetters: Scalars = consonants.compactMap { Unicode.Scalar($0.value + 0x50) }
    static let vowelSigns: Scalars = ["\u{0F72}", "\u{0F74}", "\u{0F7A}", "\u{0F7C}"]
    static let alphabet: Scalars = consonants + subjoinedLetters + vowelSigns

    /// Letters that are written but not pronounced in some position, so they
    /// are easily left out or added: prefixes, superscripts, ya/ra/la/wa subscripts,
    /// second suffixes, a-chung.
    static let silent: Set<Unicode.Scalar> = ["ག", "ད", "བ", "མ", "འ", "ར", "ལ", "ས",
                                              "\u{0FB1}", "\u{0FB2}", "\u{0FB3}", "\u{0FAD}"]

    /// Letters pronounced alike (or near enough to be confused) in Central Tibetan.
    static let soundGroups: [Scalars] = [
        ["ཁ", "ག"], ["ཆ", "ཇ"], ["ཐ", "ད"], ["ཕ", "བ"], ["ཚ", "ཛ"], ["ཤ", "ཞ"], ["ས", "ཟ"],
        ["ཀ", "ག"], ["ཅ", "ཇ"], ["ཏ", "ད"], ["པ", "བ"], ["ཙ", "ཛ"], ["ཧ", "འ"],
        ["ག", "བ", "ད"],                                       // unreleased final stops
        ["\u{0F72}", "\u{0F7A}"], ["\u{0F74}", "\u{0F7C}"],     // i~e, u~o
        ["\u{0F90}", "\u{0F92}"], ["\u{0F9F}", "\u{0FA1}"], ["\u{0FA4}", "\u{0FA6}"], ["\u{0FA9}", "\u{0FAB}"],
    ]

    /// Multi-letter spellings with the same sound (whole stacks).
    static let soundStacks: [[String]] = [
        ["ཀྱ", "ཅ", "པྱ"], ["ཁྱ", "ཆ", "ཕྱ"], ["གྱ", "ཇ", "བྱ"],
        ["ཀྲ", "ཏྲ", "པྲ", "ཏ"], ["ཁྲ", "ཐྲ", "ཕྲ", "ཐ"], ["གྲ", "དྲ", "བྲ", "ད", "ཟླ"],
        ["མྱ", "ཉ"], ["ཀླ", "གླ", "བླ", "རླ", "སླ", "ལ"],
    ].map { $0 }

    /// Visually similar letters (TiSpell's homomorphic table, in our words).
    static let lookAlikes: [Scalars] = [
        ["ཀ", "ག", "ཁ"], ["ང", "ད", "ཏ", "ར"], ["ཅ", "ཙ"], ["ཆ", "ཚ"], ["ཇ", "ཛ", "ཟ"], ["ཐ", "ཟ"],
        ["པ", "བ", "ཕ"], ["ཤ", "ཨ"], ["མ", "ས"], ["ཞ", "ཡ"],
    ]

    private static func groupMap(_ groups: [Scalars]) -> [Unicode.Scalar: Set<Unicode.Scalar>] {
        var map: [Unicode.Scalar: Set<Unicode.Scalar>] = [:]
        for g in groups { for a in g { for b in g where b != a { map[a, default: []].insert(b) } } }
        return map
    }

    static let soundMap = groupMap(soundGroups)
    static let lookMap = groupMap(lookAlikes)

    @inline(__always) static func fullForm(_ s: Unicode.Scalar) -> Unicode.Scalar? {
        (0x0F90...0x0FBC).contains(s.value) ? Unicode.Scalar(s.value - 0x50) : nil
    }

    @inline(__always) static func subjoinedForm(_ s: Unicode.Scalar) -> Unicode.Scalar? {
        (0x0F40...0x0F6C).contains(s.value) ? Unicode.Scalar(s.value + 0x50) : nil
    }

    /// Cost of replacing `typed` by `intended`, or nil for "any other letter".
    func substitutionCost(typed: Unicode.Scalar, intended: Unicode.Scalar) -> Float? {
        var best: Float? = nil
        func consider(_ c: Float) { best = min(best ?? c, c) }
        if Self.fullForm(typed) == intended || Self.subjoinedForm(typed) == intended { consider(costs.stacking) }
        if Self.soundMap[typed]?.contains(intended) == true { consider(costs.soundAlike) }
        if TibetanKeyGrid.areNeighbours(typed, intended) { consider(costs.proximity) }
        if Self.lookMap[typed]?.contains(intended) == true { consider(costs.lookAlike) }
        return best
    }

    /// Strings within one edit of `typed`, with their costs. `cheapOnly`
    /// leaves out "any letter" substitutions and insertions.
    func edits(of typed: Scalars, cheapOnly: Bool, into out: inout [(Scalars, Float)]) {
        let n = typed.count
        // Deletions (an extra key).
        for i in 0..<n {
            var t = typed; t.remove(at: i)
            if t.isEmpty { continue }
            let doubled = i > 0 && typed[i - 1] == typed[i]
            let cost = doubled ? costs.doubleTap
                : Self.silent.contains(typed[i]) || Self.silent.contains(Self.fullForm(typed[i]) ?? " ")
                    ? costs.silentInsertOrDelete : costs.otherInsertOrDelete
            if cheapOnly && cost > costs.silentInsertOrDelete { continue }
            out.append((t, cost))
        }
        // Adjacent swaps (vowel before subjoined letter, two keys in the wrong order).
        for i in 0..<max(0, n - 1) where typed[i] != typed[i + 1] {
            var t = typed; t.swapAt(i, i + 1)
            out.append((t, costs.swap))
        }
        // Substitutions.
        for i in 0..<n {
            let c = typed[i]
            var seen: Set<Unicode.Scalar> = [c]
            func add(_ r: Unicode.Scalar, _ cost: Float) {
                guard seen.insert(r).inserted else { return }
                var t = typed; t[i] = r
                out.append((t, cost))
            }
            for r in [Self.fullForm(c), Self.subjoinedForm(c)].compactMap({ $0 }) { add(r, costs.stacking) }
            for r in Self.soundMap[c] ?? [] { add(r, costs.soundAlike) }
            for r in TibetanKeyGrid.neighbours(of: c) { add(r, costs.proximity) }
            for r in Self.lookMap[c] ?? [] { add(r, costs.lookAlike) }
            if !cheapOnly {
                let pool = (0x0F90...0x0FBC).contains(c.value) ? Self.subjoinedLetters
                    : Self.vowelSigns.contains(c) ? Self.vowelSigns : Self.consonants
                for r in pool { add(r, costs.otherSubstitution) }
            }
        }
        // Insertions (a missed key).
        for i in 0...n {
            for x in Self.silent { var t = typed; t.insert(x, at: i); out.append((t, costs.silentInsertOrDelete)) }
            if i > 0 { for v in Self.vowelSigns { var t = typed; t.insert(v, at: i); out.append((t, costs.silentInsertOrDelete)) } }
            if !cheapOnly {
                for x in Self.alphabet where !Self.silent.contains(x) && !Self.vowelSigns.contains(x) {
                    var t = typed; t.insert(x, at: i); out.append((t, costs.otherInsertOrDelete))
                }
            }
        }
        // Whole-stack sound-alikes (ཀྱ~ཅ ...), replaced wherever they occur.
        let text = String(String.UnicodeScalarView(typed))
        for group in Self.soundStacks {
            for a in group where text.contains(a) {
                for b in group where b != a {
                    let t = text.replacingOccurrences(of: a, with: b)
                    out.append((Array(t.unicodeScalars), costs.soundAlike))
                }
            }
        }
    }

    /// Candidate intended spellings for `typed`: every string one edit away,
    /// plus two cheap edits, each with its lowest cost. `accept` filters early
    /// (pass a vocabulary lookup) so only real syllables are kept.
    public func candidates(for typed: String, maxCost: Float = 9,
                           prefilter: ([Unicode.Scalar]) -> Bool = { _ in true },
                           accept: (String) -> Bool) -> [(String, Float)] {
        let scalars = Array(typed.unicodeScalars)
        guard !scalars.isEmpty, scalars.count <= 12 else { return [] }
        var best: [String: Float] = [:]
        var first: [(Scalars, Float)] = []
        first.reserveCapacity(1024)
        edits(of: scalars, cheapOnly: false, into: &first)
        for (t, c) in first where c <= maxCost && prefilter(t) {
            let s = String(String.UnicodeScalarView(t))
            if accept(s) { best[s] = min(best[s] ?? c, c) }
        }
        best.removeValue(forKey: typed)
        // Two edits only when no cheap single edit explains the typo; keeps the
        // search to a few thousand lookups.
        if (best.values.min() ?? .infinity) > costs.lookAlike {
            var second: [(Scalars, Float)] = []
            for (t, c) in first where c <= costs.silentInsertOrDelete {
                second.removeAll(keepingCapacity: true)
                edits(of: t, cheapOnly: true, into: &second)
                for (t2, c2) in second where c + c2 <= maxCost && prefilter(t2) {
                    let s2 = String(String.UnicodeScalarView(t2))
                    if s2 != typed, accept(s2) { best[s2] = min(best[s2] ?? c + c2, c + c2) }
                }
            }
        }
        return best.map { ($0.key, $0.value) }
    }
}

/// Key positions of the Tibetan letter pages (Keyboard/Layout/TibetanLayout.swift, the Monlam
/// keyboard's). x is in key widths from the left edge, y in rows. Subjoined letters are typed on
/// the same key as their full form (after ྄), so they share its position. A letter's neighbours are
/// the keys around it on its own page, and the letter on the same key of the other page (Shift
/// missed, or pressed by mistake: ཀ/ཁ, ས/ཤ, ཅ/ཆ).
public enum TibetanKeyGrid {
    // Keep in sync with TibetanLayout: row strings and key widths. "STACK" is the ྄ key.
    static let rows: [(keys: [String], width: Double, x0: Double)] = [
        (["STACK", "ཉ", "\u{0F7A}", "ར", "ཏ", "ཡ", "\u{0F74}", "\u{0F72}", "\u{0F7C}", "པ"], 1, 0),
        (["འ", "ས", "ད", "ང", "ག", "ཧ", "ཇ", "ཀ", "ལ"], 1, 0.5),
        (["ཟ", "ཛ", "ཅ", "ཙ", "བ", "ན", "མ"], 1.03, 1.395),
    ]

    /// The Shift page's letters on the same keys; "" where it has a vowel, a mark or the same letter.
    static let shiftedLetters: [[String]] = [
        ["", "ཝ", "", "", "ཐ", "", "", "", "", "ཕ"],
        ["ཨ", "ཤ", "ཌ", "ཋ", "ཊ", "", "", "ཁ", ""],
        ["ཞ", "ཥ", "ཆ", "ཚ", "", "ཎ", ""],
    ]

    private static func page(_ names: [[String]]) -> [(scalar: Unicode.Scalar, x: Double, y: Double)] {
        var keys: [(Unicode.Scalar, Double, Double)] = []
        for (y, row) in rows.enumerated() {
            for (i, name) in names[y].enumerated() {
                guard name.unicodeScalars.count == 1, let s = name.unicodeScalars.first else { continue }
                keys.append((s, row.x0 + (Double(i) + 0.5) * row.width, Double(y)))
            }
        }
        return keys
    }

    static let neighbourMap: [Unicode.Scalar: [Unicode.Scalar]] = {
        var map: [Unicode.Scalar: [Unicode.Scalar]] = [:]
        func add(_ a: Unicode.Scalar, _ b: Unicode.Scalar) {
            if a != b, !(map[a] ?? []).contains(b) { map[a, default: []].append(b) }
        }
        let letters = page(rows.map(\.keys)), upper = page(shiftedLetters)
        for keys in [letters, upper] {
            for a in keys {
                for b in keys {
                    let dx = a.x - b.x, dy = a.y - b.y
                    if dx * dx + dy * dy <= 1.3 * 1.3 { add(a.scalar, b.scalar) }
                }
            }
        }
        for a in letters {
            for b in upper where a.x == b.x && a.y == b.y {
                add(a.scalar, b.scalar)
                add(b.scalar, a.scalar)
            }
        }
        return map
    }()

    /// Keys next to `s` (same form: subjoined letters map to subjoined neighbours).
    static func neighbours(of s: Unicode.Scalar) -> [Unicode.Scalar] {
        if let full = TibetanErrorModel.fullForm(s) {
            return (neighbourMap[full] ?? []).compactMap(TibetanErrorModel.subjoinedForm)
        }
        return neighbourMap[s] ?? []
    }

    static func areNeighbours(_ a: Unicode.Scalar, _ b: Unicode.Scalar) -> Bool {
        neighbours(of: a).contains(b)
    }
}
