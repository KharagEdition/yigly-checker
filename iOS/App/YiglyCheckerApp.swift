import FirebaseCore
import GoogleSignIn
import SwiftUI

@main
struct YiglyCheckerApp: App {
    @StateObject private var session = SessionModel()

    init() {
        // Without GoogleService-Info.plist Firebase would crash at launch; the
        // sign-in screen explains what's missing instead (see iOS/README.md).
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(session)
                .onOpenURL { GIDSignIn.sharedInstance.handle($0) }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var session: SessionModel

    var body: some View {
        if session.isSignedIn && session.showsCheckInbox {
            CheckInboxView()
        } else if session.isSignedIn {
            HomeView()
        } else {
            SignInView()
        }
    }
}
