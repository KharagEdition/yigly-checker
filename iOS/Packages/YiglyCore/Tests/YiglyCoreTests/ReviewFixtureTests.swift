import Foundation
import XCTest
@testable import YiglyCore

/// Runs `shared/review-fixtures` (the rules that put a server's fixes onto the user's text,
/// shared with Desktop and the browser extension) against `CorrectionLocator` (audit AND-IOS-9).
///
/// `windows.json` is not run: the iOS keyboard sends the whole visible text (up to 5,000
/// characters), it never cuts a window out of a longer text.
final class ReviewFixtureTests: XCTestCase {

    private static var directory: URL {
        SharedFixtures.directory.deletingLastPathComponent().appendingPathComponent("review-fixtures")
    }

    private func cases(_ file: String) throws -> [JSON] {
        let data = try Data(contentsOf: Self.directory.appendingPathComponent(file))
        let cases = JSON(try JSONSerialization.jsonObject(with: data)).array
        XCTAssertFalse(cases.isEmpty, "\(file) has no cases")
        return cases
    }

    /// A fixture text: a string, or parts joined, where `{repeat, times}` repeats `repeat`.
    private func text(_ spec: JSON?) -> String {
        guard let spec else { return "" }
        if let s = spec.string { return s }
        return spec.array.map { part in
            part.string ?? String(repeating: part["repeat"]?.string ?? "", count: part["times"]?.int ?? 0)
        }.joined()
    }

    private struct Issue: Equatable, CustomStringConvertible {
        let id: Int
        let type: String
        let start: Int
        let end: Int
        /// UTF-16, so NFC and NFD spellings differ.
        let original: [UInt16]
        let replacement: [UInt16]

        init(id: Int, type: String, start: Int, end: Int, original: String, replacement: String) {
            self.id = id
            self.type = type
            self.start = start
            self.end = end
            self.original = Array(original.utf16)
            self.replacement = Array(replacement.utf16)
        }

        init(_ json: JSON) {
            self.init(id: json["id"]?.int ?? -1, type: json["type"]?.string ?? "", start: json["start"]?.int ?? -1,
                      end: json["end"]?.int ?? -1, original: json["original"]?.string ?? "",
                      replacement: json["replacement"]?.string ?? "")
        }

        var description: String {
            let o = String(decoding: original, as: UTF16.self)
            let r = String(decoding: replacement, as: UTF16.self)
            return "#\(id) \(type) \(start)..<\(end) [\(hex(o))] -> [\(hex(r))]"
        }
    }

    private func correction(_ json: JSON) -> GrammarCorrection {
        GrammarCorrection(errorType: json["error_type"]?.string ?? "", original: json["original"]?.string ?? "",
                          replacement: json["replacement"]?.string ?? "",
                          startIndex: json["start_index"]?.int ?? 0, endIndex: json["end_index"]?.int ?? 0,
                          explanation: "")
    }

    func testOffsets() throws {
        for c in try cases("offsets.json") {
            let name = c["name"]?.string ?? "?"
            let input = try XCTUnwrap(c["input"], name)
            let corrections = (input["corrections"]?.array ?? []).map(correction)
            let placed = CorrectionLocator.placeIndexed(corrections, serverText: input["serverText"]?.string ?? "",
                                                        in: text(input["text"]), sentFrom: input["windowStart"]?.int ?? 0)
            let got = placed.map {
                Issue(id: $0.id, type: $0.correction.errorType, start: $0.correction.startIndex,
                      end: $0.correction.endIndex, original: $0.correction.original,
                      replacement: $0.correction.replacement)
            }
            let expected = (c["expected"]?["issues"]?.array ?? []).map(Issue.init)
            XCTAssertEqual(got, expected, name)
        }
    }

    func testSafetyFilters() throws {
        for c in try cases("safety-filters.json") {
            let name = c["name"]?.string ?? "?"
            let original = c["input"]?["original"]?.string ?? ""
            let replacement = c["input"]?["replacement"]?.string ?? ""
            let expected = try XCTUnwrap(c["expected"], name)
            XCTAssertEqual(CorrectionLocator.acceptableReplacement(original: original, replacement: replacement),
                           expected["acceptableReplacement"]?.bool, "\(name): acceptableReplacement")
            XCTAssertEqual(CorrectionLocator.keepsListMarkers(original: original, replacement: replacement),
                           expected["keepsListMarkers"]?.bool, "\(name): keepsListMarkers")
            let fix = GrammarCorrection(errorType: "grammar", original: original, replacement: replacement,
                                        startIndex: 0, endIndex: 0, explanation: "")
            XCTAssertEqual(CorrectionLocator.isSafe(fix), expected["kept"]?.bool, "\(name): kept")
        }
    }

    /// Fixes found again after the user typed: within 40 units, overlaps dropped, id order.
    func testFollowEdits() throws {
        for c in try cases("follow-edits.json") {
            let name = c["name"]?.string ?? "?"
            let input = try XCTUnwrap(c["input"], name)
            let issues = (input["issues"]?.array ?? []).map(Issue.init)
            let items = issues.map { issue in
                CorrectionLocator.Item(id: issue.id, correction: GrammarCorrection(
                    errorType: "grammar", original: String(decoding: issue.original, as: UTF16.self),
                    replacement: String(decoding: issue.replacement, as: UTF16.self),
                    startIndex: issue.start, endIndex: issue.end, explanation: ""))
            }
            let got = CorrectionLocator.anchor(items, in: Array(text(input["text"]).utf16)).map {
                Issue(id: $0.id, type: $0.correction.errorType, start: $0.start, end: $0.end,
                      original: $0.original, replacement: $0.replacement)
            }
            let expected = (c["expected"]?["issues"]?.array ?? []).map(Issue.init)
            XCTAssertEqual(got, expected, name)
        }
    }
}
