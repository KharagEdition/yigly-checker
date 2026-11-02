import Foundation

// Email + password sign-in rules from docs/design/SIGN_IN.md, kept free of
// Firebase and UIKit so they are tested with `swift test`. The app's
// SessionModel/SignInView call into these.

// MARK: - Form modes and validation

/// The three forms on the sign-in screen.
public enum AuthFormMode: Equatable, Sendable {
    case signIn
    case createAccount
    case forgotPassword
}

public enum AuthValidation {
    /// Spec: "Password (≥ 8 characters; hint "At least 8 characters")".
    public static let minPasswordLength = 8

    public static let enterName = "Enter your name."
    public static let checkEmail = "Check the email address."
    public static let enterPassword = "Enter your password."
    public static let shortPassword = "Use at least 8 characters."

    /// Trims spaces and newlines (pasted addresses often carry them).
    public static func normalizedEmail(_ email: String) -> String {
        email.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// A light format check: something@something.tld, no spaces. Firebase does
    /// the real check (`invalid-email`); this only catches typos before a request.
    public static func isValidEmail(_ email: String) -> Bool {
        let value = normalizedEmail(email)
        guard value.count <= 254 else { return false }
        return value.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil
    }

    public static func isLongEnough(password: String) -> Bool {
        password.count >= minPasswordLength
    }

    public static func hasName(_ name: String) -> Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// The first problem with the form, as the notice-line message, or nil when it can be sent.
    /// Sign-in only requires a password (old accounts may have shorter ones; Firebase decides).
    public static func firstError(mode: AuthFormMode, name: String = "", email: String,
                                  password: String = "") -> String? {
        switch mode {
        case .signIn:
            if !isValidEmail(email) { return checkEmail }
            if password.isEmpty { return enterPassword }
        case .createAccount:
            if !hasName(name) { return enterName }
            if !isValidEmail(email) { return checkEmail }
            if !isLongEnough(password: password) { return shortPassword }
        case .forgotPassword:
            if !isValidEmail(email) { return checkEmail }
        }
        return nil
    }

    /// Spec: same text whether or not the account exists.
    public static func resetConfirmation(email: String) -> String {
        "If an account exists for \(normalizedEmail(email)), we've sent a link to reset the password."
    }

    /// "Check your inbox" body.
    public static func verificationSent(email: String) -> String {
        "We sent a link to \(normalizedEmail(email)). Open it to verify your email."
    }
}

// MARK: - Firebase error messages

/// Maps Firebase Auth errors to the spec's messages ("Error messages" table).
///
/// iOS reports `NSError(domain: "FIRAuthErrorDomain", code: 17xxx)` with the
/// name ("ERROR_INVALID_EMAIL") under `FIRAuthErrorUserInfoNameKey`; web and
/// Android use "auth/invalid-email". All three forms are accepted, so the same
/// table serves every caller and tests don't need Firebase.
public enum AuthErrorMessages {
    public static let wrongCredentials = "Email or password is wrong."
    public static let emailInUse = "An account with this email already exists. Sign in instead — or use Continue with Google if you signed up with Google."
    public static let weakPassword = "Use at least 8 characters."
    public static let invalidEmail = "Check the email address."
    public static let tooManyRequests = "Too many tries. Wait a moment and try again."
    public static let network = "No connection. Check your internet and try again."
    public static let userDisabled = "This account is turned off. Contact \(AppConfig.supportEmail)."
    public static let generic = "Something went wrong. Please try again."

    /// `AuthErrorCode` raw values (FirebaseAuth, stable since the Objective-C SDK).
    public enum Code {
        public static let invalidCredential = 17004
        public static let userDisabled = 17005
        public static let emailAlreadyInUse = 17007
        public static let invalidEmail = 17008
        public static let wrongPassword = 17009
        public static let tooManyRequests = 17010
        public static let userNotFound = 17011
        public static let networkError = 17020
        public static let weakPassword = 17026
        public static let missingEmail = 17034
    }

    private static let byCode: [Int: String] = [
        Code.invalidCredential: wrongCredentials,
        Code.wrongPassword: wrongCredentials,
        Code.userNotFound: wrongCredentials,
        Code.emailAlreadyInUse: emailInUse,
        Code.weakPassword: weakPassword,
        Code.invalidEmail: invalidEmail,
        Code.missingEmail: invalidEmail,
        Code.tooManyRequests: tooManyRequests,
        Code.networkError: network,
        Code.userDisabled: userDisabled,
    ]

    private static let byName: [String: String] = [
        "invalid-credential": wrongCredentials,
        "invalid-login-credentials": wrongCredentials,
        "wrong-password": wrongCredentials,
        "user-not-found": wrongCredentials,
        "email-already-in-use": emailInUse,
        "weak-password": weakPassword,
        "invalid-email": invalidEmail,
        "missing-email": invalidEmail,
        "too-many-requests": tooManyRequests,
        "network-request-failed": network,
        "user-disabled": userDisabled,
    ]

    /// "auth/invalid-email", "ERROR_INVALID_EMAIL", "INVALID_LOGIN_CREDENTIALS" → "invalid-email" form.
    public static func normalizedName(_ name: String) -> String {
        var value = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.hasPrefix("auth/") { value.removeFirst("auth/".count) }
        if value.hasPrefix("ERROR_") { value.removeFirst("ERROR_".count) }
        return value.lowercased().replacingOccurrences(of: "_", with: "-")
    }

    /// The spec message for a known error, or nil.
    public static func knownMessage(code: Int? = nil, name: String? = nil) -> String? {
        if let name, let message = byName[normalizedName(name)] { return message }
        if let code, let message = byCode[code] { return message }
        return nil
    }

    /// The message to show in the notice line; `generic` for anything not in the table.
    public static func message(code: Int? = nil, name: String? = nil) -> String {
        knownMessage(code: code, name: name) ?? generic
    }

    /// Password reset: "user not found" is reported as sent, so the screen never
    /// reveals whether an account exists.
    public static func isUserNotFound(code: Int? = nil, name: String? = nil) -> Bool {
        if let name, normalizedName(name) == "user-not-found" { return true }
        return code == Code.userNotFound
    }
}

// MARK: - Resend cooldown

/// "Resend email" is disabled for 60 s after each send (spec, "After creating an account").
public struct ResendCooldown: Equatable, Sendable {
    public static let defaultInterval: TimeInterval = 60

    public let interval: TimeInterval
    public private(set) var lastSent: Date?

    public init(interval: TimeInterval = ResendCooldown.defaultInterval, lastSent: Date? = nil) {
        self.interval = interval
        self.lastSent = lastSent
    }

    public mutating func markSent(at date: Date = Date()) {
        lastSent = date
    }

    /// Whole seconds left, rounded up (59.2 s → 60); 0 when sending is allowed.
    public func secondsRemaining(at now: Date = Date()) -> Int {
        guard let lastSent else { return 0 }
        let left = interval - now.timeIntervalSince(lastSent)
        return left > 0 ? Int(left.rounded(.up)) : 0
    }

    public func canSend(at now: Date = Date()) -> Bool {
        secondsRemaining(at: now) == 0
    }

    /// Button title: "Resend email" or "Resend email (42 s)".
    public func buttonTitle(_ base: String = "Resend email", at now: Date = Date()) -> String {
        let left = secondsRemaining(at: now)
        return left == 0 ? base : "\(base) (\(left) s)"
    }
}
