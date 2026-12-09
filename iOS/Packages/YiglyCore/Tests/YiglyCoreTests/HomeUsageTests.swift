import Foundation
import XCTest
@testable import YiglyCore

/// Home's usage row: same text and rules as Android's `UsageRow` (HomeScreen.kt, WordUsage.kt).
final class HomeUsageTests: XCTestCase {
    let en = Locale(identifier: "en_US")
    let reset = "2026-12-10T00:00:00.000Z"
    let beforeReset = ISO8601DateFormatter().date(from: "2026-12-09T12:00:00Z")!
    let afterReset = ISO8601DateFormatter().date(from: "2026-12-10T01:00:00Z")!

    func words(_ period: String = "day", used: Int, limit: Int?, remaining: Int?,
               extras: WordUsage.Extras? = nil) -> WordUsage {
        WordUsage(period: period, used: used, limit: limit, remaining: remaining, maxChars: nil,
                  resetAt: reset, isExceeded: false, extras: extras)
    }

    func testFreeDailyWithExtras() throws {
        let quota = Quota(plan: "free", words: words(used: 300, limit: 5000, remaining: 4700,
                                                     extras: .init(used: 40, limit: 200, remaining: 160, isExceeded: false)))
        let usage = try XCTUnwrap(HomeUsage(quota: quota, locale: en, now: beforeReset))
        XCTAssertEqual(usage.planLabel, "Free plan")
        XCTAssertEqual(usage.words, "4,700 of 5,000 words left today")
        XCTAssertEqual(usage.usedFraction!, 0.06, accuracy: 0.0001)
        XCTAssertEqual(usage.extras, "Rewrite, Translate, Write: 160 of 200 words left today")
        XCTAssertFalse(usage.extrasLocked)
    }

    func testStarterMonthly() throws {
        let quota = Quota(plan: "starter", words: words("month", used: 48_200, limit: 200_000, remaining: 151_800))
        let usage = try XCTUnwrap(HomeUsage(quota: quota, locale: en))
        XCTAssertEqual(usage.planLabel, "Starter plan")
        XCTAssertEqual(usage.words, "48,200 of 200,000 words used this month")
        XCTAssertNil(usage.extras)
    }

    func testPremiumAndUnlimitedHaveNoBar() throws {
        let premium = try XCTUnwrap(HomeUsage(quota: Quota(plan: "premium", words: words(used: 9, limit: nil, remaining: nil)), locale: en))
        XCTAssertEqual(premium.words, "Unlimited words")
        XCTAssertNil(premium.usedFraction)
        let unlimited = try XCTUnwrap(HomeUsage(quota: Quota(plan: "free", unlimited: true, words: nil), locale: en))
        XCTAssertEqual(unlimited.planLabel, "Free plan")
        XCTAssertEqual(unlimited.words, "Unlimited words")
    }

    func testNoWordLimitAndNotUnlimitedShowsNothing() {
        XCTAssertNil(HomeUsage(quota: Quota(plan: "free", words: nil)))
        XCTAssertNil(HomeUsage(quota: Quota(plan: "starter", words: words(used: 0, limit: 0, remaining: 0))))
    }

    func testUsedUpExtrasShowZeroAndLockUntilTheReset() throws {
        let extras = WordUsage.Extras(used: 200, limit: 200, remaining: 5, isExceeded: true)
        let quota = Quota(plan: "free", words: words(used: 10, limit: 5000, remaining: 4990, extras: extras))
        let before = try XCTUnwrap(HomeUsage(quota: quota, locale: en, now: beforeReset))
        XCTAssertTrue(before.extrasLocked)
        XCTAssertEqual(before.extras, "Rewrite, Translate, Write: 0 of 200 words left today")
        let after = try XCTUnwrap(HomeUsage(quota: quota, locale: en, now: afterReset))
        XCTAssertFalse(after.extrasLocked)
        XCTAssertEqual(after.extras, "Rewrite, Translate, Write: 5 of 200 words left today")
    }

    func testRemainingIsNeverNegativeAndBarIsCapped() throws {
        let quota = Quota(plan: "free", words: words(used: 6000, limit: 5000, remaining: nil))
        let usage = try XCTUnwrap(HomeUsage(quota: quota, locale: en))
        XCTAssertEqual(usage.words, "0 of 5,000 words left today")
        XCTAssertEqual(usage.usedFraction, 1)
    }

    /// Every format the row uses is a key in en.lproj (the app translates them with `L`).
    func testFormatsAreKeys() throws {
        let table = try LocalizationParityTests.table("en")
        final class Recorder: @unchecked Sendable { var formats = Set<String>() }
        let recorder = Recorder()
        let record: TextFormat = { format, values in
            recorder.formats.insert(format)
            return TextFormatting.fill(format, values)
        }
        let extras = WordUsage.Extras(used: 0, limit: 200, remaining: 200, isExceeded: false)
        _ = HomeUsage(quota: Quota(plan: "free", words: words(used: 1, limit: 10, remaining: 9, extras: extras)), text: record)
        _ = HomeUsage(quota: Quota(plan: "starter", words: words("month", used: 1, limit: 10, remaining: 9)), text: record)
        _ = HomeUsage(quota: Quota(plan: "premium", words: nil), text: record)
        XCTAssertEqual(recorder.formats.count, 5)
        for format in recorder.formats {
            XCTAssertNotNil(table[format], "not a key in en.lproj: \(format)")
        }
        for message in [DocumentSession.notFoundMessage, DocumentSession.loadFailedMessage,
                        DocumentSession.saveFailedMessage, DocumentSession.deleteFailedMessage] {
            XCTAssertNotNil(table[message], "not a key in en.lproj: \(message)")
        }
        for status in [DocumentSession.SaveStatus.saving, .unsaved, .saved] {
            XCTAssertNotNil(table[status.title], "not a key in en.lproj: \(status.title)")
        }
        for tool in QuickTool.allCases {
            XCTAssertNotNil(table[tool.title], "not a key in en.lproj: \(tool.title)")
        }
    }
}
