import Foundation

/// The rules of "Delete account" (`DELETE /v1/user`), apart from the Firebase calls so they
/// are tested here. One flow, opened from Settings and from Profile:
/// 1. type DELETE, tap the red outlined button;
/// 2. the app sends the current Firebase ID token; if the server answers 401 `REAUTH_REQUIRED`
///    (the sign-in is older than a few minutes) the user signs in again — Google opens the
///    Google sheet, an email account types its password — and the app sends a fresh token;
/// 3. on success everything this account left on the phone is cleared, as on sign-out.
public enum AccountDeletion {
    /// The word to type.
    public static let word = "DELETE"

    /// The typed confirmation matches (any case, surrounding spaces ignored).
    public static func isConfirmed(_ typed: String) -> Bool {
        typed.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() == word
    }

    /// How the user proves it is them again.
    public enum Reauth: Equatable, Sendable {
        case google
        case password
        /// A provider the app can't sign in with again (e.g. Apple while it's off).
        case unsupported
    }

    /// From the Firebase user's provider ids ("google.com", "password", …). Google first:
    /// it needs no typing.
    public static func reauth(providerIDs: [String]) -> Reauth {
        if providerIDs.contains("google.com") { return .google }
        if providerIDs.contains("password") { return .password }
        return .unsupported
    }

    public static let unsupportedMessage =
        "Sign out, sign in again, then delete your account within five minutes."
    public static let passwordPrompt = "For your security, type your password to delete your account."
}
