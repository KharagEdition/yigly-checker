import FirebaseCore
import GoogleSignIn
import SwiftUI
import YiglyCore

@main
struct YiglyCheckerApp: App {
    @StateObject private var session = SessionModel()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        // Without GoogleService-Info.plist Firebase would crash at launch; the
        // sign-in screen explains what's missing instead (see iOS/README.md).
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
        }
        // Tokens an older build stored as backup-eligible move to ThisDeviceOnly.
        KeychainTokenStore.shared.upgradeAccessibility()
        // Product events (never the user's text): docs/design/FEEDBACK-AND-TRACKING.md, Part 2.
        AppAnalytics.configure(api: APIClient())
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(session)
                .onOpenURL { GIDSignIn.sharedInstance.handle($0) }
        }
        .onChange(of: scenePhase) { phase in
            switch phase {
            case .active: AppAnalytics.appBecameActive()
            case .background: AppAnalytics.appEnteredBackground()
            default: break
            }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var session: SessionModel

    var body: some View {
        if session.isSignedIn && session.showsCheckInbox {
            CheckInboxView().trackScreen("check_inbox")
        } else if session.isSignedIn {
            MainTabView().trackScreen("home")
        } else {
            SignInView().trackScreen("sign_in")
        }
    }
}
