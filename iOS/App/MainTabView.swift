import SwiftUI

/// Signed-in app: Home (keyboard setup), History, Account, Settings.
/// Same sections as the Android app's home, profile and settings screens.
struct MainTabView: View {
    @EnvironmentObject private var session: SessionModel
    @StateObject private var purchases = PurchaseManager()

    var body: some View {
        TabView {
            HomeView()
                .tabItem { Label("Home", systemImage: "keyboard") }
            HistoryView()
                .tabItem { Label("History", systemImage: "clock.arrow.circlepath") }
            AccountView()
                .tabItem { Label("Account", systemImage: "person.crop.circle") }
            SettingsView()
                .tabItem { Label("Settings", systemImage: "gearshape") }
        }
        .environmentObject(purchases)
        .task { purchases.start(api: session.api, userID: session.userID) }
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
