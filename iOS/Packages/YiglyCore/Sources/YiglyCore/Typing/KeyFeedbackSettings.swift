import Foundation

/// Key click and haptic switches. The app writes them to the App Group
/// `UserDefaults`; the keyboard reads them. Both default to on.
public struct KeyFeedbackSettings: Equatable, Sendable {
    public static let soundKey = "soundEnabled"
    public static let hapticsKey = "hapticsEnabled"

    public var sound: Bool
    public var haptics: Bool

    public init(sound: Bool = true, haptics: Bool = true) {
        self.sound = sound
        self.haptics = haptics
    }

    /// Reads the switches; a missing value (or no App Group access, as for a
    /// keyboard without Full Access) counts as on.
    public init(defaults: UserDefaults?) {
        self.sound = defaults?.object(forKey: Self.soundKey) as? Bool ?? true
        self.haptics = defaults?.object(forKey: Self.hapticsKey) as? Bool ?? true
    }

    /// What the keyboard can actually do. iOS gives a keyboard extension input
    /// clicks and haptics only with Full Access, so without it both are off
    /// (and the keyboard skips the calls instead of making silent ones).
    public func effective(hasFullAccess: Bool) -> KeyFeedbackSettings {
        hasFullAccess ? self : KeyFeedbackSettings(sound: false, haptics: false)
    }
}

/// Light or dark keys. The host app's `keyboardAppearance` wins; with
/// `.default` the keyboard follows the system setting.
public enum KeyboardTheme: Equatable, Sendable {
    case light, dark

    public enum HostRequest: Sendable { case `default`, light, dark }

    public static func resolve(host: HostRequest, systemIsDark: Bool) -> KeyboardTheme {
        switch host {
        case .light: return .light
        case .dark: return .dark
        case .default: return systemIsDark ? .dark : .light
        }
    }
}
