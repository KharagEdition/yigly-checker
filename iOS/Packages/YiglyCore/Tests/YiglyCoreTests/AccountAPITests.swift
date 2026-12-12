import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Account, documents, purchase verification and history recording.
final class AccountAPITests: XCTestCase {

    private var defaults: UserDefaults!
    private var history: HistoryStore!

    override func setUp() {
        super.setUp()
        defaults = UserDefaults(suiteName: "AccountAPITests.\(UUID().uuidString)")!
        history = HistoryStore(fileURL: FileManager.default.temporaryDirectory
                                   .appendingPathComponent("AccountAPITests-\(UUID().uuidString).json"),
                               settings: defaults, legacyDefaults: defaults)
    }

    override func tearDown() {
        history.clear()
        super.tearDown()
    }

    private func client(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                  transport: { try await stub.handle($0) }, history: history)
    }

    // Example from backend/src/modules/user/user.router.ts.
    private let quotaJSON = """
    {"success":true,"data":{"quota":{"tier":"free",
     "used":{"inputTokens":250,"outputTokens":150,"totalTokens":400},
     "limits":{"dailyTokens":500,"maxRequestTokens":500},
     "remaining":{"dailyTokens":100},
     "resetAt":"2026-03-06T00:00:00.000Z","isExceeded":false}}}
    """

    func testQuotaIsAGetWithBearerToken() async throws {
        let stub = StubTransport([(200, quotaJSON)])

        let quota = try await client(stub).quota()

        XCTAssertEqual(quota.tier, "free")
        XCTAssertFalse(quota.isPremium)
        XCTAssertEqual(quota.used.totalTokens, 400)
        XCTAssertEqual(quota.remaining.dailyTokens, 100)
        XCTAssertEqual(quota.fractionUsed, 0.8, accuracy: 0.0001)
        XCTAssertEqual(quota.resetDate, Date(timeIntervalSince1970: 1_772_755_200))
        let request = try XCTUnwrap(stub.requests.first)
        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertNil(request.httpBody)
        XCTAssertEqual(request.url?.path, "/v1/user/quota")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer A1")
    }

    func testPaidTierIsPremium() async throws {
        let stub = StubTransport([(200, quotaJSON.replacingOccurrences(of: "\"free\"", with: "\"paid\""))])
        let quota = try await client(stub).quota()
        XCTAssertTrue(quota.isPremium)
    }

    func testGetRefreshesOn401() async throws {
        let stub = StubTransport([
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#),
            (200, #"{"success":true,"data":{"accessToken":"A2"}}"#),
            (200, quotaJSON),
        ])

        _ = try await client(stub).quota()

        XCTAssertEqual(stub.requests.map { $0.httpMethod ?? "" }, ["GET", "POST", "GET"])
        XCTAssertEqual(stub.requests.last?.value(forHTTPHeaderField: "Authorization"), "Bearer A2")
    }

    func testStats() async throws {
        let stub = StubTransport([
            (200, #"{"success":true,"data":{"stats":{"documentCount":12,"totalWords":3840,"totalCorrections":47}}}"#),
        ])
        let stats = try await client(stub).stats()
        XCTAssertEqual(stats, UserStats(documentCount: 12, totalWords: 3840, totalCorrections: 47))
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/user/stats")
    }

    func testDocumentsNewestFirstAndDelete() async throws {
        let stub = StubTransport([
            (200, """
            {"success":true,"data":{"documents":[
              {"id":"a","title":"Old","content":"x","preview":"x","lastEdited":1000,"corrections":0,"userId":"u"},
              {"id":"b","title":"New","content":"y","preview":"y","lastEdited":2000,"userId":"u"}]}}
            """),
            (200, #"{"success":true}"#),
        ])
        let api = client(stub)

        let documents = try await api.documents()
        try await api.deleteDocument(id: "b")

        XCTAssertEqual(documents.map(\.id), ["b", "a"])
        XCTAssertEqual(documents.first?.lastEditedDate, Date(timeIntervalSince1970: 2))
        XCTAssertNil(documents.first?.corrections)
        XCTAssertEqual(stub.requests.last?.httpMethod, "DELETE")
        XCTAssertEqual(stub.requests.last?.url?.path, "/v1/documents/b")
    }

    func testVerifyPurchaseSendsSignedTransaction() async throws {
        let stub = StubTransport([
            (200, #"{"success":true,"data":{"tier":"paid","tierExpiresAt":"2026-12-01T00:00:00Z"}}"#),
        ])
        let token = UUID(uuidString: "6F9619FF-8B86-D011-B42D-00C04FC964FF")!

        let result = try await client(stub).verifyAppStorePurchase(signedTransaction: "jws.payload.sig",
                                                                   appAccountToken: token)

        XCTAssertEqual(result.tier, "paid")
        let body = try XCTUnwrap(stub.requests.first?.httpBody)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: String])
        XCTAssertEqual(json["signedTransaction"], "jws.payload.sig")
        XCTAssertEqual(json["appAccountToken"], "6f9619ff-8b86-d011-b42d-00c04fc964ff")
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/billing/apple/verify")
    }

    func testMissingVerifyEndpointIsDetectable() async {
        let stub = StubTransport([
            (404, #"{"success":false,"error":{"code":"NOT_FOUND","message":"Route POST /v1/billing/apple/verify not found.","statusCode":404}}"#),
        ])
        do {
            _ = try await client(stub).verifyAppStorePurchase(signedTransaction: "jws", appAccountToken: nil)
            XCTFail("expected 404")
        } catch let error as APIError {
            XCTAssertTrue(error.isEndpointMissing)
            XCTAssertFalse(error.isQuotaOrPlanLimit)
        } catch {
            XCTFail("unexpected \(error)")
        }
    }

    // MARK: - History

    func testSuccessfulRequestsAreRecorded() async throws {
        let stub = StubTransport([
            (200, #"{"success":true,"data":{"translated":"Tashi delek","sourceLang":"bo","targetLang":"en"}}"#),
            (200, #"{"success":true,"data":{"tone":"formal","variations":["Good day.","Hello."]}}"#),
        ])
        let api = client(stub)

        _ = try await api.translate("བཀྲ་ཤིས་བདེ་ལེགས།", to: "en")
        _ = try await api.adjustTone("hi", tone: .formal)

        let entries = history.entries
        XCTAssertEqual(entries.map(\.kind), [.tone, .translate])
        XCTAssertEqual(entries[0].output, "Good day.")
        XCTAssertEqual(entries[0].detail, "formal")
        XCTAssertEqual(entries[1].input, "བཀྲ་ཤིས་བདེ་ལེགས།")
        XCTAssertEqual(entries[1].detail, "to en")
    }

    func testFailedRequestsAreNotRecorded() async {
        let stub = StubTransport([
            (429, #"{"success":false,"error":{"code":"TOKEN_QUOTA_EXCEEDED","message":"Daily limit.","statusCode":429}}"#),
        ])
        _ = try? await client(stub).humanize("text")
        XCTAssertTrue(history.entries.isEmpty)
    }

    func testHistoryOffRecordsNothing() {
        KeyboardSettings(defaults: defaults).saveHistory = false
        history.record(HistoryEntry(kind: .check, input: "a", output: "b"))
        XCTAssertTrue(history.entries.isEmpty)
    }

    func testHistoryCapsAndTrims() {
        for i in 0..<(HistoryStore.maxEntries + 5) {
            history.record(HistoryEntry(kind: .check, input: "\(i)", output: ""))
        }
        history.record(HistoryEntry(kind: .humanize, input: String(repeating: "a", count: 5000), output: "b"))

        let entries = history.entries
        XCTAssertEqual(entries.count, HistoryStore.maxEntries)
        XCTAssertEqual(entries[0].input.count, HistoryStore.maxTextLength)
        XCTAssertEqual(entries[1].input, "\(HistoryStore.maxEntries + 4)")
    }

    func testHistoryDeleteAndClear() {
        let first = HistoryEntry(kind: .check, input: "a", output: "b")
        history.record(first)
        history.record(HistoryEntry(kind: .tone, input: "c", output: "d"))

        history.delete(id: first.id)
        XCTAssertEqual(history.entries.map(\.input), ["c"])
        history.clear()
        XCTAssertTrue(history.entries.isEmpty)
    }

    // MARK: - Settings

    func testKeyboardSettingsDefaultsAndSharedKeys() {
        let settings = KeyboardSettings(defaults: defaults)
        XCTAssertEqual(settings.script, .tibetan)
        XCTAssertFalse(settings.wylie)
        XCTAssertTrue(settings.autocorrect)
        XCTAssertTrue(settings.keySound)
        XCTAssertTrue(settings.haptics)
        XCTAssertTrue(settings.saveHistory)

        settings.script = .english
        settings.wylie = true
        // Same keys TypingEngine reads.
        XCTAssertEqual(defaults.string(forKey: "script"), "english")
        XCTAssertTrue(defaults.bool(forKey: "wylie"))

        settings.keySound = false
        settings.haptics = false
        // Same keys the keyboard's key-feedback code reads.
        XCTAssertEqual(defaults.object(forKey: "soundEnabled") as? Bool, false)
        XCTAssertEqual(defaults.object(forKey: "hapticsEnabled") as? Bool, false)

        XCTAssertEqual(settings.keySoundChoice, .soft)
        settings.keySoundChoice = .pop
        XCTAssertEqual(defaults.string(forKey: "keySoundChoice"), "pop")
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults).choice, .pop)
    }

    @MainActor
    func testTypingEngineOpensWithAppSettings() async {
        let settings = KeyboardSettings(defaults: defaults)
        settings.script = .english
        settings.wylie = true

        let engine = TypingEngine(english: NoSuggestions(), settings: defaults)

        XCTAssertEqual(engine.script, .english)
        XCTAssertTrue(engine.wylie)
    }
}

private final class NoSuggestions: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}
