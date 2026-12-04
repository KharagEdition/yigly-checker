import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Records requests and answers every one with the same status.
final class RecordingTransport: @unchecked Sendable {
    private let lock = NSLock()
    private var recorded: [URLRequest] = []
    var status: Int
    var body: String

    init(status: Int = 202, body: String = #"{"success":true,"data":{"accepted":1}}"#) {
        self.status = status
        self.body = body
    }

    var requests: [URLRequest] {
        lock.lock()
        defer { lock.unlock() }
        return recorded
    }

    func handle(_ request: URLRequest) async throws -> (Data, URLResponse) {
        lock.lock()
        recorded.append(request)
        lock.unlock()
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
        return (Data(body.utf8), response)
    }

    func json(_ index: Int) throws -> [String: Any] {
        let body = try XCTUnwrap(requests[index].httpBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
    }
}

/// A clock the test moves by hand.
final class TestClock: @unchecked Sendable {
    var now = Date(timeIntervalSince1970: 1_800_000_000)
}

final class AnalyticsTests: XCTestCase {
    private var defaults: UserDefaults!
    private var suite: String!
    private let device = Analytics.Device(appVersion: "0.1.0", osVersion: "17.4.0",
                                          deviceModel: "iPhone15,2", locale: "en_US")

    override func setUp() {
        super.setUp()
        suite = "analytics-tests-\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    private func make(_ transport: RecordingTransport, clock: TestClock = TestClock(),
                      tokens: TokenStoring = MemoryTokenStore(), autoFlush: Bool = false,
                      canSend: @escaping () -> Bool = { true },
                      identified: @escaping () -> Bool = { true }) -> Analytics {
        let analytics = Analytics(defaults: defaults, now: { clock.now }, autoFlush: autoFlush)
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: tokens,
                            transport: { try await transport.handle($0) })
        analytics.configure(api: api, device: device, canSend: canSend, identified: identified)
        return analytics
    }

    func testSendsOneBatchWithTheSpecShape() async throws {
        let transport = RecordingTransport()
        let analytics = make(transport)

        analytics.track(.screenViewed, ["from": "home"], screen: "profile")
        analytics.track(.keyboardAction, ["action": "check"])
        analytics.track(.suggestionShown, ["count": 3, "language": "bo"])
        await analytics.flush()

        XCTAssertEqual(transport.requests.count, 1)
        XCTAssertEqual(transport.requests[0].url?.path, "/v1/events")
        XCTAssertEqual(transport.requests[0].httpMethod, "POST")
        let body = try transport.json(0)
        XCTAssertEqual(body["platform"] as? String, "ios")
        XCTAssertEqual(body["anonId"] as? String, defaults.string(forKey: Analytics.anonIdKey))
        XCTAssertEqual(body["appVersion"] as? String, "0.1.0")
        XCTAssertEqual(body["osVersion"] as? String, "17.4.0")
        XCTAssertEqual(body["deviceModel"] as? String, "iPhone15,2")
        XCTAssertEqual(body["locale"] as? String, "en_US")
        XCTAssertNotNil(body["sessionId"] as? String)

        let events = try XCTUnwrap(body["events"] as? [[String: Any]])
        XCTAssertEqual(events.map { $0["event"] as? String }, ["screen_viewed", "keyboard_action", "suggestion_shown"])
        XCTAssertEqual(events[0]["screen"] as? String, "profile")
        XCTAssertEqual((events[0]["props"] as? [String: Any])?["from"] as? String, "home")
        XCTAssertEqual((events[2]["props"] as? [String: Any])?["count"] as? Int, 3)
        XCTAssertNil(events[1]["screen"], "nil fields are left out (the server schema is strict)")
        let ids = events.compactMap { $0["eventId"] as? String }
        XCTAssertEqual(Set(ids).count, 3)
        XCTAssertTrue(ids.allSatisfy { UUID(uuidString: $0) != nil })
        XCTAssertTrue((events[0]["ts"] as? String)?.hasSuffix("Z") == true)
        XCTAssertEqual(analytics.queuedCount, 0)
    }

    func testAnonIdIsKeptInTheSharedDefaults() {
        let first = Analytics(defaults: defaults, autoFlush: false).anonId
        let second = Analytics(defaults: defaults, autoFlush: false).anonId
        XCTAssertEqual(first, second, "app and keyboard read the same App Group value")
        XCTAssertEqual(defaults.string(forKey: Analytics.anonIdKey), first)
    }

    func testSplitsIntoBatchesOfFifty() async throws {
        let transport = RecordingTransport()
        let analytics = make(transport)

        for _ in 0..<120 { analytics.track(.textCopied, ["feature": "translation"]) }
        await analytics.flush()

        let counts = try (0..<transport.requests.count).map { try (transport.json($0)["events"] as? [Any])?.count }
        XCTAssertEqual(counts, [50, 50, 20])
    }

    func testNewSessionAfterThirtyIdleMinutes() async throws {
        let transport = RecordingTransport()
        let clock = TestClock()
        let analytics = make(transport, clock: clock)

        analytics.track(.appOpened, ["cold_start": true])
        clock.now += 29 * 60
        analytics.track(.screenViewed, screen: "home")
        clock.now += 31 * 60
        analytics.track(.appOpened, ["cold_start": false])
        await analytics.flush()

        XCTAssertEqual(transport.requests.count, 2, "one batch per session")
        let first = try transport.json(0)
        let second = try transport.json(1)
        XCTAssertEqual((first["events"] as? [Any])?.count, 2)
        XCTAssertEqual((second["events"] as? [Any])?.count, 1)
        XCTAssertNotEqual(first["sessionId"] as? String, second["sessionId"] as? String)
        XCTAssertEqual(first["anonId"] as? String, second["anonId"] as? String)
    }

    func testFailedBatchIsRetriedOnceThenDropped() async {
        let transport = RecordingTransport(status: 500, body: "{}")
        let analytics = make(transport)

        analytics.track(.appOpened)
        await analytics.flush()
        XCTAssertEqual(transport.requests.count, 2)

        await analytics.flush()
        XCTAssertEqual(transport.requests.count, 2, "dropped after the retry")
    }

    func testDropsSilentlyWhenItCannotSend() async {
        let transport = RecordingTransport()
        let analytics = make(transport, canSend: { false })   // keyboard without Full Access

        analytics.track(.keyboardOpened)
        XCTAssertEqual(analytics.queuedCount, 0)
        await analytics.flush()
        XCTAssertTrue(transport.requests.isEmpty)
    }

    func testQueueKeepsTheNewestFiveHundred() {
        let analytics = make(RecordingTransport())
        for _ in 0..<520 { analytics.track(.screenViewed, screen: "home") }
        XCTAssertEqual(analytics.queuedCount, Analytics.queueLimit)
    }

    func testBearerOnlyWhenSignedIn() async {
        let signedIn = RecordingTransport()
        let a = make(signedIn, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))
        a.track(.appOpened)
        await a.flush()
        XCTAssertEqual(signedIn.requests.first?.value(forHTTPHeaderField: "Authorization"), "Bearer A1")

        let signedOut = RecordingTransport()
        let b = make(signedOut)
        b.track(.appOpened)
        await b.flush()
        XCTAssertNil(signedOut.requests.first?.value(forHTTPHeaderField: "Authorization"))
    }

    func testAtMostEveryThrottles() {
        let clock = TestClock()
        let analytics = make(RecordingTransport(), clock: clock)

        analytics.track(.keyboardOpened, atMostEvery: 600)
        clock.now += 300
        analytics.track(.keyboardOpened, atMostEvery: 600)
        XCTAssertEqual(analytics.queuedCount, 1)

        clock.now += 301
        analytics.track(.keyboardOpened, atMostEvery: 600)
        XCTAssertEqual(analytics.queuedCount, 2)
    }

    func testFlushesByItselfAtTwentyEvents() async throws {
        let transport = RecordingTransport()
        let analytics = make(transport, autoFlush: true)

        for _ in 0..<19 { analytics.track(.screenViewed, screen: "home") }
        try await Task.sleep(nanoseconds: 100_000_000)
        XCTAssertTrue(transport.requests.isEmpty)

        analytics.track(.screenViewed, screen: "home")
        for _ in 0..<100 where transport.requests.isEmpty {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        XCTAssertEqual(transport.requests.count, 1)
        XCTAssertEqual((try transport.json(0)["events"] as? [Any])?.count, 20)
    }

    func testEventNamesAreTheServersClientEvents() {
        // backend/src/analytics/event-names.ts — names iOS may send.
        let server: Set<String> = [
            "app_opened", "screen_viewed", "cta_clicked", "signup_started", "onboarding_age_selected",
            "profile_updated", "check_requested", "suggestion_shown", "suggestion_accepted",
            "suggestion_rejected", "tone_selected", "humanize_voice_selected", "translate_pair_selected",
            "text_copied", "document_created", "document_opened", "document_exported",
            "assistant_pill_shown", "assistant_pill_opened", "assistant_sheet_action",
            "assistant_permission_granted", "keyboard_enabled", "keyboard_opened", "keyboard_action",
            "ui_language_changed", "writing_language_selected", "paywall_viewed", "plan_selected",
            "purchase_started", "purchase_failed", "free_try_used", "free_try_limit_hit",
            "feedback_prompt_shown", "feedback_opened", "feedback_dismissed", "sign_in_method_selected",
            "error_shown",
        ]
        XCTAssertTrue(Set(AnalyticsEvent.allCases.map(\.rawValue)).isSubset(of: server))
    }

    // MARK: - Consent and identity (IOS-8)

    func testWithoutConsentBatchesHaveNoStoredIdOrDeviceFields() async throws {
        let transport = RecordingTransport()
        let analytics = make(transport, identified: { false })

        analytics.track(.screenViewed, screen: "sign_in")
        await analytics.flush()
        analytics.track(.screenViewed, screen: "sign_in")
        await analytics.flush()

        let first = try transport.json(0), second = try transport.json(1)
        XCTAssertNil(defaults.string(forKey: Analytics.anonIdKey), "no install id is stored")
        XCTAssertNotNil(first["anonId"] as? String)
        XCTAssertEqual(first["anonId"] as? String, second["anonId"] as? String, "one id per process")
        XCTAssertEqual(first["appVersion"] as? String, "0.1.0")
        XCTAssertNil(first["osVersion"])
        XCTAssertNil(first["deviceModel"])
        XCTAssertNil(first["locale"])
    }

    func testResetIdentityGivesANewAnonIdAndDropsTheQueue() async throws {
        let transport = RecordingTransport()
        let analytics = make(transport)
        let before = analytics.anonId
        analytics.track(.screenViewed, screen: "profile")

        analytics.resetIdentity()

        XCTAssertEqual(analytics.queuedCount, 0)
        XCTAssertNil(defaults.string(forKey: Analytics.anonIdKey))
        XCTAssertNotEqual(analytics.anonId, before)
    }

    func testOtherProcessPicksUpTheReset() {
        // The keyboard process keeps running while the app signs out.
        let app = Analytics(defaults: defaults, autoFlush: false)
        let keyboard = Analytics(defaults: defaults, autoFlush: false)
        let old = keyboard.anonId
        XCTAssertEqual(app.anonId, old)

        app.resetIdentity()

        XCTAssertNotEqual(keyboard.anonId, old, "not linked to the previous account")
        XCTAssertEqual(app.anonId, keyboard.anonId)
    }

    func testConsentIsUnknownUntilTheAppSavesIt() {
        let consent = AnalyticsConsent(defaults: defaults)
        XCTAssertFalse(consent.isGranted, "unknown counts as no")
        consent.save(true)
        XCTAssertTrue(AnalyticsConsent(defaults: defaults).isGranted, "the keyboard reads the app's copy")
        consent.save(false)
        XCTAssertFalse(consent.isGranted)
        consent.save(true)
        consent.clear()
        XCTAssertFalse(consent.isGranted, "cleared on sign-out")
        XCTAssertFalse(AnalyticsConsent(defaults: nil).isGranted)
    }

    /// AND-IOS-10: off until the user says yes, as on Android and the backend (`allowsPersonalData`).
    /// Before, no profile or no saved choice counted as on.
    func testProfileConsentIsOffUntilChosen() {
        XCTAssertFalse(Profile().analyticsConsent, "no profile: age unknown")
        XCTAssertFalse(Profile(ageGroup: "25_34").analyticsConsent, "no saved choice")
        XCTAssertFalse(Profile(ageGroup: "under_18").analyticsConsent)
        XCTAssertFalse(Profile(consent: .init(analytics: false, marketing: false, research: false)).analyticsConsent)
        XCTAssertTrue(Profile(ageGroup: "25_34",
                              consent: .init(analytics: true, marketing: false, research: false)).analyticsConsent)
        XCTAssertTrue(Profile(consent: .init(analytics: true, marketing: false, research: false)).analyticsConsent)
        XCTAssertFalse(Profile(ageGroup: "under_18",
                               consent: .init(analytics: true, marketing: false, research: false)).analyticsConsent,
                       "never under 18, as the backend")
    }

    func testPrivacySwitchesShowOffWhenNothingWasSaved() {
        XCTAssertEqual(Profile().shownConsent, .init(analytics: false, marketing: false, research: false))
        let saved = Profile.Consent(analytics: true, marketing: false, research: true)
        XCTAssertEqual(Profile(consent: saved).shownConsent, saved)
    }

    func testResearchSwitchIsLockedOffUnder18() {
        let saved = Profile.Consent(analytics: true, marketing: false, research: true)
        let adult = Profile(ageGroup: "25_34", consent: saved)
        XCTAssertFalse(adult.researchLocked)
        XCTAssertTrue(adult.shownConsent.research)

        let minor = Profile(ageGroup: "under_18", consent: saved)
        XCTAssertTrue(minor.researchLocked)
        XCTAssertFalse(minor.shownConsent.research, "never research under 18, as the backend")
        XCTAssertTrue(minor.shownConsent.analytics, "only research is forced off here")

        XCTAssertFalse(Profile().researchLocked, "no profile: not locked, shown off")
        XCTAssertFalse(Profile().shownConsent.research)
    }
}
