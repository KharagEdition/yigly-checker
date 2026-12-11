import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Records requests and answers each with the next queued body (status 200).
private final class Recorder: @unchecked Sendable {
    var bodies: [String]
    private(set) var requests: [URLRequest] = []

    init(_ bodies: [String]) { self.bodies = bodies }

    func handle(_ request: URLRequest) async throws -> (Data, URLResponse) {
        requests.append(request)
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
        return (Data(bodies.removeFirst().utf8), response)
    }
}

final class ProfileTests: XCTestCase {

    private let utc = TimeZone(identifier: "UTC")!
    private let enUS = Locale(identifier: "en_US")

    private func client(_ recorder: Recorder) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                  transport: { try await recorder.handle($0) })
    }

    private func json(_ request: URLRequest?) throws -> [String: Any] {
        let body = try XCTUnwrap(request?.httpBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
    }

    // MARK: - Decoding

    func testDecodesMe() async throws {
        let recorder = Recorder([#"""
        {"success":true,"data":{"uid":"u1","email":"t@example.com","name":"Tashi","role":"user","groupId":null,
         "tier":"free","plan":"free","unlimited":false,"picture":null,
         "memberSince":"2026-03-14T08:00:00.000Z","needsOnboarding":false}}
        """#])
        let me = try await client(recorder).getMe()

        XCTAssertEqual(me.name, "Tashi")
        XCTAssertEqual(me.plan, "free")
        XCTAssertNil(me.picture)
        XCTAssertEqual(me.memberSinceText(locale: enUS, timeZone: utc), "Member since March 2026")
        XCTAssertEqual(recorder.requests.first?.httpMethod, "GET")
        XCTAssertNil(recorder.requests.first?.httpBody)
        XCTAssertEqual(recorder.requests.first?.url?.path, "/v1/user/me")
        XCTAssertEqual(recorder.requests.first?.value(forHTTPHeaderField: "Authorization"), "Bearer A1")
    }

    func testDecodesQuotaWithExtras() async throws {
        let recorder = Recorder([#"""
        {"success":true,"data":{"quota":{"plan":"free","unlimited":false,
         "words":{"unit":"words","plan":"free","period":"day","used":180,"limit":5000,"remaining":4820,
                  "maxChars":500,"resetAt":"2026-11-03T00:00:00.000Z","isExceeded":false,"usedToday":180,
                  "extras":{"used":40,"limit":200,"remaining":160,"isExceeded":false},
                  "tibetanSyllableWeight":3},
         "tier":"free","used":{"inputTokens":180,"outputTokens":0,"totalTokens":180},
         "limits":{"dailyTokens":5000,"maxRequestTokens":2000},"remaining":{"dailyTokens":4820},
         "resetAt":"2026-11-03T00:00:00.000Z","isExceeded":false}}}
        """#])
        let quota = try await client(recorder).getQuota()

        XCTAssertEqual(quota.plan, "free")
        XCTAssertEqual(quota.words?.remaining, 4820)
        XCTAssertEqual(quota.words?.extras, WordUsage.Extras(used: 40, limit: 200, remaining: 160, isExceeded: false))
        XCTAssertNotNil(quota.words?.resetDate)
        XCTAssertEqual(recorder.requests.first?.url?.path, "/v1/user/quota")
    }

    func testDecodesUnlimitedQuotaWithoutExtras() throws {
        let data = Data(#"""
        {"quota":{"plan":"premium","unlimited":true,
         "words":{"period":"month","used":12480,"limit":null,"remaining":null,"maxChars":5000,
                  "resetAt":"2026-12-01T00:00:00.000Z","isExceeded":false}}}
        """#.utf8)
        let quota = try JSONDecoder().decode(QuotaResponse.self, from: data).quota

        XCTAssertNil(quota.words?.extras)
        XCTAssertNil(quota.words?.limit)
        XCTAssertEqual(quota.words?.used, 12480)
    }

    func testDecodesNullProfile() async throws {
        let recorder = Recorder([#"{"success":true,"data":{"profile":null}}"#])
        let profile = try await client(recorder).getProfile()
        XCTAssertNil(profile)
    }

    func testDecodesFullProfile() async throws {
        let recorder = Recorder([#"""
        {"success":true,"data":{"profile":{"userId":"u1","ageGroup":"25_34","gender":"male","country":"IN",
         "region":"Dharamsala","occupation":"teacher","tibetanLevel":"fluent","writesFor":["school","work"],
         "heardFrom":"youtube",
         "preferences":{"rewriteStyle":"formal","translateTo":"english","autoCheck":false,"voiceSample":"Short and warm."},
         "consent":{"analytics":true,"marketing":false,"research":true,"consentedAt":"2026-11-01T00:00:00.000Z"},
         "createdAt":"2026-03-14T08:00:00.000Z","updatedAt":"2026-11-01T00:00:00.000Z","schemaVersion":1}}}
        """#])
        let profile = try await client(recorder).getProfile()

        XCTAssertEqual(profile?.writesFor, ["school", "work"])
        XCTAssertEqual(profile?.preferences?.rewriteStyle, "formal")
        XCTAssertEqual(profile?.preferences?.autoCheck, false)
        XCTAssertNil(profile?.preferences?.interfaceLanguage)
        XCTAssertEqual(profile?.consent?.research, true)
    }

    // MARK: - Patch encoding

    func testUpdateSendsOnlyTheChangedField() async throws {
        let recorder = Recorder([#"{"success":true,"data":{"profile":{"region":"Delhi","consent":{"analytics":true,"marketing":false,"research":false}}}}"#])

        let saved = try await client(recorder).updateProfile(ProfilePatch(region: "Delhi"))

        XCTAssertEqual(saved?.region, "Delhi")
        let request = recorder.requests.first
        XCTAssertEqual(request?.httpMethod, "PUT")
        XCTAssertEqual(request?.url?.path, "/v1/user/profile")
        XCTAssertEqual(request?.value(forHTTPHeaderField: "Content-Type"), "application/json")
        let body = try json(request)
        XCTAssertEqual(Array(body.keys), ["region"])
        XCTAssertEqual(body["region"] as? String, "Delhi")
    }

    func testPreferencesPatchIsNestedWithOnlyGivenKeys() throws {
        let data = try JSONEncoder().encode(ProfilePatch(preferences: .init(autoCheck: false)))
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])

        XCTAssertEqual(Array(body.keys), ["preferences"])
        let prefs = try XCTUnwrap(body["preferences"] as? [String: Any])
        XCTAssertEqual(Array(prefs.keys), ["autoCheck"])
        XCTAssertEqual(prefs["autoCheck"] as? Bool, false)
    }

    func testConsentAndArrayPatches() throws {
        let consent = try JSONEncoder().encode(ProfilePatch(consent: .init(research: true)))
        XCTAssertEqual(String(decoding: consent, as: UTF8.self), #"{"consent":{"research":true}}"#)

        // An emptied multi-choice is sent as [], not left out.
        let writes = try JSONEncoder().encode(ProfilePatch(writesFor: []))
        XCTAssertEqual(String(decoding: writes, as: UTF8.self), #"{"writesFor":[]}"#)

        XCTAssertTrue(ProfilePatch().isEmpty)
        XCTAssertFalse(ProfilePatch(gender: "female").isEmpty)
    }

    // MARK: - Plan cards

    private func words(period: String = "day", used: Int, limit: Int?, maxChars: Int?,
                       resetAt: String = "2026-11-03T00:00:00.000Z",
                       extras: WordUsage.Extras? = nil) -> WordUsage {
        WordUsage(period: period, used: used, limit: limit, remaining: limit.map { max(0, $0 - used) },
                  maxChars: maxChars, resetAt: resetAt, isExceeded: false, extras: extras)
    }

    func testFreeCards() {
        let quota = Quota(plan: "free", unlimited: false, words: words(
            used: 180, limit: 5000, maxChars: 500,
            extras: .init(used: 40, limit: 200, remaining: 160, isExceeded: false)))
        let summary = PlanSummary(quota: quota, locale: enUS, timeZone: utc)

        XCTAssertEqual(summary.plan.badge, "FREE")
        XCTAssertEqual(summary.cards, [
            .init(value: "4,820", label: "words left today", leftFraction: 0.964, caption: "of 5,000 a day"),
            .init(value: "160", label: "left for Rewrite, Translate, Write", leftFraction: 0.8, caption: "of 200 a day"),
            .init(value: "500", label: "characters per check", leftFraction: nil, caption: "Starter: 2,000"),
        ])
        XCTAssertEqual(summary.actions, [.upgrade, .comparePlans])
        // Newer ICU puts a narrow no-break space before AM.
        XCTAssertEqual(summary.resetCaption?.replacingOccurrences(of: "\u{202F}", with: " "),
                       "Resets daily at 12:00 AM")
    }

    func testFreeCardsWithoutExtrasSkipTheExtrasCard() {
        let quota = Quota(plan: "free", words: words(used: 5000, limit: 5000, maxChars: 500))
        let summary = PlanSummary(quota: quota, locale: enUS, timeZone: utc)

        XCTAssertEqual(summary.cards.map(\.label), ["words left today", "characters per check"])
        XCTAssertEqual(summary.cards.first?.value, "0")
        XCTAssertEqual(summary.cards.first?.leftFraction, 0)
    }

    func testStarterCards() {
        let quota = Quota(plan: "starter", unlimited: false, words: words(
            period: "month", used: 48_200, limit: 200_000, maxChars: 2000, resetAt: "2026-12-01T00:00:00.000Z"))
        let summary = PlanSummary(quota: quota, locale: enUS, timeZone: utc)

        XCTAssertEqual(summary.plan.badge, "STARTER")
        XCTAssertEqual(summary.cards, [
            .init(value: "151,800", label: "words left this month", leftFraction: 0.759,
                  caption: "of 200,000 · resets Dec 1"),
            .init(value: "2,000", label: "characters per check", leftFraction: nil, caption: "Premium: 5,000"),
        ])
        XCTAssertEqual(summary.actions, [.upgrade])
        XCTAssertEqual(summary.resetCaption, "Resets on Dec 1")
    }

    func testPremiumCards() {
        let quota = Quota(plan: "premium", unlimited: true, words: words(
            period: "month", used: 12_480, limit: nil, maxChars: 5000))
        let summary = PlanSummary(quota: quota, locale: enUS, timeZone: utc)

        XCTAssertEqual(summary.plan.badge, "PREMIUM")
        XCTAssertEqual(summary.cards, [
            .init(value: "Unlimited", label: "words", leftFraction: nil, caption: "12,480 used this month"),
            .init(value: "5,000", label: "characters per check", leftFraction: nil, caption: "Humanize: 3,000"),
        ])
        XCTAssertEqual(summary.actions, [])
        XCTAssertNil(summary.resetCaption)
    }

    // AND-IOS-2 / AND-IOS-21: the same cards as Android's planUsage.

    /// A Premium account is unlimited even when the server sends a (fair-use) word limit:
    /// never "999,999,999 left".
    func testPremiumWithAWordLimitStillShowsUnlimited() {
        let quota = Quota(plan: "premium", unlimited: false, words: words(
            period: "month", used: 300, limit: 999_999_999, maxChars: nil))
        let summary = PlanSummary(quota: quota, locale: enUS, timeZone: utc)
        XCTAssertEqual(summary.cards.first?.value, "Unlimited")
        XCTAssertEqual(summary.cards.last?.value, "5,000", "Premium's characters when the server doesn't say")
        XCTAssertFalse(summary.cards.contains { $0.value.contains("999") })
        XCTAssertEqual(summary.actions, [])
        XCTAssertNil(summary.resetCaption)
    }

    func testStarterShowsStarter() {
        let quota = Quota(plan: "starter", words: words(period: "month", used: 0, limit: 200_000, maxChars: nil))
        let summary = PlanSummary(quota: quota, locale: enUS, timeZone: utc)
        XCTAssertEqual(summary.plan, .starter)
        XCTAssertEqual(summary.plan.name, "Starter")
        XCTAssertEqual(summary.cards.last?.value, "2,000", "Starter's characters when the server doesn't say")
    }

    func testFreeCharactersDefaultTo500() {
        let quota = Quota(plan: "free", words: words(used: 0, limit: 5000, maxChars: nil))
        XCTAssertEqual(PlanSummary(quota: quota, locale: enUS, timeZone: utc).cards.last?.value, "500")
    }

    /// Wording follows the quota's period, not the plan.
    func testWordingFollowsThePeriod() {
        let daily = PlanSummary(quota: Quota(plan: "starter", words: words(period: "day", used: 0, limit: 1000, maxChars: 2000)),
                                locale: enUS, timeZone: utc)
        XCTAssertEqual(daily.cards.first?.label, "words left today")
        XCTAssertEqual(daily.cards.first?.caption, "of 1,000 a day")
        XCTAssertEqual(daily.resetCaption?.hasPrefix("Resets daily at"), true)

        let monthly = PlanSummary(quota: Quota(plan: "free", words: words(period: "month", used: 0, limit: 1000, maxChars: 500,
                                                                          resetAt: "2026-12-01T00:00:00.000Z")),
                                  locale: enUS, timeZone: utc)
        XCTAssertEqual(monthly.cards.first?.label, "words left this month")
        XCTAssertEqual(monthly.resetCaption, "Resets on Dec 1")
    }

    func testLeftIsKeptBetweenZeroAndTheLimit() {
        let over = WordUsage(period: "day", used: 0, limit: 100, remaining: 500, maxChars: 500, resetAt: nil, isExceeded: false)
        XCTAssertEqual(PlanSummary(quota: Quota(plan: "free", words: over), locale: enUS, timeZone: utc).cards.first?.value, "100")
        let under = WordUsage(period: "day", used: 0, limit: 100, remaining: -5, maxChars: 500, resetAt: nil, isExceeded: true)
        XCTAssertEqual(PlanSummary(quota: Quota(plan: "free", words: under), locale: enUS, timeZone: utc).cards.first?.value, "0")
    }

    func testUsedUpExtrasShowZeroUntilTheyComeBack() {
        let extras = WordUsage.Extras(used: 200, limit: 200, remaining: 7, isExceeded: true)
        let quota = Quota(plan: "free", words: words(used: 0, limit: 5000, maxChars: 500,
                                                     resetAt: "2026-11-03T00:00:00.000Z", extras: extras))
        let before = PlanSummary(quota: quota, locale: enUS, timeZone: utc,
                                 now: ISODate.parse("2026-11-02T12:00:00.000Z")!)
        XCTAssertEqual(before.cards[1].value, "0")
        let after = PlanSummary(quota: quota, locale: enUS, timeZone: utc,
                                now: ISODate.parse("2026-11-03T01:00:00.000Z")!)
        XCTAssertEqual(after.cards[1].value, "7")
    }

    func testUnknownPlanShowsAsFree() {
        XCTAssertEqual(PlanSummary.Plan("enterprise"), .free)
        XCTAssertEqual(PlanSummary.Plan(nil), .free)
        XCTAssertEqual(PlanSummary.Plan("STARTER"), .starter)
    }

    // MARK: - Shared preferences (app → keyboard)

    func testSharedStoreRoundTripsAndMerges() throws {
        let suite = "yigly-tests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = SharedPreferencesStore(defaults: defaults)

        XCTAssertNil(store.load())
        store.save(.init(rewriteStyle: "formal", translateTo: "english"))
        store.merge(.init(autoCheck: false))

        XCTAssertEqual(store.load(),
                       Profile.Preferences(rewriteStyle: "formal", translateTo: "english", autoCheck: false))
        store.clear()
        XCTAssertNil(store.load())
    }

    func testKeyboardDefaults() {
        let none = Profile.Preferences()
        XCTAssertEqual(none.tone, .simple)
        XCTAssertEqual(none.translateTarget(for: "Hello"), "bo")
        XCTAssertEqual(none.translateTarget(for: "བཀྲ་ཤིས་བདེ་ལེགས།"), "en")

        let prefs = Profile.Preferences(rewriteStyle: "academic", translateTo: "hindi")
        XCTAssertEqual(prefs.tone, .academic)
        XCTAssertEqual(prefs.translateTarget(for: "བཀྲ་ཤིས།"), "hindi")
        XCTAssertEqual(Profile.Preferences(translateTo: "english").translateTarget(for: nil), "en")
        XCTAssertEqual(Profile.Preferences(rewriteStyle: "bogus").tone, .simple)
    }

    func testSupportMailURL() {
        XCTAssertEqual(AppConfig.supportMailURL(subject: "Account deletion request")?.absoluteString,
                       "mailto:support@kharagedition.com?subject=Account%20deletion%20request")
    }
}
