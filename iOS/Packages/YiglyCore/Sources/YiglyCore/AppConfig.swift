import Foundation

/// Values shared by the app and the keyboard. Both targets must use the same
/// App Group and Keychain access group (see project.yml entitlements).
public enum AppConfig {
    /// Production API (Heroku). Same base URL the Android app uses.
    public static let productionAPIBaseURL = URL(string: "https://yiglychecker-api-db06ea020fe1.herokuapp.com/v1/")!

    /// The API this build talks to: `YiglyAPIBaseURL` from Info.plist (set from the build
    /// setting `YIGLY_API_BASE_URL`, e.g. only for Debug in Secrets.xcconfig) when it is
    /// set, otherwise production. Debug builds can point at a local or staging server without
    /// a code change (audit AND-IOS-25).
    public static let apiBaseURL = resolveAPIBaseURL(override: Bundle.main.object(forInfoDictionaryKey: "YiglyAPIBaseURL") as? String)

    /// `override` when it is an https URL, or http on this machine (localhost, 127.0.0.1) for a
    /// local server; otherwise production. Ends in "/" so paths are appended under it.
    static func resolveAPIBaseURL(override: String?) -> URL {
        let value = override?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        guard !value.isEmpty, let url = URL(string: value.hasSuffix("/") ? value : value + "/"),
              let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased() else {
            return productionAPIBaseURL
        }
        let local = ["localhost", "127.0.0.1"].contains(host)
        guard scheme == "https" || (scheme == "http" && local) else { return productionAPIBaseURL }
        return url
    }

    /// The website. The app never links to its pricing or any payment page: Apple's rules (App Review
    /// Guideline 3.1.1 / 3.1.3) forbid steering people to buy outside the app, and payments are off in
    /// the app for now (Tashi, 2026-12-09). Upgrade opens the Account tab instead.
    public static let websiteURL = URL(string: "https://yiglychecker.kharagedition.com/")!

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

    /// The in-app Premium price page with StoreKit 2 (`PlansView`, `PurchaseManager`) and its invite
    /// card. **Stays false** until (1) the App Store Connect products
    /// `PremiumProducts.monthly` / `.yearly` exist with the Paid Apps agreement active, and (2) the
    /// backend's `POST /v1/billing/apple/verify` is deployed (docs/billing/APP-STORE-BILLING.md).
    /// While false, Upgrade / Compare plans are hidden (the keyboard's Upgrade opens the Account tab),
    /// nothing links to a payment page, and StoreKit is never started.
    public static let inAppPurchasesEnabled = false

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
