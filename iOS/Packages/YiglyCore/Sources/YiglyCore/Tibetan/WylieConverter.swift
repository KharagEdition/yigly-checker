/*******************************************************************************
 * Copyright (C) 2010 Roger Espel Llima
 * Copyright (c) 2011-2017 Buddhist Digital Resource Center (BDRC)
 *
 * If this file is a derivation of another work the license header will appear below;
 * otherwise, this work is licensed under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with the License.
 *
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 ******************************************************************************/
//
// Modified: ported to Swift by Kharag Edition (Yigly Checker), 2026; Wylie-to-Unicode direction only.
//
// Source: io.bdrc.ewtsconverter.EwtsConverter (https://github.com/buda-base/ewts-converter),
// methods toUnicode / splitIntoTokens / unicodeEscape / toUnicodeOneStack /
// toUnicodeOneTsekbar / consonantString / consonantStringBackwards / normalizeSloppyWylie
// and the Wylie -> Unicode tables of initHashes() / initSloppyRepl().
//
// Behaviour is that of `new EwtsConverter().toUnicode(str, warns, false)`, i.e. mode EWTS,
// check = true, check_strict = true, print_warnings = false, fix_spacing = true, sloppy = false,
// lenient = false (see `WylieConverter` for why sloppy is off). The sloppy pass is still ported
// and reachable through `convert(_:sloppy:)`.
// Dropped: Unicode -> Wylie, DTS / ALA-LC input modes, lenient search normalization, printing
// warnings to stdout, and the option flags themselves (the defaults are hard-wired below).
//
// Porting notes (Java UTF-16 String vs Swift String):
// - All character-level work is done on [Unicode.Scalar] arrays, never on String.Index.
// - Tokens are Strings, but they are compared byte-wise (`eq`) and table lookups only accept
//   ASCII tokens, because Swift's String `==` uses canonical equivalence (e.g. U+037E GREEK
//   QUESTION MARK == ";"), which Java's equals() does not.
// - The output buffer is UTF-16 code units, like Java's StringBuilder, so that a high-surrogate
//   escape followed by a low-surrogate escape combines into one character exactly as in Java.
//   A lone surrogate (which Java would keep) becomes U+FFFD when the buffer is turned into a
//   Swift String.

/// Extended Wylie (EWTS) -> Tibetan Unicode.
///
/// Strict EWTS (Java's sloppy normalization off), except that curly apostrophes
/// (’ ‘ ʼ — what iOS "smart punctuation" and pasted text produce) count as the
/// a-chung apostrophe, as in jsewts. Java's sloppy pass is wrong for a keyboard:
/// it turns X into ྾, drops the space after ཿ and makes "MM" a letter. With this
/// setting all 210 jsewts test vectors match, text and warning level.
public enum WylieConverter {
    /// Converts Extended Wylie to Tibetan Unicode.
    public static func toTibetan(_ wylie: String) -> String {
        return toTibetanWithWarnings(wylie).text
    }

    /// Same, plus the converter's warnings (for underlining doubtful input in the UI).
    public static func toTibetanWithWarnings(_ wylie: String) -> (text: String, warnings: [String]) {
        return EwtsToUnicode.shared.toUnicode(normalizingApostrophes(wylie), sloppy: false)
    }

    static func normalizingApostrophes(_ wylie: String) -> String {
        guard wylie.unicodeScalars.contains(where: { $0 == "\u{2019}" || $0 == "\u{2018}" || $0 == "\u{02BC}" })
        else { return wylie }
        return scalarsToString(wylie.unicodeScalars.map {
            ($0 == "\u{2019}" || $0 == "\u{2018}" || $0 == "\u{02BC}") ? "'" : $0
        })
    }

    /// Test hook: `sloppy: false` skips normalizeSloppyWylie(), like Java's
    /// `toUnicode(str, warns, false)`. Not part of the public API.
    static func convert(_ wylie: String, sloppy: Bool) -> (text: String, warnings: [String]) {
        return EwtsToUnicode.shared.toUnicode(wylie, sloppy: sloppy)
    }
}

// MARK: - Small helpers for Java String semantics

private extension String {
    /// Java `equals`: exact code-unit equality (no canonical equivalence).
    func eq(_ other: String) -> Bool {
        return self.utf8.elementsEqual(other.utf8)
    }

    /// Java `startsWith`, on scalars.
    func startsWithScalars(_ prefix: String) -> Bool {
        return self.unicodeScalars.starts(with: prefix.unicodeScalars)
    }

    /// True when every code unit is ASCII. All table keys are ASCII, so a non-ASCII token can
    /// never be a key (this keeps lookups exact despite Swift's canonical-equivalence hashing).
    var isASCIIOnly: Bool {
        return self.utf8.allSatisfy { $0 < 0x80 }
    }

    /// Java `replace("+", "")`.
    func removingPlus() -> String {
        return scalarsToString(self.unicodeScalars.filter { $0 != "+" })
    }
}

private func scalarsToString<S: Sequence>(_ scalars: S) -> String where S.Element == Unicode.Scalar {
    var view = String.UnicodeScalarView()
    view.append(contentsOf: scalars)
    return String(view)
}

/// Java's `String[] tokens` with trailing nulls: reading past the end (or before 0) yields nil.
private struct Tokens {
    let items: [String]

    subscript(_ i: Int) -> String? {
        return (i >= 0 && i < items.count) ? items[i] : nil
    }
}

/// States used to check the consistency of a Tibetan tsekbar (Java enum State).
private enum State {
    case prefix, main, suff1, suff2, noneState  // PREFIX, MAIN, SUFF1, SUFF2, NONE
}

/// Return value of toUnicodeOneStack (Java class WylieStack).
private struct WylieStack {
    var uniString: String          // the converted unicode string
    var tokensUsed: Int            // how many tokens from the stream were used
    var singleConsonant: String?   // did we find a single consonant without vowel? if so which one
    var singleConsA: String?       // did we find a single consonant with an "a"? if so which one
    var warns: [String]            // list of warnings
    var visarga: Bool              // found a visarga?
}

/// Return value of toUnicodeOneTsekbar (Java class WylieTsekbar).
private struct WylieTsekbar {
    var uniString: String
    var tokensUsed: Int
    var warns: [String]
}

// MARK: - Tables (generated from EwtsConverter.initHashes() / initSloppyRepl())

private enum EwtsTables {
    // list of wylie consonant => unicode (m_consonant)
    static let consonant: [String: String] = [
        "k": "\u{0F40}",
        "kh": "\u{0F41}",
        "g": "\u{0F42}",
        "gh": "\u{0F42}\u{0FB7}",
        "g+h": "\u{0F42}\u{0FB7}",
        "ng": "\u{0F44}",
        "c": "\u{0F45}",
        "ch": "\u{0F46}",
        "j": "\u{0F47}",
        "ny": "\u{0F49}",
        "T": "\u{0F4A}",
        "-t": "\u{0F4A}",
        "Th": "\u{0F4B}",
        "-th": "\u{0F4B}",
        "D": "\u{0F4C}",
        "-d": "\u{0F4C}",
        "Dh": "\u{0F4C}\u{0FB7}",
        "D+h": "\u{0F4C}\u{0FB7}",
        "-dh": "\u{0F4C}\u{0FB7}",
        "-d+h": "\u{0F4C}\u{0FB7}",
        "N": "\u{0F4E}",
        "-n": "\u{0F4E}",
        "t": "\u{0F4F}",
        "th": "\u{0F50}",
        "d": "\u{0F51}",
        "dh": "\u{0F51}\u{0FB7}",
        "d+h": "\u{0F51}\u{0FB7}",
        "n": "\u{0F53}",
        "p": "\u{0F54}",
        "ph": "\u{0F55}",
        "b": "\u{0F56}",
        "bh": "\u{0F56}\u{0FB7}",
        "b+h": "\u{0F56}\u{0FB7}",
        "m": "\u{0F58}",
        "ts": "\u{0F59}",
        "tsh": "\u{0F5A}",
        "dz": "\u{0F5B}",
        "dzh": "\u{0F5B}\u{0FB7}",
        "dz+h": "\u{0F5B}\u{0FB7}",
        "w": "\u{0F5D}",
        "zh": "\u{0F5E}",
        "z": "\u{0F5F}",
        "'": "\u{0F60}",
        "y": "\u{0F61}",
        "r": "\u{0F62}",
        "l": "\u{0F63}",
        "sh": "\u{0F64}",
        "Sh": "\u{0F65}",
        "-sh": "\u{0F65}",
        "s": "\u{0F66}",
        "h": "\u{0F67}",
        "W": "\u{0F5D}",
        "Y": "\u{0F61}",
        "R": "\u{0F6A}",
        "f": "\u{0F55}\u{0F39}",
        "v": "\u{0F56}\u{0F39}",
    ]

    // subjoined letters (m_subjoined)
    static let subjoined: [String: String] = [
        "k": "\u{0F90}",
        "kh": "\u{0F91}",
        "g": "\u{0F92}",
        "gh": "\u{0F92}\u{0FB7}",
        "g+h": "\u{0F92}\u{0FB7}",
        "ng": "\u{0F94}",
        "c": "\u{0F95}",
        "ch": "\u{0F96}",
        "j": "\u{0F97}",
        "ny": "\u{0F99}",
        "T": "\u{0F9A}",
        "-t": "\u{0F9A}",
        "Th": "\u{0F9B}",
        "-th": "\u{0F9B}",
        "D": "\u{0F9C}",
        "-d": "\u{0F9C}",
        "Dh": "\u{0F9C}\u{0FB7}",
        "D+h": "\u{0F9C}\u{0FB7}",
        "-dh": "\u{0F9C}\u{0FB7}",
        "-d+h": "\u{0F9C}\u{0FB7}",
        "N": "\u{0F9E}",
        "-n": "\u{0F9E}",
        "t": "\u{0F9F}",
        "th": "\u{0FA0}",
        "d": "\u{0FA1}",
        "dh": "\u{0FA1}\u{0FB7}",
        "d+h": "\u{0FA1}\u{0FB7}",
        "n": "\u{0FA3}",
        "p": "\u{0FA4}",
        "ph": "\u{0FA5}",
        "b": "\u{0FA6}",
        "bh": "\u{0FA6}\u{0FB7}",
        "b+h": "\u{0FA6}\u{0FB7}",
        "m": "\u{0FA8}",
        "ts": "\u{0FA9}",
        "tsh": "\u{0FAA}",
        "dz": "\u{0FAB}",
        "dzh": "\u{0FAB}\u{0FB7}",
        "dz+h": "\u{0FAB}\u{0FB7}",
        "w": "\u{0FAD}",
        "zh": "\u{0FAE}",
        "z": "\u{0FAF}",
        "'": "\u{0FB0}",
        "y": "\u{0FB1}",
        "r": "\u{0FB2}",
        "l": "\u{0FB3}",
        "sh": "\u{0FB4}",
        "Sh": "\u{0FB5}",
        "-sh": "\u{0FB5}",
        "s": "\u{0FB6}",
        "h": "\u{0FB7}",
        "a": "\u{0FB8}",
        "W": "\u{0FBA}",
        "Y": "\u{0FBB}",
        "R": "\u{0FBC}",
    ]

    // vowels (m_vowel)
    static let vowel: [String: String] = [
        "a": "\u{0F68}",
        "A": "\u{0F71}",
        "i": "\u{0F72}",
        "I": "\u{0F71}\u{0F72}",
        "u": "\u{0F74}",
        "U": "\u{0F71}\u{0F74}",
        "e": "\u{0F7A}",
        "E": "\u{0F71}\u{0F7A}",
        "ai": "\u{0F7B}",
        "o": "\u{0F7C}",
        "O": "\u{0F71}\u{0F7C}",
        "au": "\u{0F7D}",
        "-i": "\u{0F80}",
        "-I": "\u{0F71}\u{0F80}",
    ]

    // final symbols to unicode (m_final_uni)
    static let finalUni: [String: String] = [
        "M": "\u{0F7E}",
        "~M`": "\u{0F82}",
        "~M": "\u{0F83}",
        "X": "\u{0F37}",
        "~X": "\u{0F35}",
        "H": "\u{0F7F}",
        "?": "\u{0F84}",
        "^": "\u{0F39}",
        "&": "\u{0F85}",
    ]

    // final symbols organized by class (m_final_class)
    static let finalClass: [String: String] = [
        "M": "M",
        "~M`": "M",
        "~M": "M",
        "X": "X",
        "~X": "X",
        "H": "H",
        "?": "?",
        "^": "^",
        "&": "&",
    ]

    // other stand-alone symbols (m_other)
    static let other: [String: String] = [
        "0": "\u{0F20}",
        "1": "\u{0F21}",
        "2": "\u{0F22}",
        "3": "\u{0F23}",
        "4": "\u{0F24}",
        "5": "\u{0F25}",
        "6": "\u{0F26}",
        "7": "\u{0F27}",
        "8": "\u{0F28}",
        "9": "\u{0F29}",
        " ": "\u{0F0B}",
        "*": "\u{0F0C}",
        "/": "\u{0F0D}",
        "//": "\u{0F0E}",
        ";": "\u{0F0F}",
        "|": "\u{0F11}",
        "!": "\u{0F08}",
        ":": "\u{0F14}",
        "_": " ",
        "=": "\u{0F34}",
        "<": "\u{0F3A}",
        ">": "\u{0F3B}",
        "(": "\u{0F3C}",
        ")": "\u{0F3D}",
        "@": "\u{0F04}",
        "#": "\u{0F05}",
        "$": "\u{0F06}",
        "%": "\u{0F07}",
    ]

    // special characters: flag those if they occur out of context (m_special)
    static let special: Set<String> = [
        ".", "+", "-", "~", "^", "?", "`", "]",
    ]

    // superscripts: superscript => set of letters or stacks below (m_superscripts)
    static let superscripts: [String: Set<String>] = [
        "r": [
            "k", "g", "ng", "j", "ny", "t", "d", "n",
            "b", "m", "ts", "dz", "k+y", "g+y", "m+y", "b+w",
            "ts+w", "g+w",
        ],
        "l": [
            "k", "g", "ng", "c", "j", "t", "d", "p",
            "b", "h",
        ],
        "s": [
            "k", "g", "ng", "ny", "t", "d", "n", "p",
            "b", "m", "ts", "k+y", "g+y", "p+y", "b+y", "m+y",
            "k+r", "g+r", "p+r", "b+r", "m+r", "n+r",
        ],
    ]

    // subscripts => set of letters above (m_subscripts)
    static let subscripts: [String: Set<String>] = [
        "y": [
            "k", "kh", "g", "p", "ph", "b", "m", "r+k",
            "r+g", "r+m", "s+k", "s+g", "s+p", "s+b", "s+m",
        ],
        "r": [
            "k", "kh", "g", "t", "th", "d", "n", "p",
            "ph", "b", "m", "sh", "s", "h", "dz", "s+k",
            "s+g", "s+p", "s+b", "s+m", "s+n",
        ],
        "l": [
            "k", "g", "b", "r", "s", "z",
        ],
        "w": [
            "k", "kh", "g", "c", "ny", "t", "d", "ts",
            "tsh", "zh", "z", "r", "l", "sh", "s", "h",
            "g+r", "d+r", "ph+y", "r+g", "r+ts",
        ],
    ]

    // prefixes => set of consonants or stacks after (m_prefixes)
    static let prefixes: [String: Set<String>] = [
        "g": [
            "c", "ny", "t", "d", "n", "ts", "zh", "z",
            "y", "sh", "s",
        ],
        "d": [
            "k", "g", "ng", "p", "b", "m", "k+y", "g+y",
            "p+y", "b+y", "m+y", "k+r", "g+r", "p+r", "b+r",
        ],
        "b": [
            "k", "g", "c", "t", "d", "ts", "zh", "z",
            "sh", "s", "r", "l", "k+y", "g+y", "k+r", "g+r",
            "r+l", "s+l", "r+k", "r+g", "r+ng", "r+j", "r+ny", "r+t",
            "r+d", "r+n", "r+ts", "r+dz", "s+k", "s+g", "s+ng", "s+ny",
            "s+t", "s+d", "s+n", "s+ts", "r+k+y", "r+g+y", "s+k+y", "s+g+y",
            "s+k+r", "s+g+r", "l+d", "l+t", "k+l", "s+r", "z+l", "s+w",
        ],
        "m": [
            "kh", "g", "ng", "ch", "j", "ny", "th", "d",
            "n", "tsh", "dz", "kh+y", "g+y", "kh+r", "g+r",
        ],
        "'": [
            "kh", "g", "ch", "j", "th", "d", "ph", "b",
            "tsh", "dz", "kh+y", "g+y", "ph+y", "b+y", "kh+r", "g+r",
            "d+r", "ph+r", "b+r",
        ],
    ]

    // set of suffix letters (also some Skt letters often found in suffix position) (m_suffixes)
    static let suffixes: Set<String> = [
        "'", "g", "ng", "d", "n", "b", "m", "r",
        "l", "s", "N", "T", "-n", "-t",
    ]

    // suffix2 => set of letters before (m_suff2)
    static let suff2: [String: Set<String>] = [
        "s": [
            "g", "ng", "b", "m",
        ],
        "d": [
            "n", "r", "l",
        ],
    ]

    // 2nd suffixes allowed after the affixed "'" (pa'm, pa'ng) (m_affixedsuff2)
    static let affixedSuff2: Set<String> = [
        "ng", "m",
    ]

    // root letter index for very ambiguous three-stack syllables (m_ambiguous_key)
    static let ambiguousKey: [String: Int] = [
        "dgs": 1,
        "dms": 1,
        "dngs": 0,
        "'gs": 1,
        "'bs": 1,
        "mngs": 0,
        "mgs": 0,
        "bgs": 0,
        "dbs": 1,
    ]

    // suggested spelling for the ambiguous syllables (m_ambiguous_wylie)
    static let ambiguousWylie: [String: String] = [
        "dgs": "dgas",
        "dngs": "dangs",
        "dms": "dmas",
        "'gs": "'gas",
        "'bs": "'bas",
        "mngs": "mangs",
        "mgs": "mags",
        "bgs": "bags",
        "dbs": "dbas",
    ]

    // max length of the multi-letter tokens starting with each letter (m_tokens_start)
    static let tokensStart: [Unicode.Scalar: Int] = [
        "S": 2,
        "/": 2,
        "d": 4,
        "g": 3,
        "b": 3,
        "D": 3,
        "z": 2,
        "~": 3,
        "-": 4,
        "T": 2,
        "a": 2,
        "k": 2,
        "t": 3,
        "s": 2,
        "c": 2,
        "n": 2,
        "p": 2,
        "\r": 2,
    ]

    // tokens longer than one letter (m_tokens)
    static let multiTokens: Set<String> = [
        "-d+h", "dz+h", "-dh", "-sh", "-th", "D+h", "b+h", "d+h",
        "dzh", "g+h", "tsh", "~M`", "-I", "-d", "-i", "-n",
        "-t", "//", "Dh", "Sh", "Th", "ai", "au", "bh",
        "ch", "dh", "dz", "gh", "kh", "ng", "ny", "ph",
        "sh", "th", "ts", "zh", "~M", "~X", "\r\n",
    ]

    // normalizeSloppyWylie() replacement pairs (base[] / repl[] from initSloppyRepl), in order
    static let sloppyPairs: [(String, String)] = [
        ("\u{02BC}", "'"),
        ("\u{02B9}", "'"),
        ("\u{2018}", "'"),
        ("\u{2019}", "'"),
        ("\u{02BE}", "'"),
        ("x", "\\u0fbe"),
        ("X", "\\u0fbe"),
        ("...", "\\u0f0b\\u0f0b\\u0f0b"),
        (" (", "_("),
        (") ", ")_"),
        ("/ ", "/_"),
        (" 0", "_0"),
        (" 1", "_1"),
        (" 2", "_2"),
        (" 3", "_3"),
        (" 4", "_4"),
        (" 5", "_5"),
        (" 6", "_6"),
        (" 7", "_7"),
        (" 8", "_8"),
        (" 9", "_9"),
        ("_ ", "__"),
        ("G", "g"),
        ("K", "k"),
        ("C", "c"),
        ("B", "b"),
        (" b ", " ba "),
        ("Ts", "ts"),
        ("Dz", "dz"),
        ("Ny", "ny"),
        ("Ng", "ng"),
        (" m ", " ma "),
        (" m'i ", " ma'i "),
        (" b'i ", " ba'i "),
        ("P", "p"),
        ("L", "l"),
        ("Z", "z"),
        ("J", "j"),
        ("\u{FF08}", "("),
        ("\u{FF09}", ")"),
        ("\u{0F3C}", "("),
        ("\u{0F3D}", ")"),
        ("\u{FF1A}", ":"),
        ("H ", "H"),
        ("adm", "ad+m"),
    ]
}

// MARK: - Converter

private struct EwtsToUnicode {
    static let shared = EwtsToUnicode()

    // default constructor options: EwtsConverter() -> initWylie(true, true, false, true, EWTS)
    let check = true
    let checkStrict = true
    let fixSpacing = true

    // sloppy replacement pairs as scalar arrays, precomputed once
    static let sloppyBase: [[Unicode.Scalar]] = EwtsTables.sloppyPairs.map { Array($0.0.unicodeScalars) }
    static let sloppyRepl: [[Unicode.Scalar]] = EwtsTables.sloppyPairs.map { Array($0.1.unicodeScalars) }

    // MARK: helper functions to access the various hash tables
    // (Java HashMap.get(null) returns null, so these accept nil; non-ASCII never matches)

    private func lookup(_ table: [String: String], _ s: String?) -> String? {
        guard let s = s, s.isASCIIOnly else { return nil }
        return table[s]
    }

    private func consonant(_ s: String?) -> String? { return lookup(EwtsTables.consonant, s) }
    private func subjoined(_ s: String?) -> String? { return lookup(EwtsTables.subjoined, s) }
    private func vowel(_ s: String?) -> String? { return lookup(EwtsTables.vowel, s) }
    private func finalUni(_ s: String?) -> String? { return lookup(EwtsTables.finalUni, s) }
    private func finalClass(_ s: String?) -> String? { return lookup(EwtsTables.finalClass, s) }
    private func other(_ s: String?) -> String? { return lookup(EwtsTables.other, s) }

    private func inSet(_ set: Set<String>, _ s: String?) -> Bool {
        guard let s = s, s.isASCIIOnly else { return false }
        return set.contains(s)
    }

    private func inSetMap(_ map: [String: Set<String>], _ key: String?, _ member: String?) -> Bool {
        guard let key = key, key.isASCIIOnly, let tmpSet = map[key] else { return false }
        return inSet(tmpSet, member)
    }

    private func isSpecial(_ s: String) -> Bool { return inSet(EwtsTables.special, s) }
    private func isSuperscript(_ s: String) -> Bool { return s.isASCIIOnly && EwtsTables.superscripts[s] != nil }
    private func superscript(_ sup: String, _ below: String?) -> Bool { return inSetMap(EwtsTables.superscripts, sup, below) }
    private func isSubscript(_ s: String) -> Bool { return s.isASCIIOnly && EwtsTables.subscripts[s] != nil }
    // Java subscript(); renamed because `subscript` is a reserved word in Swift
    private func subscriptAllowed(_ sub: String, _ above: String?) -> Bool { return inSetMap(EwtsTables.subscripts, sub, above) }
    private func isPrefix(_ s: String) -> Bool { return s.isASCIIOnly && EwtsTables.prefixes[s] != nil }
    private func prefix(_ pref: String, _ after: String?) -> Bool { return inSetMap(EwtsTables.prefixes, pref, after) }
    private func isSuffix(_ s: String) -> Bool { return inSet(EwtsTables.suffixes, s) }
    private func isSuff2(_ s: String) -> Bool { return s.isASCIIOnly && EwtsTables.suff2[s] != nil }
    private func suff2(_ suff: String, _ before: String?) -> Bool { return inSetMap(EwtsTables.suff2, suff, before) }

    private func ambiguousKey(_ syll: String) -> Int? {
        return syll.isASCIIOnly ? EwtsTables.ambiguousKey[syll] : nil
    }

    private func ambiguousWylie(_ syll: String) -> String? {
        return lookup(EwtsTables.ambiguousWylie, syll)
    }

    // MARK: splitIntoTokens

    // split a string into Wylie tokens
    private static func splitIntoTokens(_ str: [Unicode.Scalar]) -> Tokens {
        var tokens: [String] = []
        tokens.reserveCapacity(str.count)
        var i = 0
        let maxlen = str.count

        TOKEN: while i < maxlen {
            let c = str[i]

            // if there are multi-char tokens starting with this char, try them
            if let mlo = EwtsTables.tokensStart[c] {
                for len in stride(from: mlo, to: 1, by: -1) {  // len = mlo ... 2
                    if i <= maxlen - len {
                        let tr = scalarsToString(str[i ..< i + len])
                        if tr.isASCIIOnly && EwtsTables.multiTokens.contains(tr) {
                            tokens.append(tr)
                            i += len
                            continue TOKEN
                        }
                    }
                }
            }

            // things starting with backslash are special
            if c == "\\" && i <= maxlen - 2 {
                if str[i + 1] == "u" && i <= maxlen - 6 {
                    tokens.append(scalarsToString(str[i ..< i + 6]))  // \uxxxx
                    i += 6
                } else if str[i + 1] == "U" && i <= maxlen - 10 {
                    tokens.append(scalarsToString(str[i ..< i + 10]))  // \Uxxxxxxxx
                    i += 10
                } else {
                    tokens.append(scalarsToString(str[i ..< i + 2]))  // \x
                    i += 2
                }
                continue TOKEN
            }

            // otherwise just take one char
            tokens.append(scalarsToString(CollectionOfOne(c)))
            i += 1
        }

        return Tokens(items: tokens)
    }

    // MARK: normalizeSloppyWylie

    // Java: str.replaceFirst("^\\s+", "") -- Java's \s is [ \t\n\x0B\f\r]
    private static func removeInitialSpaces(_ str: [Unicode.Scalar]) -> [Unicode.Scalar] {
        var i = 0
        while i < str.count {
            switch str[i].value {
            case 0x20, 0x09, 0x0A, 0x0B, 0x0C, 0x0D:
                i += 1
            default:
                return Array(str[i...])
            }
        }
        return []
    }

    // Apache commons StringUtils.replaceEach(text, searchList, replacementList): single pass,
    // at each position the earliest-listed search string that matches there wins; replaced
    // text is not searched again.
    private static func replaceEach(_ str: [Unicode.Scalar], _ base: [[Unicode.Scalar]], _ repl: [[Unicode.Scalar]]) -> [Unicode.Scalar] {
        var out: [Unicode.Scalar] = []
        out.reserveCapacity(str.count + 8)
        let n = str.count
        var i = 0
        SCAN: while i < n {
            for k in 0 ..< base.count {
                let b = base[k]
                if !b.isEmpty && i + b.count <= n && str[i ..< i + b.count].elementsEqual(b) {
                    out.append(contentsOf: repl[k])
                    i += b.count
                    continue SCAN
                }
            }
            out.append(str[i])
            i += 1
        }
        return out
    }

    // Java String.replace(CharSequence, CharSequence) for one literal pair.
    private static func replaceAll(_ str: [Unicode.Scalar], _ search: String, _ replacement: String) -> [Unicode.Scalar] {
        return replaceEach(str, [Array(search.unicodeScalars)], [Array(replacement.unicodeScalars)])
    }

    // Emulates str.replaceAll("(^|[^<excluded>])<target>", "$1<lower>"):
    // a target at the very start, or a target preceded by a character not in `excluded`,
    // is lowercased; matches are non-overlapping and consume the preceding character.
    private static func lowerAfter(_ str: [Unicode.Scalar], target: Unicode.Scalar, lower: Unicode.Scalar,
                                   excluded: Set<Unicode.Scalar>) -> [Unicode.Scalar] {
        var out: [Unicode.Scalar] = []
        out.reserveCapacity(str.count)
        let n = str.count
        var i = 0
        while i < n {
            if i == 0 && str[0] == target {
                out.append(lower)
                i = 1
                continue
            }
            if !excluded.contains(str[i]) && i + 1 < n && str[i + 1] == target {
                out.append(str[i])
                out.append(lower)
                i += 2
                continue
            }
            out.append(str[i])
            i += 1
        }
        return out
    }

    private static let vowelsH: Set<Unicode.Scalar> = ["a", "e", "i", "o", "u", "A", "I", "U"]
    private static let vowelsM: Set<Unicode.Scalar> = ["a", "e", "i", "o", "u", "A", "I", "U", "~"]

    // Adjusts the input string based on the idea that people often are sloppy when writing Wylie
    // (EwtsConverter.normalizeSloppyWylie).
    private static func normalizeSloppyWylie(_ input: [Unicode.Scalar]) -> [Unicode.Scalar] {
        var str = replaceEach(input, sloppyBase, sloppyRepl)
        // lower case H and M smartly:
        str = lowerAfter(str, target: "H", lower: "h", excluded: vowelsH)
        str = lowerAfter(str, target: "M", lower: "m", excluded: vowelsM)
        // convert S but not Sh:
        str = replaceAll(str, "Sh", "ZZZ")
        str = replaceAll(str, "S", "s")
        str = replaceAll(str, "ZZZ", "Sh")
        return str
    }

    // MARK: isCombining

    // Checks if a character is a Tibetan Unicode combining character.
    // (The second clause can never be true; kept as in the Java source.)
    private static func isCombining(_ x: UInt16) -> Bool {
        return (x > 0x0F71 && x < 0x0F84) || (x < 0x0F8D && x > 0x0FBC)
    }

    // MARK: toUnicode

    func toUnicode(_ input: String, sloppy: Bool) -> (text: String, warnings: [String]) {
        var warns: [String] = []
        var out: [UInt16] = []  // Java StringBuilder (UTF-16)
        var line = 1
        var units = 0

        var str = Array(input.unicodeScalars)

        // remove initial spaces if required
        if fixSpacing {
            str = EwtsToUnicode.removeInitialSpaces(str)
        }

        if sloppy {
            str = EwtsToUnicode.normalizeSloppyWylie(str)
        }

        // split into tokens
        let tokens = EwtsToUnicode.splitIntoTokens(str)
        var i = 0

        // iterate over the tokens
        ITER: while let t0 = tokens[i] {
            var t = t0

            // [non-tibetan text] : pass through, nesting brackets
            if t.eq("[") {
                var nesting = 1
                i += 1
                ESC: while let tn = tokens[i] {
                    t = tn
                    i += 1
                    if t.eq("[") {
                        nesting += 1
                    }
                    if t.eq("]") {
                        nesting -= 1
                    }
                    if nesting == 0 {
                        continue ITER
                    }

                    // handle unicode escapes and \1-char escapes within [comments]...
                    if t.startsWithScalars("\\u") || t.startsWithScalars("\\U") {
                        if let o = unicodeEscape(&warns, line, t) {
                            out.append(contentsOf: o)
                            continue ESC
                        }
                    }

                    let o: String
                    if t.startsWithScalars("\\") {
                        o = scalarsToString(t.unicodeScalars.dropFirst())
                    } else {
                        o = t
                    }

                    out.append(contentsOf: o.utf16)
                }

                warnl(&warns, line, "Unfinished [non-Converter stuff].")
                break ITER
            }

            // punctuation, numbers, etc
            if let o = other(t) {
                out.append(contentsOf: o.utf16)
                i += 1
                units += 1

                // collapse multiple spaces?
                if t.eq(" ") && fixSpacing {
                    while let tn = tokens[i], tn.eq(" ") {
                        i += 1
                    }
                }

                continue ITER
            }

            // vowels & consonants: process tibetan script up to a tsek, punctuation or line noise
            if vowel(t) != nil || consonant(t) != nil {
                let tb = toUnicodeOneTsekbar(tokens, i)
                var word = ""
                for j in 0 ..< tb.tokensUsed {
                    word += tokens[i + j] ?? ""
                }
                out.append(contentsOf: tb.uniString.utf16)
                i += tb.tokensUsed
                units += 1

                for w in tb.warns {
                    warnl(&warns, line, "\"" + word + "\": " + w)
                }

                continue ITER
            }

            // *** misc unicode and line handling stuff ***

            // ignore BOM and zero-width space
            if t.eq("\u{FEFF}") || t.eq("\u{200B}") {
                i += 1
                continue ITER
            }

            // \u, \U unicode characters
            if t.startsWithScalars("\\u") || t.startsWithScalars("\\U") {
                if let o = unicodeEscape(&warns, line, t) {
                    i += 1
                    out.append(contentsOf: o)
                    continue ITER
                }
            }

            // backslashed characters
            if t.startsWithScalars("\\") {
                out.append(contentsOf: scalarsToString(t.unicodeScalars.dropFirst()).utf16)
                i += 1
                continue ITER
            }

            // count lines
            if t.eq("\r\n") || t.eq("\n") || t.eq("\r") {
                line += 1
                out.append(contentsOf: t.utf16)
                i += 1

                // also eat spaces after newlines (optional)
                if fixSpacing {
                    while let tn = tokens[i], tn.eq(" ") {
                        i += 1
                    }
                }

                continue ITER
            }

            // stuff that shouldn't occur out of context: special chars and remaining [a-zA-Z]
            let c = t.unicodeScalars.first?.value ?? 0
            if isSpecial(t) || (c >= 0x61 && c <= 0x7A) || (c >= 0x41 && c <= 0x5A) {
                warnl(&warns, line, "Unexpected character \"" + t + "\".")
            }

            // anything else: pass through
            out.append(contentsOf: t.utf16)
            i += 1
        }

        if units == 0 {
            warn(&warns, "No Tibetan characters found!")
        }

        if checkStrict {
            if let first = out.first, EwtsToUnicode.isCombining(first) {
                warn(&warns, "String starts with combining character '" + String(decoding: [first], as: UTF16.self) + "'")
            }
        }

        return (String(decoding: out, as: UTF16.self), warns)
    }

    // does this string consist of only hexadecimal digits? (lowercase only, as in Java)
    private func validHex<S: Sequence>(_ t: S) -> Bool where S.Element == Unicode.Scalar {
        for c in t {
            let v = c.value
            if !((v >= 0x61 && v <= 0x66) || (v >= 0x30 && v <= 0x39)) {
                return false
            }
        }
        return true
    }

    // handle a Wylie unicode escape, \uxxxx or \Uxxxxxxxx; returns UTF-16 code units, or nil
    private func unicodeEscape(_ warns: inout [String], _ line: Int, _ t: String) -> [UInt16]? {
        let hex = t.unicodeScalars.dropFirst(2)
        if hex.isEmpty {
            return nil
        }

        if !validHex(hex) {
            warnl(&warns, line, "\"" + t + "\": invalid hex code.")
            return []
        }

        // Java: (char) Integer.parseInt(hex, 16) -- keeps the low 16 bits.
        // (Java throws NumberFormatException above 0x7fffffff; here it is just truncated too.)
        var value: UInt32 = 0
        for c in hex {
            let v = c.value
            let digit: UInt32 = (v >= 0x61) ? (v - 0x61 + 10) : (v - 0x30)
            value = (value &<< 4) | digit
        }
        return [UInt16(truncatingIfNeeded: value)]
    }

    // generate a warning (print_warnings is false: never printed)
    private func warn(_ warns: inout [String], _ str: String) {
        warns.append(str)
    }

    // warn with line number
    private func warnl(_ warns: inout [String], _ line: Int, _ str: String) {
        warn(&warns, "line " + String(line) + ": " + str)
    }

    // MARK: toUnicodeOneStack

    // Converts one stack's worth of Wylie into unicode, starting at the given index
    // within the array of tokens.
    // Assumes that the first available token is valid, and is either a vowel or a consonant.
    private func toUnicodeOneStack(_ tokens: Tokens, _ start: Int) -> WylieStack {
        let origI = start
        var i = start
        var t: String?
        var t2: String?
        var out = ""
        var warns: [String] = []

        var consonants = 0                   // how many consonants found
        var vowelFound: String? = nil        // any vowels (including a-chen)
        var vowelSign: String? = nil         // any vowel signs (that go under or above the main stack)
        var singleConsonant: String? = nil   // did we find just a single consonant?
        var plus = false                     // any explicit subjoining via '+'?
        var caret = 0                        // find any '^'?
        var finalFound: [String: String] = [:]  // keep track of finals (H, M, etc) by class

        // do we have a superscript?
        t = tokens[i]
        t2 = tokens[i + 1]
        if let tv = t, let t2v = t2, isSuperscript(tv) && superscript(tv, t2v) {

            if checkStrict {
                var next = consonantString(tokens, i + 1)
                if !superscript(tv, next) {
                    next = next.removingPlus()
                    warns.append("Superscript \"" + tv + "\" does not occur above combination \"" + next + "\".")
                }
            }

            out += consonant(tv) ?? ""
            consonants += 1
            i += 1
            while let tn = tokens[i], tn.eq("^") {
                caret += 1
                i += 1
            }
        }

        // main consonant + stuff underneath.
        // this is usually executed just once, but the "+" subjoining operator makes it come back here
        MAIN: while true {

            // main consonant (or a "a" after a "+")
            t = tokens[i]
            if consonant(t) != nil || (!out.isEmpty && subjoined(t) != nil) {
                let tv = t ?? ""  // non-nil here: a table lookup succeeded
                if !out.isEmpty {
                    out += subjoined(tv) ?? ""
                } else {
                    out += consonant(tv) ?? ""
                }
                i += 1

                if tv.eq("a") {
                    vowelFound = "a"
                } else {
                    consonants += 1
                    singleConsonant = tv
                }

                while let tn = tokens[i], tn.eq("^") {
                    caret += 1
                    i += 1
                }

                // subjoined: rata, yata, lata, wazur. there can be up two subjoined letters in a stack.
                var tPrev = tv
                for z in 0 ..< 2 {
                    t2 = tokens[i]

                    if let t2v = t2, isSubscript(t2v) {

                        // lata does not occur below multiple consonants
                        // (otherwise we mess up "brla" = "b.r+la")
                        if t2v.eq("l") && consonants > 1 {
                            break
                        }

                        // full stack checking (disabled by "+")
                        if checkStrict && !plus {
                            var prev = consonantStringBackwards(tokens, i - 1, origI)
                            if !subscriptAllowed(t2v, prev) {
                                prev = prev.removingPlus()
                                warns.append("Subjoined \"" + t2v + "\" not expected after \"" + prev + "\".")
                            }

                            // simple check only
                        } else if check {
                            if !subscriptAllowed(t2v, tPrev) && !(z == 1 && t2v.eq("w") && tPrev.eq("y")) {
                                warns.append("Subjoined \"" + t2v + "\"not expected after \"" + tPrev + "\".")
                            }
                        }

                        out += subjoined(t2v) ?? ""
                        i += 1
                        consonants += 1

                        while let tn = tokens[i], tn.eq("^") {
                            caret += 1
                            i += 1
                        }

                        tPrev = t2v  // Java: t = t2;

                    } else {
                        break
                    }
                }
            }

            // caret (^) can come anywhere in Wylie but in Unicode we generate it at the end of
            // the stack but before vowels if it came there (seems to be what OpenOffice expects),
            // or at the very end of the stack if that's how it was in the Wylie.
            if caret > 0 {
                if caret > 1 {
                    warns.append("Cannot have more than one \"^\" applied to the same stack.")
                }
                finalFound[finalClass("^") ?? "^"] = "^"
                out += finalUni("^") ?? ""
                caret = 0
            }

            // vowel(s)
            t = tokens[i]
            if let tv = t, vowel(tv) != nil {
                if out.isEmpty {
                    out += vowel("a") ?? ""
                }
                if !tv.eq("a") {
                    out += vowel(tv) ?? ""
                }
                i += 1
                vowelFound = tv
                if !tv.eq("a") {
                    vowelSign = tv
                }
            }

            // plus sign: forces more subjoining
            t = tokens[i]
            if let tv = t, tv.eq("+") {
                i += 1
                plus = true

                // sanity check: next token must be vowel or subjoinable consonant.
                t = tokens[i]
                guard let tn = t, vowel(tn) != nil || subjoined(tn) != nil else {
                    if check {
                        warns.append("Expected vowel or consonant after \"+\".")
                    }
                    break MAIN
                }

                // consonants after vowels doesn't make much sense but process it anyway
                if check {
                    if vowel(tn) == nil, let vs = vowelSign {
                        warns.append("Cannot subjoin consonant (" + tn + ") after vowel (" + vs + ") in same stack.")

                    } else if tn.eq("a"), let vs = vowelSign {
                        warns.append("Cannot subjoin a-chen (a) after vowel (" + vs + ") in same stack.")
                    }
                }

                continue MAIN
            }

            break MAIN
        }

        // final tokens
        t = tokens[i]
        while let tv = t, let klass = finalClass(tv) {
            let uni = finalUni(tv) ?? ""

            // check for duplicates
            if let found = finalFound[klass] {
                if found.eq(tv) {
                    warns.append("Cannot have two \"" + tv + "\" applied to the same stack.")
                } else {
                    warns.append("Cannot have \"" + tv + "\" and \"" + found + "\" applied to the same stack.")
                }
            } else {
                finalFound[klass] = tv
                out += uni
            }

            i += 1
            singleConsonant = nil
            t = tokens[i]
        }

        // if next is a dot "." (stack separator), skip it.
        if let tn = tokens[i], tn.eq(".") {
            i += 1
        }

        // if we had more than a consonant and no vowel, and no explicit "+" joining, backtrack and
        // return the 1st consonant alone
        if consonants > 1 && vowelFound == nil {
            if plus {
                if check {
                    warns.append("Stack with multiple consonants should end with vowel.")
                }
            } else {
                i = origI + 1
                consonants = 1
                singleConsonant = tokens[origI]
                out = consonant(singleConsonant) ?? ""
            }
        }

        // calculate "single consonant"
        if consonants != 1 || plus {
            singleConsonant = nil
        }

        // return the stuff as a WylieStack struct
        let isA = vowelFound.map { $0.eq("a") } ?? false
        return WylieStack(
            uniString: out,
            tokensUsed: i - origI,
            singleConsonant: vowelFound != nil ? nil : singleConsonant,
            singleConsA: isA ? singleConsonant : nil,
            warns: warns,
            visarga: finalFound["H"] != nil
        )
    }

    // MARK: toUnicodeOneTsekbar

    // Converts successive stacks of Wylie into unicode, starting at the given index
    // within the array of tokens.
    // Assumes that the first available token is valid, and is either a vowel or a consonant.
    private func toUnicodeOneTsekbar(_ tokens: Tokens, _ start: Int) -> WylieTsekbar {
        let origI = start
        var i = start
        var t = tokens[i]

        // variables for tracking the state within the syllable as we parse it
        var stack: WylieStack? = nil
        var prevCons: String? = nil
        var visarga = false

        // variables for checking the root letter, after parsing a whole tsekbar made of only single
        // consonants and one consonant with "a" vowel
        var checkRoot = true
        var consonants: [String] = []
        var rootIdx = -1

        var out = ""
        var warns: [String] = []

        // the type of token that we are expecting next in the input stream
        // - PREFIX : expect a prefix consonant, or a main stack
        // - MAIN   : expect only a main stack
        // - SUFF1  : expect a 1st suffix
        // - SUFF2  : expect a 2nd suffix
        // - NONE   : expect nothing (after a 2nd suffix)
        //
        // the state machine is actually more lenient than this, in that a "main stack" is allowed
        // to come at any moment, even after suffixes. this is because such syllables are sometimes
        // found in abbreviations or other places. basically what we check is that prefixes and
        // suffixes go with what they are attached to.
        //
        // valid tsek-bars end in one of these states: SUFF1, SUFF2, NONE
        var state = State.prefix

        // iterate over the stacks of a tsek-bar
        STACK: while let tv = t, vowel(tv) != nil || consonant(tv) != nil, !visarga {

            // translate a stack
            if let s = stack {
                prevCons = s.singleConsonant
            }
            let st = toUnicodeOneStack(tokens, i)
            stack = st
            i += st.tokensUsed
            t = tokens[i]
            out += st.uniString
            warns.append(contentsOf: st.warns)
            visarga = st.visarga

            if !check {
                continue STACK
            }

            // check for syllable structure consistency by iterating a simple state machine
            // - prefix consonant
            if state == .prefix, let sc = st.singleConsonant {
                consonants.append(sc)

                if isPrefix(sc) {
                    var next = t
                    if checkStrict {
                        next = consonantString(tokens, i)
                    }

                    if let n = next, !prefix(sc, n) {
                        let n2 = n.removingPlus()
                        warns.append("Prefix \"" + sc + "\" does not occur before \"" + n2 + "\".")
                    }

                } else {
                    warns.append("Invalid prefix consonant: \"" + sc + "\".")
                }
                state = .main

                // - main stack with vowel or multiple consonants
            } else if st.singleConsonant == nil {
                state = .suff1

                // keep track of the root consonant if it was a single cons with an "a" vowel
                if rootIdx >= 0 {
                    checkRoot = false
                } else if let sca = st.singleConsA {
                    consonants.append(sca)
                    rootIdx = consonants.count - 1
                }

                // - unexpected single consonant after prefix
            } else if state == .main {
                warns.append("Expected vowel after \"" + (st.singleConsonant ?? "") + "\".")

                // - 1st suffix
            } else if state == .suff1 {
                let sc = st.singleConsonant ?? ""
                consonants.append(sc)

                // check this one only in strict mode b/c it trips on lots of Skt stuff
                if checkStrict {
                    if !isSuffix(sc) {
                        warns.append("Invalid suffix consonant: \"" + sc + "\".")
                    }
                }

                state = .suff2

                // - 2nd suffix
            } else if state == .suff2 {
                let sc = st.singleConsonant ?? ""
                consonants.append(sc)
                if isSuff2(sc) {
                    if !suff2(sc, prevCons) {
                        warns.append("Second suffix \"" + sc + "\" does not occur after \"" + (prevCons ?? "null") + "\".")
                    }
                } else {
                    // handles pa'm, pa'ng
                    if !EwtsTables.affixedSuff2.contains(sc) || !(prevCons ?? "").eq("'") {
                        warns.append("Invalid 2nd suffix consonant: \"" + sc + "\".")
                    }
                }
                state = .noneState

                // - more crap after a 2nd suffix
            } else if state == .noneState {
                warns.append("Cannot have another consonant \"" + (st.singleConsonant ?? "") + "\" after 2nd suffix.")
            }
        }

        if state == .main, let s = stack, let sc = s.singleConsonant, isPrefix(sc) {
            warns.append("Vowel expected after \"" + sc + "\".")
        }

        // check root consonant placement only if there were no warnings so far, and the syllable
        // looks ambiguous. not many checks are needed here because the previous state machine
        // already takes care of most illegal combinations.
        if check && warns.isEmpty && checkRoot && rootIdx >= 0 {

            // 2 letters where each could be prefix/suffix: root is 1st
            if consonants.count == 2 && rootIdx != 0 && prefix(consonants[0], consonants[1])
                && isSuffix(consonants[1]) {
                warns.append("Syllable should probably be \"" + consonants[0] + "a" + consonants[1] + "\".")

                // 3 letters where 1st can be prefix, 2nd can be postfix before "s" and last is "s":
                // use a lookup table as this is completely ambiguous.
            } else if consonants.count == 3 && isPrefix(consonants[0]) && suff2("s", consonants[1])
                && consonants[2].eq("s") {
                var cc = consonants.joined()
                // typographical quotes
                cc = scalarsToString(cc.unicodeScalars.map { (s: Unicode.Scalar) -> Unicode.Scalar in
                    return (s == "\u{2018}" || s == "\u{2019}") ? "'" : s
                })
                if let expectKey = ambiguousKey(cc), expectKey != rootIdx {
                    warns.append("Syllable should probably be \"" + (ambiguousWylie(cc) ?? "null") + "\".")
                }
            }
        }

        // return the stuff as a WylieTsekbar struct
        return WylieTsekbar(uniString: out, tokensUsed: i - origI, warns: warns)
    }

    // MARK: consonantString / consonantStringBackwards

    // Looking from i onwards within tokens, returns as many consonants as it finds,
    // up to and not including the next vowel or punctuation. Skips the caret "^".
    // Returns: a string of consonants joined by "+" signs.
    private func consonantString(_ tokens: Tokens, _ start: Int) -> String {
        var out: [String] = []
        var i = start

        while let t = tokens[i] {
            i += 1
            if t.eq("+") || t.eq("^") {
                continue
            }
            if consonant(t) == nil {
                break
            }
            out.append(t)
        }

        return out.joined(separator: "+")
    }

    // Looking from i backwards within tokens, at most up to orig_i, returns as
    // many consonants as it finds, up to and not including the next vowel or
    // punctuation. Skips the caret "^".
    // Returns: a string of consonants (in forward order) joined by "+" signs.
    private func consonantStringBackwards(_ tokens: Tokens, _ start: Int, _ origI: Int) -> String {
        var out: [String] = []
        var i = start

        while i >= origI, let t = tokens[i] {
            i -= 1
            if t.eq("+") || t.eq("^") {
                continue
            }
            if consonant(t) == nil {
                break
            }
            out.insert(t, at: 0)
        }

        return out.joined(separator: "+")
    }
}
