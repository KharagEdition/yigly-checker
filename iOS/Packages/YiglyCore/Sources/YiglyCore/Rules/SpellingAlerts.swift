import Foundation

/// A spell checker on this device. The keyboard passes Apple's `UITextChecker`
/// (`Keyboard/Suggest/SystemSpellChecker.swift`); tests pass a word list.
public protocol SpellChecker {
    /// The checker does not know `word` (one word, no spaces).
    func isMisspelled(_ word: String) -> Bool
    /// Words it would write instead, best first.
    func guesses(for word: String) -> [String]
}

/// Offline spelling alerts for English in the iOS keyboard: layer 1 of its English checking
/// (2026-12-04). Harper cannot run in the keyboard (it needs 160–290 MB; the keyboard gets about
/// 30–70 MB), so English rules come from the server (`EnglishQuickCheck`), which can be busy (503
/// `RULES_BUSY`) or out of reach. The phone's own spell checker costs no memory of ours and works
/// offline, so misspelt words still get an alert.
///
/// An alert is a `GrammarCorrection` with `options` (up to `maxOptions` guesses, the first is also
/// its `replacement`): the user picks one on the card. It is never applied by "Accept all"
/// (`ReviewSession.acceptAll`), because a spell checker's first guess is often not the word meant.
///
/// What is read: Latin words outside Tibetan. Left alone: the word still being typed (unless
/// `includeUnfinished`), names (a capital letter not at the start of a sentence), ALL CAPS and
/// camelCase, words with digits, and anything that looks like a link, e-mail address, @handle,
/// #tag or file name. A word with no guess gets no alert (nothing to offer). Nothing is sent, stored
/// or logged. Plain Swift, tested on Linux.
public enum SpellingAlerts {
    public static let errorType = "spelling"
    public static let explanation = "Possible spelling mistake"
    public static let maxOptions = 3
    /// Longer texts are not read (UTF-16 units): the check runs on the keyboard's main thread.
    public static let maxChars = 5000
    public static let maxAlerts = 20
    /// Below a rule's fix (0.8): a guess, not a sure fix.
    public static let confidence = 0.5

    /// This fix is a spelling alert (a choice of options), not a sure fix.
    public static func isAlert(_ correction: GrammarCorrection) -> Bool { correction.options != nil }

    /// The alerts of `text`, offsets in UTF-16 units of `text`, in text order.
    public static func find(in text: String, checker: SpellChecker, includeUnfinished: Bool) -> [GrammarCorrection] {
        let units = Array(text.utf16)
        guard !units.isEmpty, units.count <= maxChars else { return [] }
        var out: [GrammarCorrection] = []
        var known: [String: [String]] = [:]  // word → its options ([] = fine, or nothing to offer)
        var sentenceStart = true
        var i = 0
        while i < units.count, out.count < maxAlerts {
            if isSpace(units[i]) {
                if units[i] == 0x0A || units[i] == 0x0D { sentenceStart = true }
                i += 1
                continue
            }
            var end = i
            while end < units.count, !isSpace(units[end]) { end += 1 }
            let chunk = units[i..<end]
            if !isSkipped(chunk) {
                var first = true
                for word in words(in: chunk) {
                    defer { first = false }
                    guard out.count < maxAlerts else { break }
                    if !includeUnfinished, word.upperBound == units.count { continue }
                    let slice = units[word]
                    guard slice.count >= 2, !slice.dropFirst().contains(where: isUpper) else { continue }
                    // A capital letter in the middle of a sentence: a name.
                    if isUpper(slice[slice.startIndex]), !(sentenceStart && first) { continue }
                    let text = String(decoding: slice, as: UTF16.self)
                    let options = known[text] ?? Self.options(for: text, checker: checker)
                    known[text] = options
                    guard let best = options.first else { continue }
                    out.append(GrammarCorrection(
                        errorType: errorType, original: text, replacement: best,
                        startIndex: word.lowerBound, endIndex: word.upperBound,
                        explanation: explanation, confidence: confidence, options: options))
                }
            }
            sentenceStart = endsSentence(chunk)
            i = end
        }
        return out
    }

    // MARK: - Inside

    private static func options(for word: String, checker: SpellChecker) -> [String] {
        guard checker.isMisspelled(word) else { return [] }
        var out: [String] = []
        for guess in checker.guesses(for: word) {
            let clean = guess.trimmingCharacters(in: .whitespacesAndNewlines)
            // The same safety rules as any fix (`CorrectionLocator.isSafe`): changes something, no
            // hidden characters, not far longer.
            guard !clean.isEmpty, !out.contains(clean),
                  !clean.unicodeScalars.contains(where: { $0.properties.generalCategory == .control }),
                  CorrectionLocator.isSafe(GrammarCorrection(
                      errorType: errorType, original: word, replacement: clean,
                      startIndex: 0, endIndex: word.utf16.count, explanation: "")) else { continue }
            out.append(clean)
            if out.count == maxOptions { break }
        }
        return out
    }

    /// Letter runs of a chunk (an apostrophe between two letters stays in the word), as ranges in
    /// the whole text.
    private static func words(in chunk: ArraySlice<UInt16>) -> [Range<Int>] {
        var out: [Range<Int>] = []
        var start: Int?
        var i = chunk.startIndex
        while i < chunk.endIndex {
            let u = chunk[i]
            let inner = (u == 0x27 || u == 0x2019) && start != nil && i + 1 < chunk.endIndex && isLetter(chunk[i + 1])
            if isLetter(u) || inner {
                if start == nil { start = i }
            } else if let s = start {
                out.append(s..<i)
                start = nil
            }
            i += 1
        }
        if let s = start { out.append(s..<chunk.endIndex) }
        return out
    }

    /// Not prose: Tibetan, digits, a link, an e-mail address, a handle, a tag, a path, a file name,
    /// or letters this check does not know (another script).
    private static func isSkipped(_ chunk: ArraySlice<UInt16>) -> Bool {
        var seenLetter = false
        var i = chunk.startIndex
        while i < chunk.endIndex {
            let u = chunk[i]
            if (0x0F00...0x0FFF).contains(u) || (0x30...0x39).contains(u) { return true }
            if u == 0x40 || u == 0x23 || u == 0x2F || u == 0x5C || u == 0x5F { return true }  // @ # / \ _
            // A dot or colon between two letters: "yigly.app", "file.txt", "http:".
            if (u == 0x2E || u == 0x3A), seenLetter, i + 1 < chunk.endIndex, isLetter(chunk[i + 1]) { return true }
            if isLetter(u) {
                seenLetter = true
            } else if u > 0x024F, !isPunctuation(u) {
                return true
            }
            i += 1
        }
        return !seenLetter
    }

    /// The chunk ends a sentence: `.`, `!` or `?` (closing quotes and brackets after it allowed).
    private static func endsSentence(_ chunk: ArraySlice<UInt16>) -> Bool {
        var i = chunk.endIndex
        while i > chunk.startIndex {
            let u = chunk[i - 1]
            if u == 0x22 || u == 0x27 || u == 0x29 || u == 0x5D || u == 0x201D || u == 0x2019 {
                i -= 1
                continue
            }
            return u == 0x2E || u == 0x21 || u == 0x3F
        }
        return false
    }

    private static func isLetter(_ u: UInt16) -> Bool {
        (0x41...0x5A).contains(u) || (0x61...0x7A).contains(u)
            || ((0xC0...0x024F).contains(u) && u != 0xD7 && u != 0xF7)
    }

    private static func isUpper(_ u: UInt16) -> Bool {
        if (0x41...0x5A).contains(u) { return true }
        guard (0xC0...0x024F).contains(u), let scalar = Unicode.Scalar(u) else { return false }
        return scalar.properties.isUppercase
    }

    /// Typographic punctuation and symbols above Latin Extended-B that prose carries (dashes,
    /// curly quotes, ellipsis, emoji surrogates): they do not make a chunk "another script".
    private static func isPunctuation(_ u: UInt16) -> Bool {
        (0x2000...0x2BFF).contains(u) || (0xD800...0xDFFF).contains(u) || (0xFE00...0xFE0F).contains(u)
    }

    private static func isSpace(_ u: UInt16) -> Bool {
        u == 0x20 || u == 0x09 || u == 0x0A || u == 0x0D || u == 0xA0 || u == 0x3000
    }
}
