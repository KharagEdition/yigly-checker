import SwiftUI
import YiglyCore

/// Signed-in app: Home (keyboard setup), History, Account, Settings.
/// Same sections as the Android app's home, profile and settings screens.
struct MainTabView: View {
    @EnvironmentObject private var session: SessionModel
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        TabView(selection: $router.tab) {
            HomeView()
                .tabItem { Label("Home", systemImage: "keyboard") }
                .tag(AppRouter.Tab.home)
            HistoryView()
                .tabItem { Label("History", systemImage: "clock.arrow.circlepath") }
                .tag(AppRouter.Tab.history)
            AccountView()
                .tabItem { Label("Account", systemImage: "person.crop.circle") }
                .tag(AppRouter.Tab.account)
            SettingsView()
                .tabItem { Label("Settings", systemImage: "gearshape") }
                .tag(AppRouter.Tab.settings)
        }
        // No App Store purchases until the server can verify them (AccountView): PurchaseManager
        // is not started, so nothing is bought, listened for or sent to /billing/apple/verify.
    }
}

/// The selected tab, so links from the keyboard (`AppDeepLink`) can open a tab.
@MainActor
final class AppRouter: ObservableObject {
    enum Tab: Hashable { case home, history, account, settings }

    @Published var tab: Tab = .home

    func open(_ link: AppDeepLink) {
        switch link {
        case .keyboardSettings: tab = .settings
        }
    }
}

/// Links shared with the Android app (AppConstant.kt).
enum AppLinks {
    static let privacyPolicy = URL(string: "https://kharagedition.github.io/privacy-policy/yigly-checker.html")!
    static let terms = URL(string: "https://kharagedition.github.io/term-and-condition/yigly-checker.html")!
    static let website = URL(string: "https://kharagedition.com")!
    static let supportEmail = "support@kharagedition.com"
    /// Apple's standard EULA, required next to auto-renewing subscriptions
    /// unless the app ships its own.
    static let appleEULA = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!

    static func mail(subject: String) -> URL? {
        var components = URLComponents()
        components.scheme = "mailto"
        components.path = supportEmail
        components.queryItems = [URLQueryItem(name: "subject", value: subject)]
        return components.url
    }
}
