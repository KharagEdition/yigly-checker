import Foundation

/// Links into the app, opened from the keyboard (its ⚙ button), like Android's
/// `openKeyboard` intent extra. The scheme is registered in `project.yml` (CFBundleURLTypes).
public enum AppDeepLink: Equatable, Sendable {
    /// Settings, where the keyboard's options are.
    case keyboardSettings
    /// The Account tab, where the plan is shown (the keyboard's Upgrade). Never a website payment page.
    case account

    public static let scheme = "yiglychecker"

    public var url: URL {
        switch self {
        case .keyboardSettings: return URL(string: "\(Self.scheme)://keyboard-settings")!
        case .account: return URL(string: "\(Self.scheme)://account")!
        }
    }

    /// nil for any other URL (Google sign-in callbacks, unknown paths).
    public init?(url: URL) {
        guard url.scheme?.lowercased() == Self.scheme else { return nil }
        switch url.host?.lowercased() {
        case "keyboard-settings": self = .keyboardSettings
        case "account": self = .account
        default: return nil
        }
    }
}
