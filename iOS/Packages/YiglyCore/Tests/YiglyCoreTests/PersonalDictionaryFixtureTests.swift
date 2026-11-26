import Foundation
import XCTest
@testable import YiglyCore

/// Every case of `shared/rule-fixtures/dictionary.json`, the contract of the personal dictionary
/// (the TypeScript in backend/src/utils/basic-check/dictionary.ts passes the same file). The
/// file is read from the repository (no copy), so a change to it is tested here at once.
final class PersonalDictionaryFixtureTests: XCTestCase {
    private static var fixtureURL: URL {
        var url = URL(fileURLWithPath: #filePath)
        // → YiglyCoreTests → Tests → YiglyCore → Packages → iOS → repository root
        for _ in 0..<6 { url.deleteLastPathComponent() }
        return url.appendingPathComponent("shared/rule-fixtures/dictionary.json")
    }

    private func fixtures() throws -> JSON {
        JSON(try JSONSerialization.jsonObject(with: Data(contentsOf: Self.fixtureURL)))
    }

    private func section(_ name: String) throws -> [JSON] {
        let cases = try XCTUnwrap(fixtures()[name], "no \(name) in the fixtures").array
        XCTAssertFalse(cases.isEmpty, "\(name) has no cases")
        return cases
    }

    func testValidate() throws {
        for c in try section("validate") {
            let input = try XCTUnwrap(c["input"]?.string)
            let result = PersonalDictionary.validate(input)
            if c["ok"]?.bool == true {
                XCTAssertEqual(result, .ok(word: try XCTUnwrap(c["word"]?.string),
                                           script: try XCTUnwrap(PersonalDictionary.Script(rawValue: c["script"]?.string ?? ""))),
                               "validate \(hex(input))")
            } else {
                XCTAssertEqual(result, .invalid(try XCTUnwrap(PersonalDictionary.Problem(rawValue: c["problem"]?.string ?? ""))),
                               "validate \(hex(input))")
            }
        }
    }

    func testWordFromSpan() throws {
        for c in try section("wordFromSpan") {
            let span = try XCTUnwrap(c["span"]?.string)
            XCTAssertEqual(PersonalDictionary.word(fromSpan: span), c["word"]?.string, "span \(span)")
        }
    }

    func testFind() throws {
        for c in try section("find") {
            let text = try XCTUnwrap(c["text"]?.string)
            let words = try XCTUnwrap(c["words"]?.strings)
            let expected = try XCTUnwrap(c["matches"]).array.map { m -> PersonalDictionary.Match in
                let parts = m.array
                return PersonalDictionary.Match(word: parts[2].string!, start: parts[0].int!, end: parts[1].int!)
            }
            XCTAssertEqual(PersonalDictionary.find(in: text, words: words), expected, c["name"]?.string ?? "")
        }
    }

    func testFilter() throws {
        for c in try section("filter") {
            let name = c["name"]?.string ?? ""
            let text = try XCTUnwrap(c["text"]?.string)
            let words = try XCTUnwrap(c["words"]?.strings)
            let edits = (c["corrections"]?.array ?? []).map {
                PersonalDictionary.Edit(start: $0["start_index"]?.int, end: $0["end_index"]?.int,
                                        replacement: $0["replacement"]?.string ?? "", groupId: $0["group_id"]?.string)
            }
            let keep = (c["keepCorrections"]?.array ?? []).compactMap(\.int)
            XCTAssertEqual(PersonalDictionary.keptCorrections(text, edits, words: words), keep, name)
            if let issues = c["possibleIssues"]?.array {
                let parsed = issues.map {
                    PersonalDictionary.Issue(start: $0["start_index"]?.int, end: $0["end_index"]?.int,
                                             options: $0["options"]?.strings ?? [])
                }
                let keepIssues = (c["keepPossible"]?.array ?? []).compactMap(\.int)
                XCTAssertEqual(PersonalDictionary.keptIssues(text, parsed, words: words), keepIssues, name)
            }
        }
    }

    /// The same cases through the `GrammarCorrection` filter the keyboard uses.
    func testFilterOnGrammarCorrections() throws {
        for c in try section("filter") {
            let text = try XCTUnwrap(c["text"]?.string)
            let words = try XCTUnwrap(c["words"]?.strings)
            let raw = c["corrections"]?.array ?? []
            // GrammarCorrection always has a span; the fixture's span-less case is covered above.
            guard raw.allSatisfy({ $0["start_index"]?.int != nil && $0["end_index"]?.int != nil }) else { continue }
            let corrections = raw.enumerated().map { i, e in
                GrammarCorrection(errorType: "spelling", original: "#\(i)", replacement: e["replacement"]?.string ?? "",
                                  startIndex: e["start_index"]!.int!, endIndex: e["end_index"]!.int!,
                                  explanation: "", groupId: e["group_id"]?.string)
            }
            let keep = (c["keepCorrections"]?.array ?? []).compactMap(\.int)
            XCTAssertEqual(PersonalDictionary.filter(corrections, in: text, words: words), keep.map { corrections[$0] },
                           c["name"]?.string ?? "")
        }
    }

    func testListOps() throws {
        for c in try section("listOps") {
            let result = PersonalDictionary.applyOps(try XCTUnwrap(c["words"]?.strings),
                                                     add: c["add"]?.strings ?? [], remove: c["remove"]?.strings ?? [],
                                                     max: try XCTUnwrap(c["max"]?.int))
            XCTAssertEqual(result.words, c["result"]?.strings, c["name"]?.string ?? "")
            let rejected = (c["rejected"]?.array ?? []).map {
                PersonalDictionary.Rejection(word: $0.array[0].string!, problem: PersonalDictionary.Problem(rawValue: $0.array[1].string!)!)
            }
            XCTAssertEqual(result.rejected, rejected, c["name"]?.string ?? "")
        }
    }

    func testDismissals() throws {
        for c in try section("dismissals") {
            var state = DictionaryDismissals()
            for step in try XCTUnwrap(c["steps"]).array.map(\.array) {
                let word = step[1].string!
                let now = Int64(step[3].double!)
                switch step[0].string! {
                case "dismiss": state = state.noting(word, textKey: step[2].string!, now: now)
                case "not_now": state = state.answering(word, .notNow, now: now)
                case "never": state = state.answering(word, .never, now: now)
                case "add": state = state.answering(word, .add, now: now)
                default: XCTFail("unknown step \(step[0].string!)")
                }
            }
            for (word, offer) in try XCTUnwrap(c["offer"]).dictionary {
                XCTAssertEqual(state.shouldOffer(word), offer.bool, "\(c["name"]?.string ?? ""): \(word)")
            }
        }
    }

    /// Every section of the file is run above: a new section must get a test here too.
    func testEverySectionIsCovered() throws {
        let known: Set<String> = ["about", "validate", "wordFromSpan", "find", "filter", "listOps", "dismissals"]
        XCTAssertEqual(Set(try fixtures().dictionary.keys), known)
    }
}
