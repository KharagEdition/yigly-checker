import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Scripted transport: returns queued responses in order and records requests.
final class StubTransport: @unchecked Sendable {
    var responses: [(status: Int, body: String)]
    /// Header fields of every response.
    var headers: [String: String]?
    private(set) var requests: [URLRequest] = []

    init(_ responses: [(Int, String)], headers: [String: String]? = nil) {
        self.responses = responses.map { (status: $0.0, body: $0.1) }
        self.headers = headers
    }

    func handle(_ request: URLRequest) async throws -> (Data, URLResponse) {
        requests.append(request)
        let next = responses.removeFirst()
        let response = HTTPURLResponse(url: request.url!, statusCode: next.status,
                                       httpVersion: nil, headerFields: headers)!
        return (Data(next.body.utf8), response)
    }
}

final class APIClientTests: XCTestCase {

    private let grammarJSON = """
    {"success":true,"data":{"original":"She go to school.","corrected":"She goes to school.",
     "isCorrect":false,"language":"en","honorificRegister":"unknown",
     "corrections":[{"error_type":"grammar","original":"go","replacement":"goes",
       "start_index":4,"end_index":6,"explanation":"Subject-verb agreement.","confidence":0.9,"group_id":"go"}],
     "correctionGroups":[],"suggestions":[],"engine":"llm+diff",
     "summary":{"total":1,"byType":{"grammar":1}},
     "meta":{"model":"m","provider":"p","processingTimeMs":1}}}
    """

    private func client(_ stub: StubTransport, tokens: TokenStoring) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: tokens,
                  transport: { try await stub.handle($0) }, history: nil)
    }

    func testDecodesCheckV2AndSendsBearerToken() async throws {
        let stub = StubTransport([(200, grammarJSON)])
        let api = client(stub, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))

        let result = try await api.checkGrammar("She go to school.")

        XCTAssertEqual(result.corrected, "She goes to school.")
        XCTAssertEqual(result.corrections.first?.replacement, "goes")
        XCTAssertEqual(result.engine, "llm+diff")
        XCTAssertEqual(stub.requests.first?.value(forHTTPHeaderField: "Authorization"), "Bearer A1")
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/grammar/check-v2")
    }

    func testRefreshesOnceOn401ThenRetries() async throws {
        let stub = StubTransport([
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#),
            (200, #"{"success":true,"data":{"accessToken":"A2"}}"#),
            (200, grammarJSON),
        ])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        let api = client(stub, tokens: tokens)

        _ = try await api.checkGrammar("She go to school.")

        XCTAssertEqual(tokens.accessToken, "A2")
        XCTAssertEqual(stub.requests.map { $0.url!.path },
                       ["/v1/grammar/check-v2", "/v1/auth/refresh", "/v1/grammar/check-v2"])
        XCTAssertEqual(stub.requests.last?.value(forHTTPHeaderField: "Authorization"), "Bearer A2")
    }

    func testFailedRefreshSignsOut() async {
        let stub = StubTransport([
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#),
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"bad refresh","statusCode":401}}"#),
        ])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        let api = client(stub, tokens: tokens)

        do {
            _ = try await api.checkGrammar("x y z")
            XCTFail("expected notSignedIn")
        } catch {
            XCTAssertEqual(error as? APIError, .notSignedIn)
        }
        XCTAssertNil(tokens.accessToken)
    }

    func testMapsServerErrorEnvelope() async {
        let stub = StubTransport([
            (403, #"{"success":false,"error":{"code":"PREMIUM_REQUIRED","message":"The Humanizer is available on the Premium plan.","statusCode":403}}"#),
        ])
        let api = client(stub, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))

        do {
            _ = try await api.humanize("Some text that sounds robotic.")
            XCTFail("expected server error")
        } catch let error as APIError {
            XCTAssertTrue(error.isQuotaOrPlanLimit)
            XCTAssertEqual(error.errorDescription, "The Humanizer is available on the Premium plan.")
        } catch {
            XCTFail("unexpected \(error)")
        }
    }

    // MARK: - Quick check: 503 RULES_BUSY

    private let busyBody = #"{"success":false,"error":{"code":"RULES_BUSY","message":"The English rules are busy.","statusCode":503,"details":{"retryAfterSeconds":7}}}"#

    private func quickCheckError(_ stub: StubTransport) async -> Error? {
        let api = client(stub, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))
        do {
            _ = try await api.quickCheck("She go home after school.")
            return nil
        } catch {
            return error
        }
    }

    func testQuickCheckBusyReadsRetryAfterHeader() async {
        let error = await quickCheckError(StubTransport([(503, busyBody)], headers: ["Retry-After": "12"]))
        let busy = error as? RulesBusyError
        XCTAssertEqual(busy?.retryAfterSeconds, 12, "the header wins")
        XCTAssertEqual(busy?.error, .server(code: "RULES_BUSY", message: "The English rules are busy.", status: 503))
        XCTAssertEqual(busy?.errorDescription, "The English rules are busy.")
    }

    func testQuickCheckBusyFallsBackToTheBodyThenFiveSeconds() async {
        let fromBody = await quickCheckError(StubTransport([(503, busyBody)]))
        XCTAssertEqual((fromBody as? RulesBusyError)?.retryAfterSeconds, 7)
        let bad = await quickCheckError(StubTransport([(503, busyBody)], headers: ["Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT"]))
        XCTAssertEqual((bad as? RulesBusyError)?.retryAfterSeconds, 7, "a date header is not used")
        let bare = await quickCheckError(StubTransport([(503, #"{"success":false,"error":{"code":"RULES_BUSY","message":"busy"}}"#)]))
        XCTAssertEqual((bare as? RulesBusyError)?.retryAfterSeconds, 5)
        let huge = await quickCheckError(StubTransport([(503, busyBody)], headers: ["Retry-After": "999999"]))
        XCTAssertEqual((huge as? RulesBusyError)?.retryAfterSeconds, 300, "capped at 5 minutes")
    }

    func testOtherQuickCheckErrorsStayAPIErrors() async {
        let limited = await quickCheckError(StubTransport(
            [(429, #"{"success":false,"error":{"code":"RATE_LIMIT_EXCEEDED","message":"Slow down"}}"#)],
            headers: ["Retry-After": "60"]))
        XCTAssertEqual(limited as? APIError, .server(code: "RATE_LIMIT_EXCEEDED", message: "Slow down", status: 429))
        let down = await quickCheckError(StubTransport([(503, "<html>")]))
        XCTAssertEqual(down as? APIError, .server(code: "HTTP_503", message: "Server error (503).", status: 503))
    }

    func testNotSignedInWithoutToken() async {
        let stub = StubTransport([])
        let api = client(stub, tokens: MemoryTokenStore())
        do {
            _ = try await api.translate("hello", to: "bo")
            XCTFail("expected notSignedIn")
        } catch {
            XCTAssertEqual(error as? APIError, .notSignedIn)
        }
        XCTAssertTrue(stub.requests.isEmpty)
    }

    func testLoginStoresTokens() async throws {
        let stub = StubTransport([
            (200, #"{"success":true,"data":{"accessToken":"A","refreshToken":"R","user":{"uid":"u1","email":"a@b.c","name":"A","picture":""}}}"#),
        ])
        let tokens = MemoryTokenStore()
        let api = client(stub, tokens: tokens)

        let response = try await api.login(firebaseToken: "firebase-id-token")

        XCTAssertEqual(response.user?.uid, "u1")
        XCTAssertEqual(tokens.accessToken, "A")
        XCTAssertEqual(tokens.refreshToken, "R")
        XCTAssertNil(stub.requests.first?.value(forHTTPHeaderField: "Authorization"))
    }

    // Sign-out after the access token expired must still reach the backend with a valid token,
    // or the refresh token is never revoked.
    func testLogoutRefreshesOn401ThenRevokes() async {
        let stub = StubTransport([
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#),
            (200, #"{"success":true,"data":{"accessToken":"A2"}}"#),
            (200, #"{"success":true}"#),
        ])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        let api = client(stub, tokens: tokens)

        await api.logout()

        XCTAssertEqual(stub.requests.map { $0.url?.path }, ["/v1/auth/logout", "/v1/auth/refresh", "/v1/auth/logout"])
        XCTAssertEqual(stub.requests[0].value(forHTTPHeaderField: "Authorization"), "Bearer A1")
        XCTAssertEqual(stub.requests[2].value(forHTTPHeaderField: "Authorization"), "Bearer A2")
        XCTAssertNil(tokens.accessToken)
        XCTAssertNil(tokens.refreshToken)
    }

    func testLogoutClearsTokensWhenRefreshFails() async {
        let stub = StubTransport([
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#),
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"revoked","statusCode":401}}"#),
        ])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")

        await client(stub, tokens: tokens).logout()

        XCTAssertEqual(stub.requests.count, 2)
        XCTAssertNil(tokens.accessToken)
        XCTAssertNil(tokens.refreshToken)
    }

    func testLogoutWithoutSessionSendsNothing() async {
        let stub = StubTransport([])
        let tokens = MemoryTokenStore()

        await client(stub, tokens: tokens).logout()

        XCTAssertTrue(stub.requests.isEmpty)
    }
}

/// The opt-in to the server's rules answer when the AI is down (backend #271).
final class RulesFallbackAPITests: XCTestCase {
    private let rulesJSON = """
    {"success":true,"data":{"original":"ཀ་ཁ","corrected":"ཀ་ཁ།","isCorrect":false,"language":"bo",
     "corrections":[{"error_type":"punctuation","original":"ཁ","replacement":"ཁ།",
       "start_index":2,"end_index":3,"explanation":"","confidence":0.8}],
     "engine":"rules","fallback":"rules"}}
    """

    private final class Recorder: HistoryRecording, @unchecked Sendable {
        var entries: [HistoryEntry] = []
        func record(_ entry: HistoryEntry) { entries.append(entry) }
    }

    private func body(_ request: URLRequest?) throws -> [String: Any] {
        let data = try XCTUnwrap(request?.httpBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testReviewOptsInAndReadsTheRulesAnswer() async throws {
        let stub = StubTransport([(200, rulesJSON)])
        let history = Recorder()
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                            transport: { try await stub.handle($0) }, history: history)

        let result = try await api.checkGrammar("ཀ་ཁ", allowRulesFallback: true)

        XCTAssertEqual(try body(stub.requests.first)["allowRulesFallback"] as? Bool, true)
        XCTAssertTrue(result.isRulesFallback)
        XCTAssertEqual(result.corrections.count, 1)
        XCTAssertTrue(history.entries.isEmpty, "the AI did not check it: not a History entry")
    }

    func testOtherCallersDoNotOptIn() async throws {
        let stub = StubTransport([(200, """
        {"success":true,"data":{"original":"a b","corrected":"a b","isCorrect":true,"language":"en","corrections":[]}}
        """)])
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                            transport: { try await stub.handle($0) }, history: nil)

        let result = try await api.checkGrammar("a b")

        XCTAssertEqual(Set(try body(stub.requests.first).keys), ["text", "language"])
        XCTAssertFalse(result.isRulesFallback, "an older server leaves `fallback` out")
    }
}
