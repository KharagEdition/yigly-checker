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
    @Published private(set) var userEmail: String?

    /// Shared with the Account, History and Settings screens.
    let api: APIClient

    init(api: APIClient = APIClient()) {
        self.api = api
        self.isSignedIn = api.isSignedIn
        let user = Auth.isConfigured ? Auth.auth().currentUser : nil
        self.userName = user?.displayName
        self.userEmail = user?.email
    }

    /// Firebase uid, which is also the backend's user id.
    var userID: String? { Auth.isConfigured ? Auth.auth().currentUser?.uid : nil }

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
            userEmail = login.user?.email ?? authResult.user.email
            isSignedIn = true
            errorMessage = nil
        } catch let error as GIDSignInError where error.code == .canceled {
            // User closed the Google sheet; nothing to report.
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    func signOut() async {
        await api.logout()
        GIDSignIn.sharedInstance.signOut()
        if Auth.isConfigured { try? Auth.auth().signOut() }
        userName = nil
        userEmail = nil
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
