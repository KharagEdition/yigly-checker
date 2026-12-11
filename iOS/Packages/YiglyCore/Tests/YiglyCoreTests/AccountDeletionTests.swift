import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// In-app account deletion, `DELETE /v1/user` (audit AND-IOS-18 / IOS-1), and the one support
/// address (AND-IOS-12 / DES-11).
final class AccountDeletionTests: XCTestCase {
    private let reauth = #"{"success":false,"error":{"code":"REAUTH_REQUIRED","message":"Please sign in again to delete your account.","statusCode":401}}"#

    private func client(_ stub: StubTransport, tokens: TokenStoring) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: tokens,
                  transport: { try await stub.handle($0) }, history: nil)
    }

    func testDeleteSendsTheFreshFirebaseTokenAndClearsTokens() async throws {
        let stub = StubTransport([(200, #"{"success":true,"data":{"deleted":true}}"#)])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")

        try await client(stub, tokens: tokens).deleteAccount(firebaseToken: "fresh-id-token")

        let request = try XCTUnwrap(stub.requests.first)
        XCTAssertEqual(request.httpMethod, "DELETE")
        XCTAssertEqual(request.url?.path, "/v1/user")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer A1")
        let body = try XCTUnwrap(request.httpBody)
        XCTAssertEqual(try JSONSerialization.jsonObject(with: body) as? [String: String],
                       ["firebaseToken": "fresh-id-token"])
        XCTAssertNil(tokens.accessToken)
        XCTAssertNil(tokens.refreshToken)
    }

    /// REAUTH_REQUIRED is about the Firebase sign-in: no token refresh, no retry, tokens kept.
    func testReauthRequiredIsReturnedWithoutRefreshing() async {
        let stub = StubTransport([(401, reauth)])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        do {
            try await client(stub, tokens: tokens).deleteAccount(firebaseToken: "old-id-token")
            XCTFail("expected REAUTH_REQUIRED")
        } catch let error as APIError {
            XCTAssertTrue(error.isReauthRequired)
            XCTAssertEqual(error.errorDescription, "Please sign in again to delete your account.")
        } catch {
            XCTFail("unexpected \(error)")
        }
        XCTAssertEqual(stub.requests.map { $0.url?.path }, ["/v1/user"])
        XCTAssertEqual(tokens.accessToken, "A1")
        XCTAssertEqual(tokens.refreshToken, "R1")
    }

    func testAnExpiredAccessTokenIsStillRefreshedFirst() async throws {
        let stub = StubTransport([
            (401, #"{"success":false,"error":{"code":"INVALID_TOKEN","message":"expired","statusCode":401}}"#),
            (200, #"{"success":true,"data":{"accessToken":"A2"}}"#),
            (200, #"{"success":true,"data":{"deleted":true}}"#),
        ])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        try await client(stub, tokens: tokens).deleteAccount(firebaseToken: "fresh")
        XCTAssertEqual(stub.requests.map { $0.url?.path }, ["/v1/user", "/v1/auth/refresh", "/v1/user"])
        XCTAssertNil(tokens.accessToken)
    }

    func testFailedDeletionKeepsTheSession() async {
        let stub = StubTransport([(500, #"{"success":false,"error":{"code":"INTERNAL","message":"Oops.","statusCode":500}}"#)])
        let tokens = MemoryTokenStore(accessToken: "A1", refreshToken: "R1")
        _ = try? await client(stub, tokens: tokens).deleteAccount(firebaseToken: "fresh")
        XCTAssertEqual(tokens.accessToken, "A1")
    }

    func testReauthOnlyForTheRightError() {
        XCTAssertTrue(APIError.server(code: "REAUTH_REQUIRED", message: "", status: 401).isReauthRequired)
        XCTAssertFalse(APIError.server(code: "INVALID_TOKEN", message: "", status: 401).isReauthRequired)
        XCTAssertFalse(APIError.notSignedIn.isReauthRequired)
    }

    func testTypedConfirmation() {
        XCTAssertTrue(AccountDeletion.isConfirmed("DELETE"))
        XCTAssertTrue(AccountDeletion.isConfirmed(" delete "))
        XCTAssertFalse(AccountDeletion.isConfirmed("DELET"))
        XCTAssertFalse(AccountDeletion.isConfirmed(""))
    }

    func testHowTheUserSignsInAgain() {
        XCTAssertEqual(AccountDeletion.reauth(providerIDs: ["google.com"]), .google)
        XCTAssertEqual(AccountDeletion.reauth(providerIDs: ["password"]), .password)
        XCTAssertEqual(AccountDeletion.reauth(providerIDs: ["password", "google.com"]), .google)
        XCTAssertEqual(AccountDeletion.reauth(providerIDs: ["apple.com"]), .unsupported)
        XCTAssertEqual(AccountDeletion.reauth(providerIDs: []), .unsupported)
    }

    func testOneSupportAddress() {
        XCTAssertEqual(AppConfig.supportEmail, "support@kharagedition.com")
        XCTAssertEqual(AppConfig.supportMailURL(subject: "Yigly Checker for iOS")?.absoluteString,
                       "mailto:support@kharagedition.com?subject=Yigly%20Checker%20for%20iOS")
    }
}
