import Foundation
import XCTest
@testable import YiglyCore

/// Translate's languages and its from/to pair (F4, docs/design/MOBILE-PARITY.md).
final class TranslationLanguagesTests: XCTestCase {

    /// shared/languages/languages.json, found from this file's path (like `SharedFixtures`).
    static func sharedList() throws -> (suggested: [String], languages: [[String: Any]]) {
        var url = URL(fileURLWithPath: #filePath)
        // TranslationLanguagesTests.swift → YiglyCoreTests → Tests → YiglyCore → Packages → iOS → repo
        for _ in 0..<6 { url.deleteLastPathComponent() }
        let data = try Data(contentsOf: url.appendingPathComponent("shared/languages/languages.json"))
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        return (try XCTUnwrap(json["suggested"] as? [String]), try XCTUnwrap(json["languages"] as? [[String: Any]]))
    }

    func testMatchesTheSharedLanguagesFile() throws {
        let shared = try Self.sharedList()
        XCTAssertEqual(TranslationLanguages.suggestedCodes, shared.suggested)
        XCTAssertEqual(TranslationLanguages.all.count, shared.languages.count)
        for (ours, theirs) in zip(TranslationLanguages.all, shared.languages) {
            XCTAssertEqual(ours.code, theirs["code"] as? String)
            XCTAssertEqual(ours.name, theirs["name"] as? String)
            XCTAssertEqual(ours.nativeName, theirs["nativeName"] as? String)
            XCTAssertEqual(ours.rtl, (theirs["rtl"] as? Bool) ?? false, ours.code)
        }
        XCTAssertEqual(Set(TranslationLanguages.all.map(\.code)).count, TranslationLanguages.all.count, "codes are unique")
    }

    func testSuggestedComeFirstInOrderAndHaveAppLanguageNames() {
        XCTAssertEqual(TranslationLanguages.suggested.map(\.code),
                       ["english", "tibetan", "hindi", "nepali", "chinese", "french", "spanish"])
        XCTAssertEqual(TranslationLanguages.suggested.compactMap(\.labelKey),
                       ["English", "Tibetan", "Hindi", "Nepali", "Chinese", "French", "Spanish"])
        XCTAssertNil(TranslationLanguages.language(code: "german")?.labelKey)
    }

    func testSearchMatchesEnglishAndNativeNamesIgnoringCaseAndAccents() {
        XCTAssertEqual(TranslationLanguages.search("").count, TranslationLanguages.all.count)
        XCTAssertEqual(TranslationLanguages.search("  ").count, TranslationLanguages.all.count)
        XCTAssertEqual(TranslationLanguages.search("tib").map(\.code), ["tibetan"])
        XCTAssertEqual(TranslationLanguages.search("བོད").map(\.code), ["tibetan"])
        XCTAssertEqual(TranslationLanguages.search("DEUTSCH").map(\.code), ["german"])
        XCTAssertTrue(TranslationLanguages.search("francais").map(\.code).contains("french"))
        XCTAssertEqual(TranslationLanguages.search("chinese").map(\.code), ["chinese", "chinese (traditional)"])
        XCTAssertEqual(TranslationLanguages.search("zzz"), [])
    }

    func testLookupAcceptsTheOldISOCodes() {
        XCTAssertEqual(TranslationLanguages.language(code: "bo")?.code, "tibetan")
        XCTAssertEqual(TranslationLanguages.language(code: "EN")?.code, "english")
        XCTAssertEqual(TranslationLanguages.language(code: "Nepali")?.code, "nepali")
        XCTAssertNil(TranslationLanguages.language(code: "klingon"))
        XCTAssertEqual(TranslationLanguages.tibetan.code, "tibetan")
        XCTAssertEqual(TranslationLanguages.english.code, "english")
    }

    // MARK: - Pair (Android AssistantController.defaultPair / selectSource / selectTarget / swap)

    func code(_ pair: TranslatePair?) -> String? { pair.map { "\($0.source.code)→\($0.target.code)" } }

    func testOpeningPair() {
        XCTAssertEqual(code(TranslatePair.opening(text: "Hello", translateTo: nil)), "english→tibetan")
        XCTAssertEqual(code(TranslatePair.opening(text: "བཀྲ་ཤིས།", translateTo: nil)), "tibetan→english")
        XCTAssertEqual(code(TranslatePair.opening(text: "བཀྲ་ཤིས།", translateTo: "hindi")), "tibetan→hindi")
        XCTAssertEqual(code(TranslatePair.opening(text: "Hello", translateTo: "english")), "english→tibetan")
        XCTAssertEqual(code(TranslatePair.opening(text: "Hello", translateTo: "nepali")), "english→nepali")
        XCTAssertEqual(code(TranslatePair.opening(text: "Hello", translateTo: "unknown")), "english→tibetan")
        XCTAssertEqual(code(TranslatePair.opening(text: "", translateTo: "bo")), "english→tibetan")
    }

    func testChoosingASideAndSwapping() throws {
        let pair = TranslatePair.opening(text: "Hello", translateTo: nil) // english → tibetan
        let hindi = try XCTUnwrap(TranslationLanguages.language(code: "hindi"))
        XCTAssertEqual(code(pair.choosingTarget(hindi)), "english→hindi")
        XCTAssertEqual(code(pair.choosingSource(hindi)), "hindi→tibetan")
        XCTAssertNil(pair.choosingSource(TranslationLanguages.english), "same language: no new request")
        XCTAssertNil(pair.choosingTarget(TranslationLanguages.tibetan))
        XCTAssertEqual(code(pair.choosingSource(TranslationLanguages.tibetan)), "tibetan→english", "picking the target swaps")
        XCTAssertEqual(code(pair.choosingTarget(TranslationLanguages.english)), "tibetan→english", "picking the source swaps")
        XCTAssertEqual(code(pair.swapped), "tibetan→english")
        XCTAssertEqual(pair.swapped.swapped, pair)
    }

    /// The suggested languages' names are keys in the app's string tables.
    func testSuggestedNamesAreKeys() throws {
        let table = try LocalizationParityTests.table("en")
        for key in TranslationLanguages.suggested.compactMap(\.labelKey) {
            XCTAssertNotNil(table[key], "not a key in en.lproj: \(key)")
        }
    }
}
