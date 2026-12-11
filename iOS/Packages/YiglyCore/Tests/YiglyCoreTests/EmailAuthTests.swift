import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// docs/design/SIGN_IN.md: validation, Firebase error messages, resend cooldown,
/// and the login body with the optional `name`.
final class EmailAuthTests: XCTestCase {

    // MARK: Validation

    func testEmailFormat() {
        XCTAssertTrue(AuthValidation.isValidEmail("tenzin@example.com"))
        XCTAssertTrue(AuthValidation.isValidEmail("  tenzin.d+yc@mail.example.org \n"))
        XCTAssertFalse(AuthValidation.isValidEmail(""))
        XCTAssertFalse(AuthValidation.isValidEmail("tenzin"))
        XCTAssertFalse(AuthValidation.isValidEmail("tenzin@example"))
        XCTAssertFalse(AuthValidation.isValidEmail("ten zin@example.com"))
        XCTAssertFalse(AuthValidation.isValidEmail("@example.com"))
        XCTAssertFalse(AuthValidation.isValidEmail("a@@example.com"))
    }

    func testPasswordAndName() {
        XCTAssertFalse(AuthValidation.isLongEnough(password: "1234567"))
        XCTAssertTrue(AuthValidation.isLongEnough(password: "12345678"))
        XCTAssertFalse(AuthValidation.hasName("   "))
        XCTAssertTrue(AuthValidation.hasName(" Pema "))
    }

    func testFirstErrorPerMode() {
        // Sign in: any non-empty password goes to Firebase.
        XCTAssertNil(AuthValidation.firstError(mode: .signIn, email: "a@b.co", password: "short"))
        XCTAssertEqual(AuthValidation.firstError(mode: .signIn, email: "a@b.co", password: ""),
                       AuthValidation.enterPassword)
        XCTAssertEqual(AuthValidation.firstError(mode: .signIn, email: "nope", password: "x"),
                       AuthValidation.checkEmail)

        // Create account: name, then email, then password length.
        XCTAssertEqual(AuthValidation.firstError(mode: .createAccount, name: "", email: "nope", password: ""),
                       AuthValidation.enterName)
        XCTAssertEqual(AuthValidation.firstError(mode: .createAccount, name: "Pema", email: "nope", password: ""),
                       AuthValidation.checkEmail)
        XCTAssertEqual(AuthValidation.firstError(mode: .createAccount, name: "Pema", email: "a@b.co", password: "1234567"),
                       "Use at least 8 characters.")
        XCTAssertNil(AuthValidation.firstError(mode: .createAccount, name: "Pema", email: "a@b.co", password: "12345678"))

        // Forgot password: email only.
        XCTAssertNil(AuthValidation.firstError(mode: .forgotPassword, email: "a@b.co"))
        XCTAssertEqual(AuthValidation.firstError(mode: .forgotPassword, email: ""), AuthValidation.checkEmail)
    }

    func testNeutralTexts() {
        XCTAssertEqual(AuthValidation.resetConfirmation(email: " a@b.co "),
                       "If an account exists for a@b.co, we've sent a link to reset the password.")
        XCTAssertEqual(AuthValidation.verificationSent(email: "a@b.co"),
                       "We sent a link to a@b.co. Open it to verify your email.")
    }

    // MARK: Error messages

    func testErrorCodesMapToSpecMessages() {
        typealias M = AuthErrorMessages
        for code in [17004, 17009, 17011] {
            XCTAssertEqual(M.message(code: code), "Email or password is wrong.", "code \(code)")
        }
        XCTAssertEqual(M.message(code: 17007), M.emailInUse)
        XCTAssertEqual(M.message(code: 17026), "Use at least 8 characters.")
        XCTAssertEqual(M.message(code: 17008), "Check the email address.")
        XCTAssertEqual(M.message(code: 17010), "Too many tries. Wait a moment and try again.")
        XCTAssertEqual(M.message(code: 17020), "No connection. Check your internet and try again.")
        XCTAssertEqual(M.message(code: 17005), "This account is turned off. Contact support@kharagedition.com.")
        XCTAssertEqual(M.message(code: 99999), M.generic)
        XCTAssertNil(M.knownMessage(code: 99999))
    }

    func testErrorNamesInEveryForm() {
        typealias M = AuthErrorMessages
        XCTAssertEqual(M.message(name: "auth/invalid-login-credentials"), M.wrongCredentials)
        XCTAssertEqual(M.message(name: "ERROR_INVALID_EMAIL"), M.invalidEmail)
        XCTAssertEqual(M.message(name: "ERROR_EMAIL_ALREADY_IN_USE"), M.emailInUse)
        XCTAssertEqual(M.message(name: "INVALID_LOGIN_CREDENTIALS"), M.wrongCredentials)
        XCTAssertEqual(M.message(name: "auth/network-request-failed"), M.network)
        XCTAssertEqual(M.normalizedName("ERROR_USER_NOT_FOUND"), "user-not-found")
        // A known name wins over an unknown code, and an unknown name falls back to the code.
        XCTAssertEqual(M.message(code: 1, name: "auth/user-disabled"), M.userDisabled)
        XCTAssertEqual(M.message(code: 17010, name: "ERROR_SOMETHING_NEW"), M.tooManyRequests)
    }

    func testEmailInUseMentionsGoogle() {
        XCTAssertEqual(AuthErrorMessages.emailInUse,
                       "An account with this email already exists. Sign in instead — or use Continue with Google if you signed up with Google.")
    }

    func testResetTreatsUserNotFoundAsSent() {
        XCTAssertTrue(AuthErrorMessages.isUserNotFound(code: 17011))
        XCTAssertTrue(AuthErrorMessages.isUserNotFound(name: "auth/user-not-found"))
        XCTAssertFalse(AuthErrorMessages.isUserNotFound(code: 17008))
    }

    // MARK: Resend cooldown

    func testCooldown() {
        let t0 = Date(timeIntervalSince1970: 1_000_000)
        var cooldown = ResendCooldown()
        XCTAssertTrue(cooldown.canSend(at: t0))
        XCTAssertEqual(cooldown.buttonTitle(at: t0), "Resend email")

        cooldown.markSent(at: t0)
        XCTAssertFalse(cooldown.canSend(at: t0))
        XCTAssertEqual(cooldown.secondsRemaining(at: t0), 60)
        XCTAssertEqual(cooldown.secondsRemaining(at: t0.addingTimeInterval(0.8)), 60) // rounds up
        XCTAssertEqual(cooldown.secondsRemaining(at: t0.addingTimeInterval(18)), 42)
        XCTAssertEqual(cooldown.buttonTitle(at: t0.addingTimeInterval(18)), "Resend email (42 s)")
        XCTAssertEqual(cooldown.secondsRemaining(at: t0.addingTimeInterval(59.5)), 1)
        XCTAssertTrue(cooldown.canSend(at: t0.addingTimeInterval(60)))
        XCTAssertTrue(cooldown.canSend(at: t0.addingTimeInterval(600)))

        // Each send restarts the 60 s.
        cooldown.markSent(at: t0.addingTimeInterval(100))
        XCTAssertEqual(cooldown.secondsRemaining(at: t0.addingTimeInterval(130)), 30)
    }

    // MARK: Login body

    private func json(_ request: LoginRequest) throws -> [String: Any] {
        let data = try JSONEncoder().encode(request)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testLoginBodyOmitsMissingName() throws {
        XCTAssertEqual(Set(try json(LoginRequest(firebaseToken: "t")).keys), ["firebaseToken"])
        XCTAssertEqual(Set(try json(LoginRequest(firebaseToken: "t", name: "   ")).keys), ["firebaseToken"])
    }

    func testLoginBodyCarriesTrimmedName() throws {
        let body = try json(LoginRequest(firebaseToken: "t", name: "  Pema Dolma "))
        XCTAssertEqual(body["firebaseToken"] as? String, "t")
        XCTAssertEqual(body["name"] as? String, "Pema Dolma")
        XCTAssertNil(body["fcmToken"])
    }

    func testLoginSendsNameOverTheWire() async throws {
        final class Recorder: @unchecked Sendable { var bodies: [Data] = [] }
        let recorder = Recorder()
        let api = APIClient(
            baseURL: URL(string: "https://example.test/v1/")!, tokens: MemoryTokenStore(),
            transport: { request in
                recorder.bodies.append(request.httpBody ?? Data())
                let body = #"{"success":true,"data":{"accessToken":"A","refreshToken":"R"}}"#
                return (Data(body.utf8),
                        HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!)
            })

        try await api.login(firebaseToken: "tok", name: "Pema")
        try await api.login(firebaseToken: "tok")

        let first = try JSONSerialization.jsonObject(with: recorder.bodies[0]) as? [String: Any]
        let second = try JSONSerialization.jsonObject(with: recorder.bodies[1]) as? [String: Any]
        XCTAssertEqual(first?["name"] as? String, "Pema")
        XCTAssertNil(second?["name"])
    }

    // MARK: /user/me

    func testMeDecodesVerificationAndProvider() throws {
        let data = Data(#"{"uid":"u","emailVerified":false,"signInProvider":"password"}"#.utf8)
        let me = try JSONDecoder().decode(Me.self, from: data)
        XCTAssertEqual(me.emailVerified, false)
        XCTAssertEqual(me.signInText, "Signed in with email")
        XCTAssertEqual(Me(uid: "u", signInProvider: "google.com").signInText, "Signed in with Google")
    }

    func testAppleSignInIsOff() {
        XCTAssertFalse(AppConfig.appleSignInEnabled)
    }
}
