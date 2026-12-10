import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Timeout plan Step 1 on iOS: one Idempotency-Key per AI action, one silent repeat for a network
/// or AI-slow failure (same key, same body), 20 s for a short text, and the two messages.
final class AIRetryTests: XCTestCase {

    // MARK: - Fixtures

    private let grammarJSON = """
    {"success":true,"data":{"original":"She go to school.","corrected":"She goes to school.",
     "isCorrect":false,"language":"en","honorificRegister":"unknown",
     "corrections":[{"error_type":"grammar","original":"go","replacement":"goes",
       "start_index":4,"end_index":6,"explanation":"Subject-verb agreement.","confidence":0.9,"group_id":"go"}],
     "correctionGroups":[],"suggestions":[],"engine":"llm+diff",
     "summary":{"total":1,"byType":{"grammar":1}},
     "meta":{"model":"m","provider":"p","processingTimeMs":1}}}
    """

    private static func errorBody(_ code: String, _ status: Int, _ message: String = "x") -> String {
        #"{"success":false,"error":{"code":"\#(code)","message":"\#(message)","statusCode":\#(status)}}"#
    }

    /// No pause before the repeat, so the tests run fast.
    private let fast = AIRetryPolicy(repeatDelay: 0)

    private func client(_ transport: @escaping APIClient.Transport, policy: AIRetryPolicy? = nil,
                        keys: Counter? = nil) -> APIClient {
        let makeKey: @Sendable () -> String
        if let keys {
            makeKey = { "key-\(keys.next())" }
        } else {
            makeKey = { UUID().uuidString.lowercased() }
        }
        return APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                         tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                         transport: transport, history: nil,
                         makeIdempotencyKey: makeKey,
                         retryPolicy: policy ?? fast)
    }

    private func client(_ stub: StubTransport, policy: AIRetryPolicy? = nil, keys: Counter? = nil) -> APIClient {
        client({ try await stub.handle($0) }, policy: policy, keys: keys)
    }

    private func checkError(_ api: APIClient, _ text: String = "She go to school.") async -> Error? {
        do {
            _ = try await api.checkGrammar(text)
            return nil
        } catch {
            return error
        }
    }

    private static func ok(_ request: URLRequest, _ body: String) -> (Data, URLResponse) {
        (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!)
    }

    // MARK: - Time limit: 20 s for a short text, the old 30 s for a long one

    func testShortTextGets20SecondsLongTextKeeps30() {
        let policy = AIRetryPolicy.standard
        XCTAssertEqual(policy.timeLimit(forTextLength: 0), 20)
        XCTAssertEqual(policy.timeLimit(forTextLength: 500), 20)
        XCTAssertEqual(policy.timeLimit(forTextLength: 501), 30)
        XCTAssertEqual(policy.timeLimit(for: String(repeating: "a", count: 500)), 20)
        XCTAssertEqual(policy.timeLimit(for: String(repeating: "a", count: 501)), 30)
        XCTAssertEqual(policy.repeatDelay, 1)
    }

    func testLengthIsCountedInUTF16LikeTheOtherApps() {
        // "བསྒྲུབས" is one grapheme cluster per stack but 7 UTF-16 units; 72 of them are 504 units.
        let tibetan = String(repeating: "བསྒྲུབས", count: 72)
        XCTAssertLessThan(tibetan.count, 500)
        XCTAssertEqual(tibetan.utf16.count, 504)
        XCTAssertEqual(AIRetryPolicy.standard.timeLimit(for: tibetan), 30)
    }

    func testEachAttemptCarriesTheTimeLimitForTheTextsLength() async throws {
        let policy = AIRetryPolicy(shortTimeLimit: 7, longTimeLimit: 11, repeatDelay: 0)
        let stub = StubTransport([(200, grammarJSON), (200, grammarJSON)])
        let api = client(stub, policy: policy)
        _ = try await api.checkGrammar("She go to school.")
        _ = try await api.checkGrammar(String(repeating: "x", count: 501))
        XCTAssertEqual(stub.requests.map(\.timeoutInterval), [7, 11])
    }

    func testAnAttemptThatRunsPastTheLimitIsRepeated() async throws {
        let calls = Counter()
        let json = grammarJSON
        let api = client({ request in
            if calls.next() == 0 {
                // Hangs (a dead connection) until the client's limit cancels it.
                try await Task.sleep(nanoseconds: 10_000_000_000)
            }
            return AIRetryTests.ok(request, json)
        }, policy: AIRetryPolicy(shortTimeLimit: 0.05, longTimeLimit: 0.05, repeatDelay: 0))

        let started = Date()
        let result = try await api.checkGrammar("She go to school.")
        XCTAssertEqual(result.corrected, "She goes to school.")
        XCTAssertEqual(calls.next(), 2, "one attempt timed out, the repeat answered")
        XCTAssertLessThan(Date().timeIntervalSince(started), 5, "the limit did not stop the first attempt")
    }

    func testTwoAttemptsPastTheLimitSayCouldNotReachYigly() async {
        let calls = Counter()
        let api = client({ _ in
            _ = calls.next()
            try await Task.sleep(nanoseconds: 10_000_000_000)
            throw URLError(.unknown)
        }, policy: AIRetryPolicy(shortTimeLimit: 0.05, longTimeLimit: 0.05, repeatDelay: 0))

        let error = await checkError(api)
        XCTAssertEqual(error as? APIError, .unreachable)
        XCTAssertEqual((error as? LocalizedError)?.errorDescription, AIRetry.networkMessage)
        XCTAssertEqual(calls.next(), 2)
    }

    // MARK: - Which failures repeat

    func testNetworkAndAISlowFailuresRepeat() {
        let repeatable: [(Error, AIRetry.FailureKind)] = [
            (APIError.network("offline"), .network),
            (APIError.server(code: "HTTP_0", message: "x", status: 0), .network),
            (APIError.server(code: "HTTP_502", message: "x", status: 502), .aiSlow),
            (APIError.server(code: "HTTP_503", message: "x", status: 503), .aiSlow),
            (APIError.server(code: "HTTP_504", message: "x", status: 504), .aiSlow),
            (APIError.server(code: "AI_TIMEOUT", message: "x", status: 504), .aiSlow),
            (APIError.server(code: "AI_UNAVAILABLE", message: "x", status: 503), .aiSlow),
            (APIError.server(code: "AI_PROVIDER_ERROR", message: "x", status: 500), .aiSlow),
            (APIError.server(code: "AI_INVALID_RESPONSE", message: "x", status: 502), .aiSlow),
        ]
        for (error, kind) in repeatable {
            XCTAssertEqual(AIRetry.kind(of: error), kind, "\(error)")
            XCTAssertTrue(AIRetry.shouldRepeat(error, repeatsDone: 0, cancelled: false), "\(error)")
        }
    }

    func testOtherFailuresNeverRepeat() {
        let final: [Error] = [
            APIError.notSignedIn,
            APIError.decoding("x"),
            APIError.server(code: "INVALID_TOKEN", message: "x", status: 401),
            APIError.server(code: "WORD_LIMIT_REACHED", message: "x", status: 429, scope: "extras"),
            APIError.server(code: "RATE_LIMIT_EXCEEDED", message: "x", status: 429),
            APIError.server(code: "VALIDATION_ERROR", message: "x", status: 400),
            APIError.server(code: "PREMIUM_REQUIRED", message: "x", status: 403),
            APIError.server(code: "NOT_FOUND", message: "x", status: 404),
            APIError.server(code: "PAYLOAD_TOO_LARGE", message: "x", status: 413),
            APIError.server(code: "LANGUAGE_NOT_AVAILABLE", message: "x", status: 422),
            APIError.server(code: "INTERNAL", message: "x", status: 500),
            CancellationError(),
            URLError(.timedOut), // not yet mapped by the client: never seen by the decision
        ]
        for error in final {
            XCTAssertNil(AIRetry.kind(of: error), "\(error)")
            XCTAssertFalse(AIRetry.shouldRepeat(error, repeatsDone: 0, cancelled: false), "\(error)")
        }
    }

    func testRepeatsOnlyOnceAndNeverAfterACancel() {
        let error = APIError.network("offline")
        XCTAssertTrue(AIRetry.shouldRepeat(error, repeatsDone: 0, cancelled: false))
        XCTAssertFalse(AIRetry.shouldRepeat(error, repeatsDone: 1, cancelled: false))
        XCTAssertFalse(AIRetry.shouldRepeat(error, repeatsDone: 0, cancelled: true))
    }

    // MARK: - Messages after the repeat failed too

    func testFinalMessages() {
        XCTAssertEqual(AIRetry.finalError(APIError.network("offline")) as? APIError, .unreachable)
        XCTAssertEqual(APIError.unreachable.errorDescription,
                       "Couldn't reach Yigly. Check your connection and try again.")

        let slow = AIRetry.finalError(APIError.server(code: "AI_TIMEOUT", message: "server text", status: 504))
        XCTAssertEqual(slow as? APIError,
                       .server(code: "AI_TIMEOUT", message: "The AI was slow to answer. Please try again.", status: 504))
        let gateway = AIRetry.finalError(APIError.server(code: "HTTP_503", message: "Server error (503).", status: 503))
        XCTAssertEqual((gateway as? LocalizedError)?.errorDescription, AIRetry.aiSlowMessage)

        // Plan, sign-in and other messages stay as they are.
        let limit = APIError.server(code: "WORD_LIMIT_REACHED", message: "You have used today's words.",
                                    status: 429, scope: "extras")
        XCTAssertEqual(AIRetry.finalError(limit) as? APIError, limit)
        XCTAssertEqual(AIRetry.finalError(APIError.notSignedIn) as? APIError, .notSignedIn)
    }

    // MARK: - The client

    func testA504IsRepeatedOnceWithTheSameKeyBodyAndRequestId() async throws {
        let stub = StubTransport([(504, ""), (200, grammarJSON)])
        let api = client(stub)

        let result = try await api.checkGrammar("She go to school.")

        XCTAssertEqual(result.corrected, "She goes to school.")
        XCTAssertEqual(stub.requests.count, 2)
        let keys = stub.requests.map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
        XCTAssertNotNil(keys[0])
        XCTAssertEqual(keys[0], keys[1], "the repeat must send the same key")
        XCTAssertEqual(stub.requests[0].httpBody, stub.requests[1].httpBody, "the repeat must send the same body")
        XCTAssertEqual(stub.requests[0].value(forHTTPHeaderField: "X-Request-ID"),
                       stub.requests[1].value(forHTTPHeaderField: "X-Request-ID"))
        XCTAssertEqual(result.call?.requestId, stub.requests[0].value(forHTTPHeaderField: "X-Request-ID"))
    }

    func testTheKeyIsARandomUUIDNotTheText() async throws {
        let stub = StubTransport([(200, grammarJSON)])
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                            transport: { try await stub.handle($0) }, history: nil)
        _ = try await api.checkGrammar("She go to school.")
        let key = try XCTUnwrap(stub.requests.first?.value(forHTTPHeaderField: "Idempotency-Key"))
        XCTAssertNotNil(UUID(uuidString: key), key)
        XCTAssertEqual(key, key.lowercased())
    }

    func testAnAISlowCodeTwiceShowsTheAISlowMessage() async {
        let stub = StubTransport([
            (503, Self.errorBody("AI_UNAVAILABLE", 503, "The AI service is unavailable.")),
            (504, Self.errorBody("AI_TIMEOUT", 504, "The AI took too long.")),
        ])
        let error = await checkError(client(stub))
        XCTAssertEqual(stub.requests.count, 2, "exactly one repeat")
        XCTAssertEqual(error as? APIError,
                       .server(code: "AI_TIMEOUT", message: AIRetry.aiSlowMessage, status: 504))
    }

    func testNoConnectionTwiceShowsCouldNotReachYigly() async {
        let calls = Counter()
        let api = client({ _ in
            _ = calls.next()
            throw URLError(.notConnectedToInternet)
        })
        let error = await checkError(api)
        XCTAssertEqual(calls.next(), 2)
        XCTAssertEqual(error as? APIError, .unreachable)
        XCTAssertEqual((error as? LocalizedError)?.errorDescription, AIRetry.networkMessage)
    }

    func testADroppedConnectionThenAnAnswerSucceeds() async throws {
        let calls = Counter()
        let json = grammarJSON
        let api = client({ request in
            if calls.next() == 0 { throw URLError(.networkConnectionLost) }
            return AIRetryTests.ok(request, json)
        })
        let result = try await api.checkGrammar("She go to school.")
        XCTAssertEqual(result.corrected, "She goes to school.")
    }

    func testPlanLimitAuthAndValidationAreNotRepeated() async {
        let cases: [(Int, String)] = [
            (429, #"{"success":false,"error":{"code":"WORD_LIMIT_REACHED","message":"Limit.","statusCode":429,"details":{"scope":"extras"}}}"#),
            (400, Self.errorBody("VALIDATION_ERROR", 400)),
            (413, Self.errorBody("PAYLOAD_TOO_LARGE", 413)),
            (403, Self.errorBody("PREMIUM_REQUIRED", 403, "Premium.")),
            (500, Self.errorBody("INTERNAL", 500, "Oops.")),
        ]
        for (status, body) in cases {
            let stub = StubTransport([(status, body)])
            let error = await checkError(client(stub))
            XCTAssertEqual(stub.requests.count, 1, "\(status) must not repeat")
            // The server's own message is kept.
            XCTAssertNotEqual((error as? LocalizedError)?.errorDescription, AIRetry.aiSlowMessage, "\(status)")
            XCTAssertNotEqual(error as? APIError, .unreachable, "\(status)")
        }
        let limitStub = StubTransport([cases[0]])
        let limit = await checkError(client(limitStub))
        XCTAssertEqual((limit as? APIError)?.isExtrasLimit, true)
        XCTAssertEqual((limit as? APIError)?.errorDescription, "Limit.")
    }

    func testAnExpiredTokenRefreshesWithoutUsingTheRepeat() async throws {
        let stub = StubTransport([
            (401, Self.errorBody("INVALID_TOKEN", 401)),
            (200, #"{"success":true,"data":{"accessToken":"A2"}}"#),
            (502, ""),
            (200, grammarJSON),
        ])
        let result = try await client(stub).checkGrammar("She go to school.")
        XCTAssertEqual(result.corrected, "She goes to school.")
        XCTAssertEqual(stub.requests.map { $0.url!.path },
                       ["/v1/grammar/check-v2", "/v1/auth/refresh", "/v1/grammar/check-v2", "/v1/grammar/check-v2"])
        let keys = Set(stub.requests.filter { $0.url!.path.hasSuffix("check-v2") }
            .map { $0.value(forHTTPHeaderField: "Idempotency-Key") })
        XCTAssertEqual(keys.count, 1)
    }

    func testTryAgainIsANewActionWithANewKey() async {
        let stub = StubTransport([(503, ""), (503, ""), (200, grammarJSON)])
        let api = client(stub, keys: Counter())
        _ = await checkError(api)          // fails twice
        _ = await checkError(api)          // the user taps "Try again"
        XCTAssertEqual(stub.requests.map { $0.value(forHTTPHeaderField: "Idempotency-Key") },
                       ["key-0", "key-0", "key-1"])
    }

    func testACancelledActionIsNotRepeated() async {
        let calls = Counter()
        let api = client({ _ in
            _ = calls.next()
            try await Task.sleep(nanoseconds: 10_000_000_000)
            throw URLError(.cancelled)
        }, policy: AIRetryPolicy(repeatDelay: 0))
        let task = Task { try await api.checkGrammar("She go to school.") }
        try? await Task.sleep(nanoseconds: 300_000_000)
        task.cancel()
        _ = try? await task.value
        XCTAssertEqual(calls.next(), 1, "a cancel must not be repeated")
    }

    func testTheRepeatWaitsTheDelay() async throws {
        let stub = StubTransport([(502, ""), (200, grammarJSON)])
        let api = client(stub, policy: AIRetryPolicy(repeatDelay: 0.2))
        let started = Date()
        _ = try await api.checkGrammar("She go to school.")
        XCTAssertGreaterThanOrEqual(Date().timeIntervalSince(started), 0.19)
    }

    /// Every AI action sends a key; the rules-only quick check and other calls do not.
    func testEveryAIActionSendsAnIdempotencyKey() async {
        let stub = StubTransport(Array(repeating: (400, Self.errorBody("VALIDATION_ERROR", 400)), count: 9))
        let api = client(stub)
        _ = try? await api.checkGrammar("a b")
        _ = try? await api.adjustTone("a b", tone: .formal)
        _ = try? await api.translate("a b", to: "bo")
        _ = try? await api.humanize("a b")
        _ = try? await api.reply(to: "a b")
        _ = try? await api.assist(.summary, text: "a b")
        _ = try? await api.customTone("a b", toneId: "t1")
        _ = try? await api.runAssistant("a b", .preset("caption"))
        _ = try? await api.quickCheck("a b")
        XCTAssertEqual(stub.requests.count, 9)
        let keys = stub.requests.map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
        XCTAssertTrue(keys.prefix(8).allSatisfy { $0 != nil }, "\(keys)")
        XCTAssertEqual(Set(keys.prefix(8)).count, 8, "one key per action")
        XCTAssertNil(keys[8], "the quick check is not an AI action")
    }
}
