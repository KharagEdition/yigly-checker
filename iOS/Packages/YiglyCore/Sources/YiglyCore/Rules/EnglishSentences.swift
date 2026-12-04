import Foundation

/// One sentence of a text, as the English quick check sends and caches it.
public struct TextSentence: Equatable, Sendable {
    /// The sentence without the spaces around it.
    public let text: String
    /// Where it starts in the whole text, in UTF-16 units (the API's offsets).
    public let start: Int
    /// Its cache key: FNV-1a of its UTF-8, so the same sentence anywhere in any text is the same key.
    public let key: UInt64
    /// It has Latin letters and no Tibetan: English for the server's rules. Sentences with Tibetan
    /// stay with the Tibetan rules on this device.
    public let isEnglish: Bool

    public var length: Int { text.utf16.count }
}

/// Splits a text into sentences for the English quick check (`EnglishQuickCheck`). A sentence ends
/// after `.`, `!` or `?` followed by a space (or the end of the text), at a line break, and at a
/// Tibetan shad. Plain Swift, tested on Linux.
public enum EnglishSentences {
    public static func split(_ text: String) -> [TextSentence] {
        let units = Array(text.utf16)
        var out: [TextSentence] = []
        var start = 0
        var i = 0
        func emit(_ end: Int) {
            var a = start
            var b = end
            while a < b, isSpace(units[a]) { a += 1 }
            while b > a, isSpace(units[b - 1]) { b -= 1 }
            if a < b {
                let s = String(decoding: units[a..<b], as: UTF16.self)
                out.append(TextSentence(text: s, start: a, key: fnv1a(s), isEnglish: isEnglish(s)))
            }
            start = end
        }
        while i < units.count {
            let u = units[i]
            if u == 0x0A || u == 0x0D || (0x0F0D...0x0F12).contains(u) {
                emit(i + 1)
            } else if u == 0x2E || u == 0x21 || u == 0x3F {
                // A run of end marks ("?!", "...") ends the sentence when a space or the end follows.
                var j = i + 1
                while j < units.count, units[j] == 0x2E || units[j] == 0x21 || units[j] == 0x3F { j += 1 }
                if j == units.count || isSpace(units[j]) {
                    emit(j)
                }
                i = j
                continue
            }
            i += 1
        }
        emit(units.count)
        return out
    }

    /// Words the user has finished: letter runs followed by something else. The word being typed
    /// (letters at the very end) does not count yet, so "8 new words" fires after the 8th space.
    public static func finishedWords(_ text: String) -> Int {
        var count = 0
        var inWord = false
        for scalar in text.unicodeScalars {
            let letter = scalar.properties.isAlphabetic || ("0"..."9").contains(Character(scalar))
            if letter {
                inWord = true
            } else if inWord {
                count += 1
                inWord = false
            }
        }
        return count
    }

    /// Words in `text`, the one at the very end included (`finishedWords` leaves that one out).
    public static func words(_ text: String) -> Int {
        finishedWords(text + " ")
    }

    /// The sentence is finished: it ends in `.` `!` `?` (closing quotes or brackets after it allowed),
    /// or a line break follows it. `split` ends every sentence but the last that way, so only the
    /// last sentence of a text can be unfinished: the one still being typed.
    public static func isFinished(_ sentence: TextSentence, in text: String) -> Bool {
        let closers: Set<Character> = ["\"", "'", "\u{201D}", "\u{2019}", ")", "]"]
        var tail = Substring(sentence.text)
        while let last = tail.last, closers.contains(last) { tail = tail.dropLast() }
        if let last = tail.last, last == "." || last == "!" || last == "?" { return true }
        if let last = sentence.text.unicodeScalars.last, (0x0F0D...0x0F12).contains(last.value) { return true }
        let units = Array(text.utf16)
        let end = min(sentence.start + sentence.length, units.count)
        return units[end...].contains { $0 == 0x0A || $0 == 0x0D }
    }

    /// Latin letters and no Tibetan.
    static func isEnglish(_ s: String) -> Bool {
        var latin = false
        for scalar in s.unicodeScalars {
            let v = scalar.value
            if (0x0F00...0x0FFF).contains(v) { return false }
            if (0x41...0x5A).contains(v) || (0x61...0x7A).contains(v) || (0xC0...0x24F).contains(v) && scalar.properties.isAlphabetic {
                latin = true
            }
        }
        return latin
    }

    private static func isSpace(_ u: UInt16) -> Bool {
        u == 0x20 || u == 0x09 || u == 0x0A || u == 0x0D || u == 0xA0 || u == 0x3000
    }

    /// 64-bit FNV-1a: stable across launches (Swift's `Hasher` is not), cheap, and enough for a
    /// per-session cache of a few hundred sentences.
    static func fnv1a(_ s: String) -> UInt64 {
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in s.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 0x0000_0100_0000_01B3
        }
        return hash
    }
}
