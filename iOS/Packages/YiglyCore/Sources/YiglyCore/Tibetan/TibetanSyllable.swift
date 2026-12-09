import Foundation

/// Spelling rules for one Tibetan syllable (tsheg bar).
///
/// `isStandard` follows the eroux/tibetan-spellchecker rule set (CC0, the data
/// behind hunspell-bo): a root stack (with any prefix) from
/// `TibetanSyllableRules.swift` plus an ending its class allows.
/// `isPlausible` is a looser structural check for Sanskrit and loan syllables:
/// one to four stacks, each a consonant, subjoined letters, at most one vowel
/// and marks — the same stack shape `WylieConverter` builds. Autocorrect only
/// touches syllables that fail both.
public enum TibetanSyllable {
    static let vowels = ["\u{0F72}", "\u{0F74}", "\u{0F7A}", "\u{0F7C}"]  // ི ུ ེ ོ
    static let suffixes = ["ག", "གས", "ང", "ངས", "ད", "ན", "བ", "བས", "མ", "མས",
                           "འི", "འོ", "འིའོ", "འང", "འམ", "ར", "ལ", "ས"]
    static let grammatical: Set<String> = ["", "འི", "འོ", "འིའོ", "ར", "ས", "འང", "འམ"]

    /// Endings for class A roots: optional vowel, then optional suffix.
    static let endingsA: Set<String> = {
        var set: Set<String> = [""]
        for s in suffixes { set.insert(s) }
        for v in vowels {
            set.insert(v)
            for s in suffixes { set.insert(v + s) }
        }
        return set
    }()

    /// Endings for class NB roots: a vowel, a-chung or a suffix is required.
    static let endingsNB: Set<String> = {
        var set = endingsA
        set.remove("")
        set.insert("འ")
        return set
    }()

    /// True for a syllable the standard orthography allows.
    public static func isStandard(_ syllable: String) -> Bool {
        let scalars = Array(syllable.unicodeScalars)
        guard !scalars.isEmpty, scalars.count <= 10 else { return false }
        // Try every split into root + ending; roots are at most 4 scalars long.
        for cut in stride(from: min(scalars.count, 5), through: 1, by: -1) {
            let root = String(String.UnicodeScalarView(scalars[..<cut]))
            let ending = String(String.UnicodeScalarView(scalars[cut...]))
            if rootsA.contains(root), endingsA.contains(ending) { return true }
            if rootsNB.contains(root), endingsNB.contains(ending) { return true }
            if rootsC.contains(root), grammatical.contains(ending) { return true }
            if rootsAlone.contains(root), ending.isEmpty { return true }
        }
        return false
    }

    /// True when the syllable is standard or at least has a well-formed stack
    /// structure (Sanskrit, transliterated names).
    public static func isPlausible(_ syllable: String) -> Bool {
        if isStandard(syllable) { return true }
        var units = 0
        var i = Array(syllable.unicodeScalars)[...]
        while let first = i.first {
            guard (0x0F40...0x0F6C).contains(first.value) else { return false }
            i = i.dropFirst()
            while let s = i.first, (0x0F90...0x0FBC).contains(s.value) { i = i.dropFirst() }
            if let s = i.first, s.value == 0x0F71 { i = i.dropFirst() }
            if let s = i.first, [0x0F72, 0x0F74, 0x0F7A, 0x0F7B, 0x0F7C, 0x0F7D, 0x0F80].contains(s.value) {
                i = i.dropFirst()
            }
            while let s = i.first, [0x0F7E, 0x0F7F, 0x0F82, 0x0F83, 0x0F35, 0x0F37, 0x0F39].contains(s.value) {
                i = i.dropFirst()
            }
            units += 1
            if units > 4 { return false }
        }
        return units > 0
    }
}
