import FirebaseAuth
import FirebaseCore
import GoogleSignIn
import SwiftUI
import UIKit
import YiglyCore

/// Sign-in for the containing app. Same flow as Android: Google -> Firebase ->
/// backend `/auth/login`, which returns our JWTs. They are stored in the shared
/// Keychain, where the keyboard extension reads them.
@MainActor
final class SessionModel: ObservableObject {
    @Published private(set) var isSignedIn: Bool
    @Published private(set) var isWorking = false
    @Published var errorMessage: String?
    @Published private(set) var userName: String?

    /// Shared with the Profile screen.
    let api: APIClient

    init(api: APIClient = APIClient()) {
        self.api = api
        self.isSignedIn = api.isSignedIn
        self.userName = Auth.isConfigured ? Auth.auth().currentUser?.displayName : nil
    }

    var isFirebaseConfigured: Bool { Auth.isConfigured }

    func signInWithGoogle() async {
        guard let clientID = FirebaseApp.app()?.options.clientID else {
            errorMessage = "Firebase isn't set up in this build. Add GoogleService-Info.plist (see iOS/README.md)."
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
            userName = login.user?.name ?? authResult.user.displayName
            isSignedIn = true
            errorMessage = nil
        } catch let error as GIDSignInError where error.code == .canceled {
            // User closed the Google sheet; nothing to report.
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    /// Copies the account's writing preferences into the App Group so the keyboard
    /// opens Rewrite and Translate on them. Best effort; the keyboard has defaults.
    func syncPreferences() async {
        guard isSignedIn else { return }
        do {
            let profile = try await api.getProfile()
            SharedPreferencesStore().save(profile?.preferences)
        } catch {
            // Offline or signed out: keep what the keyboard already has.
        }
    }

    func signOut() async {
        await api.logout()
        SharedPreferencesStore().clear()
        GIDSignIn.sharedInstance.signOut()
        if Auth.isConfigured { try? Auth.auth().signOut() }
        userName = nil
        isSignedIn = false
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
