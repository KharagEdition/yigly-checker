import Foundation

/// The personal dictionary ("Add to dictionary"): which words a user may add, where they occur in a
/// text, and which suggestions touch them. Plan: docs/engineering/PERSONAL-DICTIONARY-PLAN.md.
///
/// A Swift port of `backend/src/utils/basic-check/dictionary.ts`, the one copy every other app
/// runs. The contract is `shared/rule-fixtures/dictionary.json`: `PersonalDictionaryFixtureTests`
/// runs every case of it. Change the TypeScript and the fixtures first, then this.
///
/// Offsets are UTF-16 units, like every other offset in the API (`GrammarCorrection`).
public enum PersonalDictionary {
    public enum Limits {
        /// The most words any plan allows (Premium): a device's copy is never longer than this.
        /// An account's own limit is the server's `limit` (Free 100, Starter 5,000, Premium
        /// 50,000), kept in `DictionaryStore`; never use a number of the app's own.
        public static let maxWords = 50_000
        /// A device's limit before the server has said the plan's (and when signed out): Free's.
        public static let defaultMaxWords = 100
        /// An English (Latin-script) word, in UTF-16 units.
        public static let maxLatinLength = 40
        /// A Tibetan entry: syllables, and UTF-16 units.
        public static let maxTibetanSyllables = 8
        public static let maxTibetanLength = 64
        /// Dictionary words sent with one check (only those that occur in its text).
        public static let maxWordsPerCheck = 200
        /// Adds, and removes, in one sync call.
        public static let maxOpsPerSync = 100
    }

    public enum Script: String, Sendable { case latin, tibetan }

    /// Why a word cannot be added. The raw values are the server's `problem` codes.
    public enum Problem: String, Sendable, Codable, CaseIterable {
        case empty
        case tooLong = "too_long"
        case hasSpace = "has_space"
        case mixedScript = "mixed_script"
        case unsupportedCharacter = "unsupported_character"
        case noLetter = "no_letter"
        case tooManySyllables = "too_many_syllables"
        case listFull = "list_full"
    }

    public enum Check: Equatable, Sendable {
        case ok(word: String, script: Script)
        case invalid(Problem)

        public var word: String? {
            if case .ok(let word, _) = self { return word }
            return nil
        }
    }

    /// Where an entry occurs: [start, end) of the word itself (a possessive or joined particle
    /// after it is not in the span).
    public struct Match: Equatable, Sendable {
        public let word: String
        public let start: Int
        public let end: Int
    }

    // MARK: - Characters (UTF-16 units; the Tibetan block is in the BMP)

    static let tsheg: UInt16 = 0x0F0B
    static let tshegNonBreaking: UInt16 = 0x0F0C
    static func isTibetan(_ u: UInt16) -> Bool { (0x0F00...0x0FFF).contains(u) }
    /// Tibetan punctuation, not part of a syllable: tsheg, shad and the marks around them.
    static func isTibetanPunct(_ u: UInt16) -> Bool { (0x0F01...0x0F14).contains(u) || (0x0F3A...0x0F3D).contains(u) }
    static func isTibetan(_ s: Unicode.Scalar) -> Bool { (0x0F00...0x0FFF).contains(s.value) }
    /// Tibetan syllables that join the last syllable of a word: ལྷ་ས + ར = ལྷ་སར.
    static let joinedParticles: [[UInt16]] = ["ར", "ས", "འི", "འམ", "འང", "འོ"].map { Array($0.utf16) }

    /// JavaScript's `\s` and `trim()`: Unicode white space, line ends and the BOM.
    static func isSpace(_ s: Unicode.Scalar) -> Bool {
        s.properties.isWhitespace || s.value == 0xFEFF
    }

    private static func trim(_ s: String) -> String {
        var scalars = Substring(s).unicodeScalars[...]
        while let first = scalars.first, isSpace(first) { scalars = scalars.dropFirst() }
        while let last = scalars.last, isSpace(last) { scalars = scalars.dropLast() }
        return String(String.UnicodeScalarView(scalars))
    }

    private static func trimEnd(_ s: String) -> String {
        var scalars = s.unicodeScalars[...]
        while let last = scalars.last, isSpace(last) { scalars = scalars.dropLast() }
        return String(String.UnicodeScalarView(scalars))
    }

    // MARK: - Normalise and validate

    /// NFC, trimmed, and for Tibetan: the non-breaking tsheg as a tsheg, no tsheg or shad at the end.
    public static func normalize(_ raw: String) -> String {
        var w = trim(raw.precomposedStringWithCanonicalMapping)
        guard w.unicodeScalars.contains(where: isTibetan) else { return w }
        w = String(decoding: w.utf16.map { $0 == tshegNonBreaking ? tsheg : $0 }, as: UTF16.self)
        while let last = w.utf16.last, isTibetanPunct(last) {
            w = trimEnd(String(decoding: w.utf16.dropLast(), as: UTF16.self))
        }
        return w
    }

    /// Whether `raw` can be a dictionary entry, and its normal form.
    public static func validate(_ raw: String) -> Check {
        let word = normalize(raw)
        if word.isEmpty { return .invalid(.empty) }
        if word.unicodeScalars.contains(where: isSpace) { return .invalid(.hasSpace) }
        let scalars = Array(word.unicodeScalars)
        let tibetan = scalars.filter(isTibetan).count
        if tibetan > 0 && tibetan < scalars.count { return .invalid(.mixedScript) }
        let units = Array(word.utf16)
        if tibetan > 0 {
            if units.count > Limits.maxTibetanLength { return .invalid(.tooLong) }
            let syllables = units.split(separator: tsheg, omittingEmptySubsequences: false)
            // No empty syllable (two tshegs, a leading tsheg), and no shad or other mark inside.
            if syllables.contains(where: { $0.isEmpty || $0.contains(where: isTibetanPunct) }) {
                return .invalid(.unsupportedCharacter)
            }
            if syllables.count > Limits.maxTibetanSyllables { return .invalid(.tooManySyllables) }
            return .ok(word: word, script: .tibetan)
        }
        if units.count > Limits.maxLatinLength { return .invalid(.tooLong) }
        if !isLatinWord(scalars) { return .invalid(.unsupportedCharacter) }
        if !scalars.contains(where: isLetter) { return .invalid(.noLetter) }
        return .ok(word: word, script: .latin)
    }

    /// `^[\p{Script=Latin}\p{N}](?:[\p{Script=Latin}\p{M}\p{N}'’.-]*[\p{Script=Latin}\p{M}\p{N}])?$`
    private static func isLatinWord(_ scalars: [Unicode.Scalar]) -> Bool {
        guard let first = scalars.first, let last = scalars.last else { return false }
        guard isLatinScript(first) || isNumber(first) else { return false }
        if scalars.count == 1 { return true }
        let edge: (Unicode.Scalar) -> Bool = { isLatinScript($0) || isMark($0) || isNumber($0) }
        guard edge(last) else { return false }
        return scalars.dropFirst().dropLast().allSatisfy { edge($0) || "'’.-".unicodeScalars.contains($0) }
    }

    /// `\p{Script=Latin}`, through ICU (the platform regex engine knows Unicode scripts).
    private static let latinScript = try! NSRegularExpression(pattern: #"^\p{Script=Latin}$"#)
    static func isLatinScript(_ s: Unicode.Scalar) -> Bool {
        let one = String(s)
        return latinScript.firstMatch(in: one, range: NSRange(location: 0, length: one.utf16.count)) != nil
    }

    static func isLetter(_ s: Unicode.Scalar) -> Bool {
        switch s.properties.generalCategory {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter: return true
        default: return false
        }
    }

    static func isMark(_ s: Unicode.Scalar) -> Bool {
        switch s.properties.generalCategory {
        case .nonspacingMark, .spacingMark, .enclosingMark: return true
        default: return false
        }
    }

    static func isNumber(_ s: Unicode.Scalar) -> Bool {
        switch s.properties.generalCategory {
        case .decimalNumber, .letterNumber, .otherNumber: return true
        default: return false
        }
    }

    /// The entry a card's span would add: the span as written, with an English possessive ('s, ’s)
    /// taken off. Nil when it is not one valid entry (two words, a whole sentence).
    public static func word(fromSpan span: String) -> String? {
        let trimmed = trim(span)
        var candidates = [trimmed]
        // /^(.+?)['’]s$/u: at least one character before, none of them a line end.
        for suffix in ["'s", "’s"] where trimmed.hasSuffix(suffix) {
            let bare = String(trimmed.unicodeScalars.dropLast(2))
            let lineEnds: Set<UInt32> = [0x0A, 0x0D, 0x2028, 0x2029]
            if !bare.isEmpty && !bare.unicodeScalars.contains(where: { lineEnds.contains($0.value) }) {
                candidates.insert(bare, at: 0)
            }
        }
        for candidate in candidates {
            if let word = validate(candidate).word { return word }
        }
        return nil
    }

    // MARK: - Find

    /// An all-lowercase entry matches any case; one with a capital matches as written, or in capitals.
    static func isCaseFree(_ word: String) -> Bool { word == word.lowercased() }

    /// Lowercase, one apostrophe: for the cheap "could it be here at all" test.
    static func fold(_ s: String) -> String { s.lowercased().replacingOccurrences(of: "’", with: "'") }

    private static func findLatin(_ text: String, folded: String, word: String, into out: inout [Match]) {
        // Cheap test first: most entries are not in most texts.
        guard folded.range(of: fold(word), options: .literal) != nil else { return }
        let caseFree = isCaseFree(word)
        // ' and ’ are the same letter here.
        func pattern(_ w: String) -> String {
            NSRegularExpression.escapedPattern(for: w).unicodeScalars
                .map { $0 == "'" || $0 == "’" ? "['’]" : String($0) }.joined()
        }
        var spellings = [pattern(word)]
        if !caseFree {
            let upper = pattern(word.uppercased())
            if upper != spellings[0] { spellings.append(upper) }
        }
        var seen = Set<Int>()
        let range = NSRange(location: 0, length: text.utf16.count)
        for spelling in spellings {
            let source = #"(?<![\p{L}\p{M}\p{N}])"# + spelling + #"(?![\p{L}\p{M}\p{N}])"#
            guard let re = try? NSRegularExpression(pattern: source, options: caseFree ? [.caseInsensitive] : []) else {
                continue
            }
            for m in re.matches(in: text, range: range) {
                if !seen.contains(m.range.location) {
                    out.append(Match(word: word, start: m.range.location, end: m.range.location + m.range.length))
                }
                seen.insert(m.range.location)
            }
        }
    }

    /// A Tibetan syllable cannot go on across this position: start or end of text, punctuation,
    /// space, another script.
    private static func tibetanEdge(_ units: [UInt16], _ i: Int) -> Bool {
        guard i >= 0, i < units.count else { return true }
        return !isTibetan(units[i]) || isTibetanPunct(units[i])
    }

    private static func findTibetan(_ hay: [UInt16], word: String, into out: inout [Match]) {
        let w = Array(word.utf16)
        guard !w.isEmpty, hay.count >= w.count else { return }
        var at = 0
        while at + w.count <= hay.count {
            defer { at += 1 }
            guard hay[at] == w[0], hay[at..<(at + w.count)].elementsEqual(w) else { continue }
            let end = at + w.count
            if !tibetanEdge(hay, at - 1) { continue }
            let joined = joinedParticles.contains { p in
                end + p.count <= hay.count && hay[end..<(end + p.count)].elementsEqual(p)
                    && tibetanEdge(hay, end + p.count)
            }
            if tibetanEdge(hay, end) || joined { out.append(Match(word: word, start: at, end: end)) }
        }
    }

    /// Every place an entry of `words` occurs in `text`, in text order. Invalid entries are ignored.
    public static func find(in text: String, words: [String]) -> [Match] {
        var out: [Match] = []
        var folded: String?
        var hay: [UInt16]?
        var unique = Set<String>()
        for raw in words where unique.insert(raw).inserted {
            guard case .ok(let word, let script) = validate(raw) else { continue }
            switch script {
            case .tibetan:
                // The non-breaking tsheg is a tsheg here; both are one UTF-16 unit, so offsets do not move.
                if hay == nil { hay = text.utf16.map { $0 == tshegNonBreaking ? tsheg : $0 } }
                findTibetan(hay!, word: word, into: &out)
            case .latin:
                if folded == nil { folded = fold(text) }
                findLatin(text, folded: folded!, word: word, into: &out)
            }
        }
        // Stable, as JavaScript's sort is.
        return out.enumerated().sorted {
            ($0.element.start, $0.element.end, $0.offset) < ($1.element.start, $1.element.end, $1.offset)
        }.map(\.element)
    }

    /// The entries that occur in `text`, in order of first occurrence, at most `max`: what a
    /// client sends with a check.
    public static func words(in text: String, from words: [String], max: Int = Limits.maxWordsPerCheck) -> [String] {
        var out: [String] = []
        for m in find(in: text, words: words) {
            if out.count >= max { break }
            if !out.contains(m.word) { out.append(m.word) }
        }
        return out
    }

    // MARK: - Touches and filter

    /// A suggestion on the user's text: replace [start, end) with `replacement`.
    public struct Edit: Equatable, Sendable {
        public var start: Int?
        public var end: Int?
        public var replacement: String
        public var groupId: String?

        public init(start: Int?, end: Int?, replacement: String = "", groupId: String? = nil) {
            self.start = start
            self.end = end
            self.replacement = replacement
            self.groupId = groupId
        }
    }

    /// A possible issue (advice, with replacement options or none).
    public struct Issue: Equatable, Sendable {
        public var start: Int?
        public var end: Int?
        public var options: [String]

        public init(start: Int?, end: Int?, options: [String] = []) {
            self.start = start
            self.end = end
            self.options = options
        }
    }

    private static func validSpan(_ length: Int, _ start: Int?, _ end: Int?) -> (Int, Int)? {
        guard let start, let end, start >= 0, start <= end, end <= length else { return nil }
        return (start, end)
    }

    /// Whether replacing [start, end) of `text` with `replacement` changes or removes a dictionary
    /// word: the span overlaps (or touches) an occurrence and, after the edit, the text has fewer
    /// occurrences of that entry. So "Samye → same" touches `Samye`, a rewrite of the sentence that
    /// keeps `Samye` does not, and a fix of a joined particle (ལྷ་སར → ལྷ་སའི) does not touch `ལྷ་ས`.
    public static func touches(_ text: String, start: Int, end: Int, replacement: String, matches: [Match]) -> Bool {
        let hit = matches.filter { start <= $0.end && $0.start <= end }
        guard !hit.isEmpty else { return false }
        let units = Array(text.utf16)
        let after = String(decoding: Array(units[0..<start]) + Array(replacement.utf16) + Array(units[end...]),
                           as: UTF16.self)
        var words: [String] = []
        for m in hit where !words.contains(m.word) { words.append(m.word) }
        return words.contains { find(in: after, words: [$0]).count < find(in: text, words: [$0]).count }
    }

    /// The indexes of `corrections` to keep: those that do not touch a dictionary word (offsets in
    /// `text`). A correction that touches one drops its whole group (a group is accepted together).
    /// Corrections with no valid span are kept: this filter never hides what it cannot place.
    public static func keptCorrections(_ text: String, _ corrections: [Edit], words: [String]) -> [Int] {
        let matches = find(in: text, words: words)
        guard !matches.isEmpty else { return Array(corrections.indices) }
        let length = text.utf16.count
        var dropped = Set<Int>()
        var droppedGroups = Set<String>()
        for (i, c) in corrections.enumerated() {
            guard let (s, e) = validSpan(length, c.start, c.end),
                  touches(text, start: s, end: e, replacement: c.replacement, matches: matches) else { continue }
            dropped.insert(i)
            if let group = c.groupId, !group.isEmpty { droppedGroups.insert(group) }
        }
        return corrections.indices.filter { i in
            !dropped.contains(i) && !(corrections[i].groupId.map { !$0.isEmpty && droppedGroups.contains($0) } ?? false)
        }
    }

    /// The indexes of `issues` to keep: one on a word stays only when every option keeps the word;
    /// an advice-only one (no options) on a word goes.
    public static func keptIssues(_ text: String, _ issues: [Issue], words: [String]) -> [Int] {
        let matches = find(in: text, words: words)
        guard !matches.isEmpty else { return Array(issues.indices) }
        let length = text.utf16.count
        return issues.indices.filter { i in
            let p = issues[i]
            guard let (s, e) = validSpan(length, p.start, p.end) else { return true }
            guard matches.contains(where: { s < $0.end && $0.start < e }) else { return true }
            return !p.options.isEmpty
                && p.options.allSatisfy { !touches(text, start: s, end: e, replacement: $0, matches: matches) }
        }
    }

    // MARK: - List operations

    public struct Rejection: Equatable, Sendable, Codable {
        public let word: String
        public let problem: Problem

        public init(word: String, problem: Problem) {
            self.word = word
            self.problem = problem
        }
    }

    /// A list after removing `remove` and adding `add` (in that order), as set operations: adding
    /// a word that is there or removing one that is not does nothing. Words that cannot be added
    /// are returned with the reason; the list never grows past `max` (the account's limit: the
    /// server's `limit`, or `Limits.defaultMaxWords` before it is known). A list over the limit
    /// (the plan went down) keeps every word but takes no new one.
    public static func applyOps(_ words: [String], add: [String] = [], remove: [String] = [],
                                max: Int) -> (words: [String], rejected: [Rejection]) {
        let removing = Set(remove.map(normalize))
        var out = words.filter { !removing.contains($0) }
        var have = Set(out)
        var rejected: [Rejection] = []
        for raw in add {
            switch validate(raw) {
            case .invalid(let problem):
                rejected.append(Rejection(word: raw, problem: problem))
            case .ok(let word, _):
                if have.contains(word) { continue }
                if out.count >= max {
                    rejected.append(Rejection(word: word, problem: .listFull))
                    continue
                }
                have.insert(word)
                out.append(word)
            }
        }
        return (out, rejected)
    }

    /// A list after the server's changes since a version (or this device's queued operations):
    /// removes, then adds, with no limit and no validation (the server's list is the truth, even
    /// when it is over the plan's limit after a downgrade). Port of `applyListChanges`.
    public static func applyListChanges(_ words: [String], add: [String] = [], remove: [String] = []) -> [String] {
        let removing = Set(remove)
        var out = words.filter { !removing.contains($0) }
        var have = Set(out)
        for word in add where !have.contains(word) {
            have.insert(word)
            out.append(word)
        }
        return out
    }
}
