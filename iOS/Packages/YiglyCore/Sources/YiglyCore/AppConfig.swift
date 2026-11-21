import Foundation

/// Values shared by the app and the keyboard. Both targets must use the same
/// App Group and Keychain access group (see project.yml entitlements).
public enum AppConfig {
    /// Production API (Heroku). Same base URL the Android app uses.
    public static let apiBaseURL = URL(string: "https://yiglychecker-api-db06ea020fe1.herokuapp.com/v1/")!

    /// The website. Upgrade / Compare plans open its pricing until in-app payments exist.
    public static let websiteURL = URL(string: "https://yiglychecker.kharagedition.com/")!
    public static let pricingURL = URL(string: "https://yiglychecker.kharagedition.com/#pricing")!

    /// The one support address, everywhere in the app (audit DES-11). Data export still goes
    /// to it by email; account deletion is in the app (`DELETE /v1/user`).
    public static let supportEmail = "support@yiglychecker.com"

    public static func supportMailURL(subject: String) -> URL? {
        var components = URLComponents()
        components.scheme = "mailto"
        components.path = supportEmail
        components.queryItems = [URLQueryItem(name: "subject", value: subject)]
        return components.url
    }

    /// Sign in with Apple stays off until the Apple Developer Program, the Firebase Apple
    /// provider and the "Sign in with Apple" capability are set up (see iOS/README.md).
    /// Nothing is shown on screen while this is false.
    public static let appleSignInEnabled = false

    /// Terms of Service and Privacy Policy, linked under the sign-in form (same as the website).
    public static let termsURL = URL(string: "https://kharagedition.github.io/term-and-condition/yigly-checker.html")!
    public static let privacyURL = URL(string: "https://kharagedition.github.io/privacy-policy/yigly-checker.html")!

    public static let appGroupID = "group.com.kharagedition.yiglychecker"

    public static let keychainService = "com.kharagedition.yiglychecker.auth"

    /// `$(AppIdentifierPrefix)com.kharagedition.yiglychecker.shared`, injected through
    /// each target's Info.plist so the team prefix doesn't have to be hard-coded.
    public static var keychainAccessGroup: String? {
        Bundle.main.object(forInfoDictionaryKey: "YiglyKeychainAccessGroup") as? String
    }

    /// Server-side limits (backend zod schemas). Grammar allows 5000, the rest 3000.
    public static let maxGrammarLength = 5000
    public static let maxRewriteLength = 3000
}
