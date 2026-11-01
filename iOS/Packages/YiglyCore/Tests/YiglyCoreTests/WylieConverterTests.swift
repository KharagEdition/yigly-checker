import XCTest
@testable import YiglyCore

/// Tests for the Swift port of ewts-converter's Wylie -> Unicode direction.
///
/// Vectors: Resources/ewts-test.txt, an unmodified copy of jsewts' test/test.txt
/// (Apache-2.0, see Resources/EWTS-TEST-LICENSE.txt), parsed the way jsewts' wylie.test.js does.
///
/// `WylieConverter.toTibetan` is strict EWTS plus curly-apostrophe folding; with that, every
/// vector in test.txt must match exactly, text and warning level.
final class WylieConverterTests: XCTestCase {

    private struct Vector {
        let lineNumber: Int
        let wylie: String
        let unicode: String
        /// Column 3 of test.txt. NOT a count: 0 = no warnings, 1 = warnings only with
        /// check_strict, 2 = warnings even without check_strict.
        let warnLevel: Int
    }

    // MARK: - helpers

    /// Compare code point by code point: Swift's String == uses canonical equivalence
    /// (e.g. U+0F73 == U+0F71 U+0F72), which would hide real differences.
    private func scalars(_ s: String) -> [UInt32] {
        return s.unicodeScalars.map { $0.value }
    }

    private func hex(_ s: String) -> String {
        return s.unicodeScalars.map { String(format: "U+%04X", $0.value) }.joined(separator: " ")
    }

    private func assertConverts(_ wylie: String, _ expected: String,
                                file: StaticString = #filePath, line: UInt = #line) {
        let got = WylieConverter.toTibetan(wylie)
        XCTAssertEqual(scalars(got), scalars(expected),
                       "Wylie (\(wylie)): expected \(expected) [\(hex(expected))], got \(got) [\(hex(got))]",
                       file: file, line: line)
    }

    /// Parses ewts-test.txt exactly like wylie.test.js: split on "\n", skip lines starting
    /// with "#", split on "\t", stop at the first line with fewer than 6 fields.
    private func loadVectors(file: StaticString = #filePath, line: UInt = #line) throws -> [Vector] {
        let url = try XCTUnwrap(
            Bundle.module.url(forResource: "ewts-test", withExtension: "txt", subdirectory: "Resources")
                ?? Bundle.module.url(forResource: "ewts-test", withExtension: "txt"),
            "ewts-test.txt not found in the test bundle", file: file, line: line)
        let data = try Data(contentsOf: url)
        let text = try XCTUnwrap(String(data: data, encoding: .utf8), file: file, line: line)

        var vectors: [Vector] = []
        let lines = text.components(separatedBy: "\n")
        for (index, l) in lines.enumerated() {
            if l.unicodeScalars.first == "#" { continue }
            let a = l.components(separatedBy: "\t")
            if a.count < 6 { break }
            vectors.append(Vector(lineNumber: index + 1, wylie: a[0], unicode: a[1], warnLevel: Int(a[2]) ?? -1))
        }
        return vectors
    }

    // MARK: - test.txt

    func testVectorFileParses() throws {
        XCTAssertEqual(try loadVectors().count, 210, "expected all 210 vectors of test.txt")
    }

    func testAllVectorsUnicode() throws {
        for v in try loadVectors() {
            let got = WylieConverter.toTibetan(v.wylie)
            XCTAssertEqual(scalars(got), scalars(v.unicode),
                           "test.txt line \(v.lineNumber): Wylie (\(v.wylie)): expected \(v.unicode) [\(hex(v.unicode))], got \(got) [\(hex(got))]")
        }
    }

    /// test.txt does not give a warning count, only a level (see `Vector.warnLevel`).
    /// The converter is strict (check = true, check_strict = true), so level 0
    /// must give no warnings and levels 1 and 2 must give at least one.
    func testAllVectorsWarningLevel() throws {
        for v in try loadVectors() {
            let warnings = WylieConverter.toTibetanWithWarnings(v.wylie).warnings
            switch v.warnLevel {
            case 0:
                XCTAssertTrue(warnings.isEmpty,
                              "test.txt line \(v.lineNumber): Wylie (\(v.wylie)): no warnings expected, got \(warnings)")
            case 1, 2:
                XCTAssertFalse(warnings.isEmpty,
                               "test.txt line \(v.lineNumber): Wylie (\(v.wylie)): warnings expected, got none")
            default:
                XCTFail("test.txt line \(v.lineNumber): unexpected warning level \(v.warnLevel)")
            }
        }
    }

    // MARK: - ewts-converter ConversionTest.java

    func testConversionTestJava() {
        assertConverts("pa'ng", "པའང")
        assertConverts("be’u'i'o", "བེའུའིའོ")
        assertConverts("pa'm", "པའམ")
        assertConverts("ga&", "ག྅")
        assertConverts("sO", "སཱོ")

        XCTAssertEqual(WylieConverter.toTibetanWithWarnings("pa'ng").warnings, [])
        XCTAssertEqual(WylieConverter.toTibetanWithWarnings("be’u'i'o").warnings, [])
        XCTAssertEqual(WylieConverter.toTibetanWithWarnings("pa'm").warnings, [])
    }

    // MARK: - common words

    func testCommonWords() {
        assertConverts("bkra shis", "བཀྲ་ཤིས")
        assertConverts("rgyal", "རྒྱལ")
        assertConverts("lha", "ལྷ")
        assertConverts("bsgrubs", "བསྒྲུབས")
        assertConverts("g.yag", "གཡག")
        assertConverts("gyag", "གྱག")
    }

    // MARK: - keyboard use

    /// Why Java's sloppy normalization is off: these must stay as typed.
    func testStrictModeKeepsKeyboardInputIntact() {
        assertConverts("moX", "\u{0F58}\u{0F7C}\u{0F37}")          // X is ༷, not ྾
        assertConverts("kaH ka", "\u{0F40}\u{0F7F}\u{0F0B}\u{0F40}") // tsheg kept after ཿ
        assertConverts("pa\u{2019}i", "པའི")                         // iOS smart apostrophe
        assertConverts("pa\u{2018}i", "པའི")
    }

    func testEmptyInput() {
        XCTAssertEqual(WylieConverter.toTibetan(""), "")
        XCTAssertEqual(WylieConverter.toTibetanWithWarnings("").warnings, ["No Tibetan characters found!"])
    }

    /// The keyboard re-converts its buffer on every keystroke, so every prefix of the input
    /// (including half-typed escapes and brackets) must convert without trapping.
    func testEveryPrefixConverts() {
        let inputs = [
            "bsgrubs", "g.yag", "oM aHhU~M` badzra gu ru pad+ma sid+dhi hU~M`:",
            "[comment\\u0020with embedded\\U00000020unicode escapes] a",
            "bla\\u0f20\\u0fc2", "\\uD83D\\uDE00", "\\U0001f600", "a\\", "\r\n  ka", "\u{FEFF}bla",
            "rgyal ba'i bstan pa//", "k?", "~M`", "-d+h", "^", "+", ".", "[", "]",
        ]
        for input in inputs {
            let scalars = Array(input.unicodeScalars)
            for n in 0 ... scalars.count {
                var view = String.UnicodeScalarView()
                view.append(contentsOf: scalars[0 ..< n])
                _ = WylieConverter.toTibetanWithWarnings(String(view))
            }
        }
    }

    func testUnicodeEscapes() {
        // lowercase hex only, as in the Java code
        assertConverts("\\u0f40", "\u{0F40}")
        XCTAssertEqual(WylieConverter.toTibetanWithWarnings("\\u0F40").warnings,
                       ["line 1: \"\\u0F40\": invalid hex code.", "No Tibetan characters found!"])
        // a surrogate pair written as two escapes combines like a Java UTF-16 StringBuilder
        assertConverts("\\ud83d\\ude00", "\u{1F600}")
    }
}
