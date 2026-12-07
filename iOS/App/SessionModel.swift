import FirebaseAuth
import FirebaseCore
import GoogleSignIn
import SwiftUI
import UIKit
import YiglyCore

/// Sign-in for the containing app (docs/design/SIGN_IN.md). Google or email +
/// password -> Firebase -> backend `/auth/login`, which returns our JWTs. They are
/// stored in the shared Keychain, where the keyboard extension reads them.
/// The rules (validation, Firebase error messages, resend cooldown) live in
/// YiglyCore (`EmailAuth.swift`) where they are tested.
@MainActor
final class SessionModel: ObservableObject {
    @Published private(set) var isSignedIn: Bool
    @Published private(set) var isWorking = false
    @Published var errorMessage: String? {
        didSet {
            // `error_shown`: only that an error was shown, never the message or the user's input.
            if errorMessage != nil && errorMessage != oldValue {
                let screen = isSignedIn ? (showsCheckInbox ? "check_inbox" : "home") : "sign_in"
                Analytics.shared.track(.errorShown, ["code": "auth", "screen": .string(screen)], screen: screen)
            }
        }
    }
    @Published private(set) var userName: String?
    @Published private(set) var userEmail: String?

    /// False for a new email account until the link is opened. Google accounts are verified.
    @Published private(set) var isEmailVerified: Bool
    /// Set after Create account: the app shows "Check your inbox" until the user
    /// verifies, continues to the app, or uses a different email.
    @Published private(set) var showsCheckInbox = false
    /// Shared by "Check your inbox" and the Home banner.
    @Published private(set) var resendCooldown = ResendCooldown()

    /// Shared with the Profile, Account, History and Settings screens.
    let api: APIClient

    /// The personal dictionary's sync with the account (store in the App Group, shared with the keyboard).
    let dictionarySync: DictionarySync

    init(api: APIClient = APIClient()) {
        self.api = api
        self.dictionarySync = DictionarySync(remote: api)
        self.isSignedIn = api.isSignedIn
        let user = Auth.isConfigured ? Auth.auth().currentUser : nil
        self.userName = user?.displayName
        self.userEmail = user?.email
        // No Firebase user (or no Firebase in this build): nothing to verify, no banner.
        self.isEmailVerified = user?.isEmailVerified ?? true
        // The server refused the refresh token mid-use (AND-IOS-6): back to sign-in. Any client
        // counts (object: nil): they all share the one Keychain, so the tokens are gone for all.
        sessionObserver = NotificationCenter.default.addObserver(
            forName: APIClient.sessionEndedNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.sessionEnded() }
        }
    }

    /// Lives as long as the app's one `SessionModel`; the block holds it weakly.
    private var sessionObserver: NSObjectProtocol?

    /// The app came to the front: the keyboard shares the Keychain and may have ended the
    /// session while the app was in the background (a notification can't cross processes).
    func checkSession() {
        if isSignedIn && !api.isSignedIn { sessionEnded() }
        // App start and each return to the front: send queued dictionary changes, read the list.
        if isSignedIn && api.isSignedIn {
            Task { [dictionarySync] in try? await dictionarySync.sync() }
        }
    }

    /// The tokens are gone without a sign-out here (refresh refused, or cleared by the keyboard):
    /// the same local clean-up as Sign out, then the sign-in screen says why.
    private func sessionEnded() {
        guard isSignedIn else { return }
        Task {
            await clearLocalSession()
            errorMessage = "You were signed out. Please sign in again."
        }
    }

    /// Firebase uid, which is also the backend's user id.
    var userID: String? { Auth.isConfigured ? Auth.auth().currentUser?.uid : nil }

    var isFirebaseConfigured: Bool { Auth.isConfigured }

    // MARK: - Google

    func signInWithGoogle() async {
        guard let clientID = FirebaseApp.app()?.options.clientID else {
            notConfigured()
            return
        }
        guard let presenter = UIApplication.shared.topViewController else { return }

        isWorking = true
        defer { isWorking = false }
        do {
            GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
            let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
            guard let idToken = result.user.idToken?.tokenString else {
                errorMessage = "Google didn't return an ID token. Please try again."
                return
            }
            let credential = GoogleAuthProvider.credential(withIDToken: idToken,
                                                           accessToken: result.user.accessToken.tokenString)
            let authResult = try await Auth.auth().signIn(with: credential)
            let firebaseToken = try await authResult.user.getIDToken()
            let login = try await api.login(firebaseToken: firebaseToken)
            finishSignIn(user: authResult.user, backendName: login.user?.name)
        } catch let error as GIDSignInError where error.code == .canceled {
            // User closed the Google sheet; nothing to report.
        } catch {
            errorMessage = Self.message(for: error)
        }
    }

    // MARK: - Email + password

    func signIn(email: String, password: String) async {
        if let problem = AuthValidation.firstError(mode: .signIn, email: email, password: password) {
            errorMessage = problem
            return
        }
        guard Auth.isConfigured else { return notConfigured() }
        isWorking = true
        defer { isWorking = false }
        do {
            let result = try await Auth.auth().signIn(withEmail: AuthValidation.normalizedEmail(email),
                                                      password: password)
            let firebaseToken = try await result.user.getIDToken()
            let login = try await api.login(firebaseToken: firebaseToken)
            finishSignIn(user: result.user, backendName: login.user?.name)
        } catch {
            errorMessage = Self.message(for: error)
        }
    }

    /// Create account -> display name -> verification email -> backend login with
    /// `name` -> "Check your inbox". The display name and the verification email are
    /// best effort: the account exists by then, the backend gets the name from the
    /// request either way, and "Resend email" covers a failed send.
    func createAccount(name: String, email: String, password: String) async {
        if let problem = AuthValidation.firstError(mode: .createAccount, name: name, email: email,
                                                   password: password) {
            errorMessage = problem
            return
        }
        guard Auth.isConfigured else { return notConfigured() }
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        isWorking = true
        defer { isWorking = false }
        do {
            let result = try await Auth.auth().createUser(withEmail: AuthValidation.normalizedEmail(email),
                                                          password: password)
            let user = result.user

            let change = user.createProfileChangeRequest()
            change.displayName = name
            try? await change.commitChanges()

            if (try? await user.sendEmailVerification()) != nil {
                resendCooldown.markSent()
            }

            let firebaseToken = try await user.getIDToken()
            let login = try await api.login(firebaseToken: firebaseToken, name: name)
            finishSignIn(user: user, backendName: login.user?.name ?? name)
            showsCheckInbox = !user.isEmailVerified
        } catch {
            errorMessage = Self.message(for: error)
        }
    }

    /// Returns true when the neutral confirmation should show. "User not found"
    /// counts as sent, so the screen never reveals whether an account exists.
    func sendPasswordReset(email: String) async -> Bool {
        if let problem = AuthValidation.firstError(mode: .forgotPassword, email: email) {
            errorMessage = problem
            return false
        }
        guard Auth.isConfigured else {
            notConfigured()
            return false
        }
        isWorking = true
        defer { isWorking = false }
        do {
            try await Auth.auth().sendPasswordReset(withEmail: AuthValidation.normalizedEmail(email))
            errorMessage = nil
            return true
        } catch {
            let firebase = Self.firebaseCode(of: error)
            if AuthErrorMessages.isUserNotFound(code: firebase.code, name: firebase.name) {
                errorMessage = nil
                return true
            }
            errorMessage = Self.message(for: error)
            return false
        }
    }

    // MARK: - Email verification

    /// "I've verified": reloads the Firebase user and returns whether the email is
    /// verified now. With `reportIfNot` false (Home appearing) it stays silent.
    @discardableResult
    func reloadVerification(reportIfNot: Bool = true) async -> Bool {
        guard Auth.isConfigured, let user = Auth.auth().currentUser else { return isEmailVerified }
        do {
            try await user.reload()
            let verified = Auth.auth().currentUser?.isEmailVerified ?? user.isEmailVerified
            isEmailVerified = verified
            if verified {
                showsCheckInbox = false
                errorMessage = nil
            } else if reportIfNot {
                errorMessage = "Not verified yet. Open the link in the email, then try again."
            }
            return verified
        } catch {
            if reportIfNot { errorMessage = Self.message(for: error) }
            return false
        }
    }

    /// "Resend email": at most once every 60 s (`ResendCooldown`).
    func resendVerification() async {
        guard resendCooldown.canSend(), Auth.isConfigured, let user = Auth.auth().currentUser else { return }
        do {
            try await user.sendEmailVerification()
            resendCooldown.markSent()
            errorMessage = nil
        } catch {
            errorMessage = Self.message(for: error)
        }
    }

    /// "Continue to the app" without verifying; Home shows the banner instead.
    func continueWithoutVerifying() {
        showsCheckInbox = false
        errorMessage = nil
    }

    // MARK: - Account

    /// Copies the account's writing preferences into the App Group so the keyboard
    /// opens Rewrite and Translate on them. Best effort; the keyboard has defaults.
    func syncPreferences() async {
        guard isSignedIn else { return }
        do {
            let profile = try await api.getProfile()
            SharedPreferencesStore().save(profile?.preferences)
            // The keyboard sends events only with the account's analytics consent.
            AnalyticsConsent().save((profile ?? Profile()).analyticsConsent)
            // The account's interface language applies on this phone; one picked on the sign-in
            // screen before this sign-in is sent to the account instead (AppLanguage.reconcile).
            if let pending = AppLanguage.reconcile(account: profile?.preferences?.interfaceLanguage) {
                let patch = ProfilePatch(preferences: Profile.Preferences(interfaceLanguage: pending))
                do {
                    _ = try await api.updateProfile(patch)
                    AppLanguage.clearPickedSignedOut()
                } catch {
                    // Sent again the next time the profile loads.
                }
            }
        } catch {
            // Offline or signed out: keep what the keyboard already has.
        }
    }

    /// Also "Use a different email" on "Check your inbox". Clears what this account left on
    /// the phone for the keyboard: preferences, the history of checked text, copied text (📋), the analytics
    /// consent, and the analytics id (events after this can't be linked to the account).
    func signOut() async {
        await Analytics.shared.flush()
        await api.logout()
        await clearLocalSession()
    }

    /// Everything Sign out removes from the phone, apart from the server logout.
    private func clearLocalSession() async {
        SharedPreferencesStore().clear()
        // My tones and My assistants stay with the account; the keyboard's copy goes.
        AIPreferencesStore().clear()
        HistoryStore.shared.clear()
        ClipboardHistory.shared.clearAll()
        // The account keeps the list; this phone forgets it and the dismissal counts.
        DictionaryStore.shared.clear()
        AnalyticsConsent().clear()
        Analytics.shared.resetIdentity()
        GIDSignIn.sharedInstance.signOut()
        if Auth.isConfigured { try? Auth.auth().signOut() }
        userName = nil
        userEmail = nil
        isEmailVerified = true
        showsCheckInbox = false
        resendCooldown = ResendCooldown()
        errorMessage = nil
        isSignedIn = false
    }

    // MARK: - Delete account (DELETE /v1/user)

    enum DeletionResult: Equatable {
        case deleted
        /// An email account must type its password (the sign-in is too old).
        case needsPassword
        case failed(String)
    }

    /// The one delete flow (`AccountDeletion`): sends a fresh Firebase ID token; if the server
    /// wants a newer sign-in, signs in again (Google sheet, or `password` for email accounts)
    /// and sends once more. On success clears the phone like Sign out.
    func deleteAccount(password: String? = nil) async -> DeletionResult {
        guard Auth.isConfigured, let user = Auth.auth().currentUser else {
            return .failed(AccountDeletion.unsupportedMessage)
        }
        isWorking = true
        defer { isWorking = false }
        do {
            if let password {
                guard let email = user.email else { return .failed(AccountDeletion.unsupportedMessage) }
                let credential = EmailAuthProvider.credential(withEmail: email, password: password)
                _ = try await user.reauthenticate(with: credential)
            }
            do {
                try await sendDeletion(for: user)
            } catch let error as APIError where error.isReauthRequired && password == nil {
                switch AccountDeletion.reauth(providerIDs: user.providerData.map(\.providerID)) {
                case .password:
                    return .needsPassword
                case .unsupported:
                    return .failed(AccountDeletion.unsupportedMessage)
                case .google:
                    guard try await reauthenticateWithGoogle(user) else { return .failed("Deletion cancelled.") }
                    try await sendDeletion(for: user)
                }
            }
        } catch {
            return .failed(Self.message(for: error))
        }
        // The server erased the account and the tokens are gone: clear the phone as on sign-out.
        await signOut()
        return .deleted
    }

    /// A token minted now, so it carries the latest sign-in time.
    private func sendDeletion(for user: FirebaseAuth.User) async throws {
        let token = try await user.getIDTokenResult(forcingRefresh: true).token
        try await api.deleteAccount(firebaseToken: token)
    }

    /// Google sheet again, then Firebase re-authentication. False if the user closed the sheet.
    private func reauthenticateWithGoogle(_ user: FirebaseAuth.User) async throws -> Bool {
        guard let clientID = FirebaseApp.app()?.options.clientID,
              let presenter = UIApplication.shared.topViewController else { return false }
        GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
        let result: GIDSignInResult
        do {
            result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
        } catch let error as GIDSignInError where error.code == .canceled {
            return false
        }
        guard let idToken = result.user.idToken?.tokenString else { return false }
        let credential = GoogleAuthProvider.credential(withIDToken: idToken,
                                                       accessToken: result.user.accessToken.tokenString)
        _ = try await user.reauthenticate(with: credential)
        return true
    }

    // MARK: - Helpers

    private func finishSignIn(user: FirebaseAuth.User, backendName: String?) {
        let name = backendName?.trimmingCharacters(in: .whitespacesAndNewlines)
        userName = (name?.isEmpty == false ? name : nil) ?? user.displayName
        userEmail = user.email
        isEmailVerified = user.isEmailVerified
        errorMessage = nil
        isSignedIn = true
        // Words added on this phone while signed out join the account's list (a union).
        Task { [dictionarySync] in await dictionarySync.signedIn() }
    }

    private func notConfigured() {
        errorMessage = "Firebase isn't set up in this build. Add GoogleService-Info.plist (see iOS/README.md)."
    }

    /// Firebase Auth errors arrive as NSError in "FIRAuthErrorDomain" with the
    /// `AuthErrorCode` raw value and, usually, the name ("ERROR_INVALID_EMAIL").
    private static func firebaseCode(of error: Error) -> (code: Int?, name: String?) {
        let nsError = error as NSError
        guard nsError.domain == "FIRAuthErrorDomain" else { return (nil, nil) }
        return (nsError.code, nsError.userInfo["FIRAuthErrorUserInfoNameKey"] as? String)
    }

    /// Firebase errors -> the spec's table; backend errors keep their own text.
    private static func message(for error: Error) -> String {
        let firebase = firebaseCode(of: error)
        if firebase.code != nil || firebase.name != nil {
            return AuthErrorMessages.message(code: firebase.code, name: firebase.name)
        }
        return (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
}

private extension Auth {
    static var isConfigured: Bool { FirebaseApp.app() != nil }
}

private extension UIApplication {
    var topViewController: UIViewController? {
        let scene = connectedScenes.compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive } ?? connectedScenes.first as? UIWindowScene
        var top = scene?.windows.first { $0.isKeyWindow }?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }
}
