import Foundation
import XCTest
@testable import YiglyCore

/// The app and the keyboard show every string in English or Tibetan (`AppLanguage`, `L` in
/// iOS/Shared). This checks the two string tables against each other and against the code:
/// every key in both files, once, with the same `%@` / `%lld` placeholders; a real Tibetan value
/// for every key (bar a short allowlist); and every key the code asks for present.
///
/// The files are found from this file's path (like `SharedFixtures`), so `swift test` on Linux,
/// in Docker and in Xcode all read the one copy in iOS/Shared.
final class LocalizationParityTests: XCTestCase {

    /// Keys whose Tibetan value is the English text on purpose (brand, numbers only).
    static let sameInTibetan: Set<String> = ["Yigly Checker", "%lld / 2000"]

    static var iOSDirectory: URL {
        var url = URL(fileURLWithPath: #filePath)
        // LocalizationParityTests.swift → YiglyCoreTests → Tests → YiglyCore → Packages → iOS
        for _ in 0..<5 { url.deleteLastPathComponent() }
        return url
    }

    struct Entry { let key: String; let value: String }

    static func entries(_ language: String) throws -> [Entry] {
        let url = iOSDirectory.appendingPathComponent("Shared/\(language).lproj/Localizable.strings")
        let text = try String(contentsOf: url, encoding: .utf8)
        // Comments first, so a quote inside one can't start an entry.
        let noComments = text.replacingOccurrences(of: #"/\*[\s\S]*?\*/"#, with: "", options: .regularExpression)
        let regex = try NSRegularExpression(pattern: #""((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;"#)
        let range = NSRange(noComments.startIndex..., in: noComments)
        return regex.matches(in: noComments, range: range).map { match in
            let key = String(noComments[Range(match.range(at: 1), in: noComments)!])
            let value = String(noComments[Range(match.range(at: 2), in: noComments)!])
            return Entry(key: unescape(key), value: unescape(value))
        }
    }

    static func unescape(_ text: String) -> String {
        text.replacingOccurrences(of: #"\""#, with: "\"").replacingOccurrences(of: #"\n"#, with: "\n")
    }

    /// `%@`, `%lld`, `%1$@` … in order of position, `%%` left out.
    static func placeholders(_ text: String) -> [String] {
        let regex = try! NSRegularExpression(pattern: #"%(?:\d+\$)?(?:@|lld|ld|d|lf|f)"#)
        let range = NSRange(text.startIndex..., in: text)
        return regex.matches(in: text, range: range)
            .map { String(text[Range($0.range, in: text)!]) }
            .sorted()
    }

    static func table(_ language: String) throws -> [String: String] {
        Dictionary(try entries(language).map { ($0.key, $0.value) }, uniquingKeysWith: { first, _ in first })
    }

    // MARK: - The two files

    func testBothFilesHaveTheSameKeys() throws {
        let en = Set(try Self.entries("en").map(\.key))
        let bo = Set(try Self.entries("bo").map(\.key))
        XCTAssertGreaterThan(en.count, 300, "en.lproj was not read")
        XCTAssertEqual(en.subtracting(bo).sorted(), [], "missing in bo.lproj")
        XCTAssertEqual(bo.subtracting(en).sorted(), [], "missing in en.lproj")
    }

    func testNoDuplicateKeys() throws {
        for language in ["en", "bo"] {
            var seen = Set<String>()
            var duplicates: [String] = []
            for entry in try Self.entries(language) where !seen.insert(entry.key).inserted {
                duplicates.append(entry.key)
            }
            XCTAssertEqual(duplicates, [], "duplicate keys in \(language).lproj")
        }
    }

    func testPlaceholdersMatch() throws {
        let en = try Self.table("en")
        for entry in try Self.entries("bo") {
            XCTAssertEqual(Self.placeholders(entry.value), Self.placeholders(entry.key),
                           "bo placeholders differ for \"\(entry.key)\"")
            if let english = en[entry.key] {
                XCTAssertEqual(Self.placeholders(english), Self.placeholders(entry.key),
                               "en placeholders differ for \"\(entry.key)\"")
            }
        }
    }

    func testEnglishValuesAreTheirKeys() throws {
        for entry in try Self.entries("en") {
            XCTAssertEqual(entry.value, entry.key, "en.lproj: the value should be the key")
        }
    }

    func testTibetanValuesAreTranslated() throws {
        for entry in try Self.entries("bo") where !Self.sameInTibetan.contains(entry.key) {
            XCTAssertNotEqual(entry.value, entry.key, "bo.lproj still English: \"\(entry.key)\"")
            XCTAssertTrue(entry.value.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) },
                          "bo.lproj has no Tibetan for \"\(entry.key)\": \(entry.value)")
        }
    }

    // MARK: - Keys the code asks for

    /// `L("…")` and SwiftUI literals (`Text("…")`, `Button("…")`, …) in the app, the keyboard and
    /// Shared/ must have a key. Interpolated literals and `Text(verbatim:)` are skipped.
    func testLiteralKeysInTheSourcesExist() throws {
        let en = try Self.table("en")
        let regex = try NSRegularExpression(pattern:
            #"(?<![A-Za-z0-9_])(L|Text|Button|Label|Toggle|NavigationLink|navigationTitle|Section|LabeledContent|Link|Picker|confirmationDialog|accessibilityLabel)\(\s*"((?:[^"\\]|\\.)*)""#)
        var missing: [String] = []
        var checked = 0
        for folder in ["App", "Keyboard", "Shared"] {
            let base = Self.iOSDirectory.appendingPathComponent(folder)
            guard let files = FileManager.default.enumerator(at: base, includingPropertiesForKeys: nil) else { continue }
            for case let file as URL in files where file.pathExtension == "swift" {
                let source = try String(contentsOf: file, encoding: .utf8)
                let range = NSRange(source.startIndex..., in: source)
                for match in regex.matches(in: source, range: range) {
                    let literal = Self.unescape(String(source[Range(match.range(at: 2), in: source)!]))
                    if literal.contains(#"\("#) || literal.isEmpty { continue }
                    checked += 1
                    if en[literal] == nil { missing.append("\(file.lastPathComponent): \(literal)") }
                }
            }
        }
        XCTAssertGreaterThan(checked, 150, "the sources were not scanned")
        XCTAssertEqual(missing, [], "keys missing from en.lproj")
    }

    /// English messages and labels YiglyCore hands to the app, which shows them with `L` /
    /// `LMessage`: each must be a key.
    func testYiglyCoreTextsAreKeys() throws {
        let en = try Self.table("en")
        var texts: [String] = [
            AuthValidation.enterName, AuthValidation.checkEmail, AuthValidation.enterPassword,
            AuthValidation.shortPassword,
            AuthErrorMessages.wrongCredentials, AuthErrorMessages.emailInUse, AuthErrorMessages.weakPassword,
            AuthErrorMessages.invalidEmail, AuthErrorMessages.tooManyRequests, AuthErrorMessages.network,
            AuthErrorMessages.generic,
            AccountDeletion.unsupportedMessage, AccountDeletion.passwordPrompt,
            SavedDocument.loadErrorMessage(hadDocuments: true), SavedDocument.loadErrorMessage(hadDocuments: false),
            APIError.notSignedIn.errorDescription!, APIError.network("x").errorDescription!,
            APIError.decoding("x").errorDescription!,
            // The account deletion message with the address goes through the "%@" format key.
            "This account is turned off. Contact %@.",
        ]
        texts += RewriteStyle.allCases.map(\.title)
        texts += HumanizeChoice.allCases.map(\.title)
        texts += KeyboardColorTheme.allCases.map(\.title)
        texts += ClipboardKeep.allCases.map(\.title)
        texts += KeySound.allCases.map(\.title)
        texts += LandscapeLayout.allCases.map(\.title)
        texts += ClipboardKeep.allCases.map(\.emptyClipboardText)
        // Titles SettingsView passes to its PercentSlider rows (shown with `L`).
        texts += ["Keyboard height", "Height in landscape", "Key text size"]
        texts += Guides.all.map(\.title)
        texts += [PremiumFeatures.heading] + PremiumFeatures.lines
        let problems: [PersonalDictionary.Problem] = [.empty, .tooLong, .hasSpace, .mixedScript,
                                                      .unsupportedCharacter, .noLetter, .tooManySyllables, .listFull]
        texts += problems.map(DictionaryScreen.message(for:))
        for text in texts {
            XCTAssertNotNil(en[text], "not a key in en.lproj: \(text)")
        }
        XCTAssertEqual(AuthErrorMessages.userDisabled, "This account is turned off. Contact \(AppConfig.supportEmail).")
    }

    /// Every format `PlanSummary` and `memberSinceText` use is a key (the app translates them).
    func testPlanFormatsAreKeys() throws {
        let en = try Self.table("en")
        final class Recorder: @unchecked Sendable { var formats = Set<String>() }
        let recorder = Recorder()
        let record: TextFormat = { format, values in
            recorder.formats.insert(format)
            return TextFormatting.fill(format, values)
        }
        let utc = TimeZone(identifier: "UTC")!
        let reset = "2026-12-01T00:00:00.000Z"
        func words(_ period: String, limit: Int?, resetAt: String?, extras: WordUsage.Extras? = nil) -> WordUsage {
            WordUsage(period: period, used: 10, limit: limit, remaining: limit.map { max(0, $0 - 10) },
                      maxChars: nil, resetAt: resetAt, isExceeded: false, extras: extras)
        }
        let quotas: [Quota] = [
            Quota(plan: "premium", words: words("month", limit: nil, resetAt: nil)),
            Quota(plan: "premium", words: words("day", limit: nil, resetAt: nil)),
            Quota(plan: "starter", words: words("month", limit: 1000, resetAt: reset)),
            Quota(plan: "starter", words: words("month", limit: 1000, resetAt: nil)),
            Quota(plan: "free", words: words("day", limit: 1000, resetAt: reset,
                                             extras: .init(used: 0, limit: 200, remaining: 200, isExceeded: false))),
            // The new plans' meter, both wordings.
            Quota(plan: "free", words: words("day", limit: 1000, resetAt: reset),
                  allowance: .init(shared: false, usedPercent: 10, left: .init(englishWords: 1, tibetanSyllables: 2))),
            Quota(plan: "starter", words: words("month", limit: 1000, resetAt: reset),
                  allowance: .init(shared: true, usedPercent: 10, left: .init(englishWords: 1, tibetanSyllables: 2))),
        ]
        for quota in quotas {
            _ = PlanSummary(quota: quota, locale: Locale(identifier: "en_US"), timeZone: utc, text: record)
        }
        let me = Me(uid: "u", memberSince: reset)
        _ = me.memberSinceText(locale: Locale(identifier: "en_US"), timeZone: utc, text: record)
        XCTAssertGreaterThan(recorder.formats.count, 10)
        for format in recorder.formats.sorted() {
            XCTAssertNotNil(en[format], "PlanSummary format not in en.lproj: \(format)")
        }
    }

    // MARK: - Helpers the app relies on

    func testFillTextFormats() {
        XCTAssertEqual(TextFormatting.fill("of %@ a day", ["200"]), "of 200 a day")
        XCTAssertEqual(TextFormatting.fill("of %1$@ · resets %2$@", ["1,000", "Dec 1"]), "of 1,000 · resets Dec 1")
        XCTAssertEqual(TextFormatting.fill("%2$@ ནས་ %1$@", ["a", "b"]), "b ནས་ a")
        XCTAssertEqual(TextFormatting.fill("100%% sure", []), "100% sure")
        XCTAssertEqual(TextFormatting.fill("Unlimited", []), "Unlimited")
    }

    func testHistoryDetailIsReadBack() {
        func entry(_ kind: HistoryEntry.Kind, _ detail: String?) -> HistoryEntry {
            HistoryEntry(kind: kind, input: "a", output: "b", detail: detail)
        }
        XCTAssertEqual(entry(.check, "1 correction").parsedDetail, .corrections(1))
        XCTAssertEqual(entry(.check, "12 corrections").parsedDetail, .corrections(12))
        XCTAssertEqual(entry(.tone, "formal").parsedDetail, .tone("formal"))
        XCTAssertEqual(entry(.translate, "to bo").parsedDetail, .target("bo"))
        XCTAssertEqual(entry(.humanize, "natural").parsedDetail, .voice("natural"))
        XCTAssertEqual(entry(.check, "something else").parsedDetail, .other("something else"))
        XCTAssertNil(entry(.check, nil).parsedDetail)
    }

    /// The Account tab's Premium list (docs/billing/PAYMENTS-PLAN.md §2, Apple 3.1.3(f)): plain features
    /// only, in both languages: no price, link, website, call to buy, "cheaper" or "Unlimited".
    func testPremiumFeaturesArePlainText() throws {
        XCTAssertTrue(PremiumFeatures.shown(for: .free, inAppPurchasesEnabled: false))
        XCTAssertTrue(PremiumFeatures.shown(for: .starter, inAppPurchasesEnabled: false))
        XCTAssertFalse(PremiumFeatures.shown(for: .premium, inAppPurchasesEnabled: false))
        XCTAssertFalse(PremiumFeatures.shown(for: .free, inAppPurchasesEnabled: true))
        XCTAssertTrue((3...4).contains(PremiumFeatures.lines.count))
        let forbidden = try NSRegularExpression(
            pattern: #"https?:|www\.|\.com|website|buy|purchase|subscribe|upgrade|cheap|unlimited|price|[₹$€£]|དྲ་ཚིགས|ཚད་མེད"#,
            options: [.caseInsensitive])
        for language in ["en", "bo"] {
            let table = try Self.table(language)
            for key in [PremiumFeatures.heading] + PremiumFeatures.lines {
                let text = try XCTUnwrap(table[key], "\(language): missing \(key)")
                let range = NSRange(text.startIndex..., in: text)
                XCTAssertNil(forbidden.firstMatch(in: text, range: range), "\(language): \(text)")
            }
        }
    }

    /// The website link is Yigly Checker's site, not the Kharag Edition company site.
    func testWebsiteLinksPointAtYiglyChecker() {
        XCTAssertEqual(AppConfig.websiteURL.scheme, "https")
        XCTAssertEqual(AppConfig.websiteURL.host, "yiglychecker.kharagedition.com")
        XCTAssertEqual(AppConfig.termsURL.host, "kharagedition.github.io")
        XCTAssertEqual(AppConfig.privacyURL.host, "kharagedition.github.io")
    }
}
