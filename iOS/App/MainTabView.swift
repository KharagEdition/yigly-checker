import SwiftUI
import YiglyCore

/// Signed-in app: Home (writing, drafts, keyboard setup), History, Account, Settings.
/// Same sections as the Android app's home, profile and settings screens.
struct MainTabView: View {
    @EnvironmentObject private var session: SessionModel
    @EnvironmentObject private var router: AppRouter
    /// StoreKit purchases for the price page; started only when `AppConfig.inAppPurchasesEnabled`.
    @StateObject private var purchases = PurchaseManager()

    var body: some View {
        TabView(selection: $router.tab) {
            HomeView(api: session.api)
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
        .environmentObject(purchases)
        // While AppConfig.inAppPurchasesEnabled is false, start() returns at once: nothing is
        // bought, listened for or sent to /billing/apple/verify.
        .task { purchases.start(api: session.api, userID: session.userID) }
        .onDisappear { purchases.stop() }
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
        case .account: tab = .account
        }
    }
}

/// Links shared with the Android app (AppConstant.kt).
enum AppLinks {
    /// One copy of each URL: `AppConfig` (YiglyCore), so the sign-in footer and Settings agree.
    static let privacyPolicy = AppConfig.privacyURL
    static let terms = AppConfig.termsURL
    /// The Yigly Checker website (not the Kharag Edition company site).
    static let website = AppConfig.websiteURL
    /// One support address everywhere (DES-11): `AppConfig.supportEmail`, support@kharagedition.com.
    static let supportEmail = AppConfig.supportEmail
    /// Apple's standard EULA, required next to auto-renewing subscriptions
    /// unless the app ships its own.
    static let appleEULA = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!

    static func mail(subject: String) -> URL? { AppConfig.supportMailURL(subject: subject) }
}
