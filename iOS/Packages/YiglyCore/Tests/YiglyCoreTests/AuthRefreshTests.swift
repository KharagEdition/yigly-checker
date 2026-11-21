import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Token refresh and error classes, matched to Android's `TokenAuthenticator` and
/// `PlanErrorCodes` (audit AND-IOS-5, AND-IOS-6, AND-IOS-17).
final class AuthRefreshTests: XCTestCase {
    private let expired = #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#
    private let quota = #"{"success":true,"data":{"quota":{"plan":"free"}}}"#

    private func client(_ stub: StubTransport, tokens: TokenStoring) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: tokens,
                  transport: { try await stub.handle($0) }, history: nil)
    }

    /// Counts `sessionEndedNotification`s posted by `api`.
    private final class Ended: @unchecked Sendable {
        var count = 0
        var token: NSObjectProtocol?
        init(_ api: APIClient) {
            // Filtered in the block: Linux Foundation doesn't match a Swift object passed as `object:`.
            token = NotificationCenter.default.addObserver(
                forName: APIClient.sessionEndedNotification, object: nil, queue: nil) { [unowned self, weak api] note in
                if let api, note.object as AnyObject? === api { count += 1 }
            }
        }
        deinit { token.map(NotificationCenter.default.removeObserver) }
    }

    private func refreshFails(status: Int, body: String) async -> (MemoryTokenStore, Error?, Int) {
        let stub = StubTransport([(401, expired), (status, body)])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        let api = client(stub, tokens: tokens)
        let ended = Ended(api)
        var thrown: Error?
        do { _ = try await api.getQuota() } catch { thrown = error }
        return (tokens, thrown, ended.count)
    }

    // MARK: - AND-IOS-5: only a refused refresh token ends the session

    func testServerErrorOnRefreshKeepsTheSession() async {
        let (tokens, error, ended) = await refreshFails(
            status: 503, body: #"{"success":false,"error":{"code":"SERVICE_UNAVAILABLE","message":"Down.","statusCode":503}}"#)
        XCTAssertEqual(tokens.accessToken, "A1")
        XCTAssertEqual(tokens.refreshToken, "R1")
        XCTAssertNotEqual(error as? APIError, .notSignedIn)
        XCTAssertEqual(ended, 0)
    }

    func testRateLimitOnRefreshKeepsTheSession() async {
        let (tokens, error, _) = await refreshFails(
            status: 429, body: #"{"success":false,"error":{"code":"RATE_LIMIT_EXCEEDED","message":"Slow down.","statusCode":429}}"#)
        XCTAssertEqual(tokens.refreshToken, "R1")
        XCTAssertEqual((error as? APIError)?.isTryLater, true)
    }

    func testUnreadableRefreshAnswerKeepsTheSession() async {
        let (tokens, error, _) = await refreshFails(status: 200, body: "<html>proxy</html>")
        XCTAssertEqual(tokens.refreshToken, "R1")
        if case .decoding = error as? APIError {} else { XCTFail("expected decoding, got \(String(describing: error))") }
    }

    func testNetworkErrorOnRefreshKeepsTheSession() async {
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        let calls = Counter()
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: tokens, transport: { request in
            if calls.next() == 0 {
                return (Data(#"{"success":false,"error":{"code":"INVALID_TOKEN","message":"x","statusCode":401}}"#.utf8),
                        HTTPURLResponse(url: request.url!, statusCode: 401, httpVersion: nil, headerFields: nil)!)
            }
            throw URLError(.notConnectedToInternet)
        }, history: nil)
        do {
            _ = try await api.getQuota()
            XCTFail("expected an error")
        } catch {
            if case .network = error as? APIError {} else { XCTFail("expected network, got \(error)") }
        }
        XCTAssertEqual(tokens.accessToken, "A1")
        XCTAssertEqual(tokens.refreshToken, "R1")
    }

    func testRefusedRefreshTokenEndsTheSessionAndTellsTheApp() async {
        for status in [401, 403] {
            let (tokens, error, ended) = await refreshFails(
                status: status, body: #"{"success":false,"error":{"code":"INVALID_REFRESH_TOKEN","message":"no","statusCode":401}}"#)
            XCTAssertNil(tokens.accessToken, "\(status)")
            XCTAssertNil(tokens.refreshToken, "\(status)")
            XCTAssertEqual(error as? APIError, .notSignedIn, "\(status)")
            XCTAssertEqual(ended, 1, "\(status)")
        }
    }

    func testRotatedRefreshTokenIsStored() async throws {
        let stub = StubTransport([(401, expired), (200, #"{"success":true,"data":{"accessToken":"A2","refreshToken":"R2"}}"#),
                                  (200, quota)])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        _ = try await client(stub, tokens: tokens).getQuota()
        XCTAssertEqual(tokens.accessToken, "A2")
        XCTAssertEqual(tokens.refreshToken, "R2")
    }

    func testRefreshWithoutRotationKeepsTheRefreshToken() async throws {
        let stub = StubTransport([(401, expired), (200, #"{"success":true,"data":{"accessToken":"A2"}}"#), (200, quota)])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        _ = try await client(stub, tokens: tokens).getQuota()
        XCTAssertEqual(tokens.refreshToken, "R1")
    }

    // MARK: - AND-IOS-17: 429 by error code

    func testOnlyPlanCodesArePlanLimits() {
        for code in ["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "QUOTA_EXCEEDED"] {
            let error = APIError.server(code: code, message: "", status: 429)
            XCTAssertTrue(error.isPlanLimit, code)
            XCTAssertFalse(error.isTryLater, code)
        }
        XCTAssertTrue(APIError.server(code: "TEXT_TOO_LONG_FOR_PLAN", message: "", status: 413).isPlanLimit)
        XCTAssertTrue(APIError.server(code: "PREMIUM_REQUIRED", message: "", status: 403).isPlanLimit)
        for code in ["RATE_LIMIT_EXCEEDED", "USER_RATE_LIMIT_EXCEEDED", "RATE_LIMITED", "AI_QUOTA_EXCEEDED",
                     "AI_BUDGET_EXCEEDED", "FREE_TRY_LIMIT"] {
            let error = APIError.server(code: code, message: "", status: 429)
            XCTAssertFalse(error.isPlanLimit, code)
            XCTAssertFalse(error.isQuotaOrPlanLimit, code)
            XCTAssertTrue(error.isTryLater, code)
        }
    }

    func testExtrasLockNeedsTheWordLimitCode() {
        XCTAssertTrue(APIError.server(code: "WORD_LIMIT_REACHED", message: "", status: 429, scope: "extras").isExtrasLimit)
        XCTAssertFalse(APIError.server(code: "RATE_LIMIT_EXCEEDED", message: "", status: 429, scope: "extras").isExtrasLimit)
        XCTAssertFalse(APIError.server(code: "AI_QUOTA_EXCEEDED", message: "", status: 429, scope: "extras").isExtrasLimit)
    }
}

/// A thread-safe call counter for transports.
final class Counter: @unchecked Sendable {
    private var value = 0
    private let lock = NSLock()

    func next() -> Int {
        lock.lock(); defer { lock.unlock() }
        value += 1
        return value - 1
    }
}
