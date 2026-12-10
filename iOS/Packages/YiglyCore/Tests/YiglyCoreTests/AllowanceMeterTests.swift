import Foundation
import XCTest
@testable import YiglyCore

/// The new plans' meter (`quota.allowance`, PAYMENTS-PLAN §8): decoding, text and bar, and that
/// Home and Profile stay as they were when the server sends no meter. Same cases as the web's
/// plan-display.allowance.test.ts.
final class AllowanceMeterTests: XCTestCase {
    let en = Locale(identifier: "en_US")
    let bo = Locale(identifier: "bo")

    let free = QuotaAllowance(plan: "free", shared: false, usedPercent: 40,
                              left: .init(englishWords: 3800, tibetanSyllables: 600))
    let starter = QuotaAllowance(plan: "starter", shared: true, usedPercent: 12,
                                 left: .init(englishWords: 1_100_000, tibetanSyllables: 91_666))

    func decode(_ json: String) throws -> Quota {
        try JSONDecoder().decode(QuotaResponse.self, from: Data(json.utf8)).quota
    }

    func words(_ period: String = "day", used: Int, limit: Int?) -> WordUsage {
        WordUsage(period: period, used: used, limit: limit, remaining: limit.map { $0 - used }, maxChars: nil,
                  resetAt: "2026-12-10T00:00:00.000Z", isExceeded: false,
                  extras: .init(used: 40, limit: 200, remaining: 160, isExceeded: false))
    }

    // MARK: - Decoding

    func testDecodesWithoutAllowance() throws {
        let quota = try decode(#"{"quota":{"plan":"free","words":{"period":"day","used":1,"limit":10,"remaining":9,"maxChars":500,"resetAt":null,"isExceeded":false}}}"#)
        XCTAssertNil(quota.allowance)
        XCTAssertEqual(quota.words?.remaining, 9)
    }

    func testDecodesAllowanceAndIgnoresExtraFields() throws {
        let quota = try decode("""
        {"quota":{"plan":"starter","words":{"period":"month","used":1,"limit":10,"remaining":9,"maxChars":2000,"resetAt":null,"isExceeded":false},
         "allowance":{"plan":"starter","shared":true,"usedPercent":12.5,"something":"new",
          "left":{"englishWords":1100000,"tibetanSyllables":91666,"a4Pages":{"english":2200,"tibetan":250}},
          "counters":[{"id":"all-month","language":"all","period":"month","unit":"u","used":1,"limit":2,"left":1,"resetAt":"2027-01-01T00:00:00.000Z","approxLeft":1}]}}}
        """)
        let allowance = try XCTUnwrap(quota.allowance)
        XCTAssertEqual(allowance.shared, true)
        XCTAssertEqual(allowance.usedPercent, 12.5)
        XCTAssertEqual(allowance.left, .init(englishWords: 1_100_000, tibetanSyllables: 91_666))
    }

    func testMalformedAllowanceIsDroppedNotFatal() throws {
        let quota = try decode(#"{"quota":{"plan":"free","allowance":{"plan":"free"}}}"#)
        XCTAssertNil(quota.allowance)
        XCTAssertEqual(quota.plan, "free")
        XCTAssertNil(try decode(#"{"quota":{"plan":"free","allowance":null}}"#).allowance)
    }

    // MARK: - Text and bar

    func testEnglishAndOrText() {
        XCTAssertEqual(AllowanceMeter(allowance: free, locale: en).text,
                       "≈ 3,800 English words and 600 Tibetan syllables left")
        XCTAssertEqual(AllowanceMeter(allowance: starter, locale: en).text,
                       "≈ 1,100,000 English words or 91,666 Tibetan syllables left")
    }

    func testTibetanDigitsWithoutSeparators() {
        let tibetan: TextFormat = { format, values in
            let bo = [AllowanceMeter.andFormat: "དབྱིན་ཡིག་ཚིག་ %1$@ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ %2$@ ཙམ་ལྷག་ཡོད།"]
            return TextFormatting.fill(bo[format] ?? format, values)
        }
        XCTAssertEqual(AllowanceMeter(allowance: free, locale: bo, text: tibetan).text,
                       "དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།")
        XCTAssertEqual(AllowanceMeter.number(1_100_000, locale: bo), "༡༡༠༠༠༠༠")
    }

    func testBarIsClamped() {
        XCTAssertEqual(AllowanceMeter(allowance: free).usedFraction, 0.4, accuracy: 0.0001)
        let over = QuotaAllowance(shared: false, usedPercent: 130, left: .init(englishWords: 0, tibetanSyllables: 0))
        XCTAssertEqual(AllowanceMeter(allowance: over).usedFraction, 1)
        let under = QuotaAllowance(shared: false, usedPercent: -5, left: .init(englishWords: 0, tibetanSyllables: 0))
        XCTAssertEqual(AllowanceMeter(allowance: under).usedFraction, 0)
    }

    func testNoAllowanceNoMeter() {
        XCTAssertNil(AllowanceMeter(quota: Quota(plan: "free", words: words(used: 1, limit: 10))))
    }

    // MARK: - Home and Profile

    func testHomeUsesTheMeter() throws {
        let quota = Quota(plan: "free", words: words(used: 300, limit: 5000), allowance: free)
        let usage = try XCTUnwrap(HomeUsage(quota: quota, locale: en))
        XCTAssertEqual(usage.planLabel, "Free plan")
        XCTAssertEqual(usage.words, "≈ 3,800 English words and 600 Tibetan syllables left")
        XCTAssertEqual(usage.usedFraction!, 0.4, accuracy: 0.0001)
        // Premium with a meter shows the meter, not "Unlimited words".
        let premium = try XCTUnwrap(HomeUsage(quota: Quota(plan: "premium", words: nil, allowance: free), locale: en))
        XCTAssertEqual(premium.words, "≈ 3,800 English words and 600 Tibetan syllables left")
    }

    func testHomeAndProfileUnchangedWithoutAllowance() throws {
        let home = try XCTUnwrap(HomeUsage(quota: Quota(plan: "free", words: words(used: 300, limit: 5000)), locale: en))
        XCTAssertEqual(home.words, "4,700 of 5,000 words left today")
        XCTAssertEqual(home.extras, "Rewrite, Translate, Write: 160 of 200 words left today")
        for plan in ["free", "starter", "premium"] {
            XCTAssertNil(PlanSummary(quota: Quota(plan: plan, words: words(used: 3, limit: 10)), locale: en).allowance)
        }
        let free = PlanSummary(quota: Quota(plan: "free", words: words(used: 300, limit: 5000)), locale: en)
        XCTAssertEqual(free.cards.count, 3)
        XCTAssertEqual(free.cards.first?.label, "words left today")
    }

    func testProfileMeterKeepsOnlyTheCharactersCard() {
        for plan in ["free", "starter", "premium"] {
            let usage = plan == "premium" ? words(used: 3, limit: nil) : words(used: 300, limit: 5000)
            let summary = PlanSummary(quota: Quota(plan: plan, words: usage, allowance: free), locale: en)
            XCTAssertEqual(summary.allowance?.text, "≈ 3,800 English words and 600 Tibetan syllables left", plan)
            XCTAssertEqual(summary.cards.map(\.label), ["characters per check"], plan)
        }
    }
}
