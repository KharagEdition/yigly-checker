import Foundation

/// How strong the haptic tap on a key is (Settings › Vibration strength). Same key and values as
/// Android's `KeyVibration`.
public enum KeyHaptic: String, CaseIterable, Sendable {
    case light, medium, strong

    /// App Group key of the choice.
    public static let key = "hapticStrength"
    /// The tap was always light before the choice existed, which many people did not feel.
    public static let `default` = KeyHaptic.medium

    /// Unknown or missing values read as `medium`.
    public init(raw: String?) {
        self = raw.flatMap(KeyHaptic.init(rawValue:)) ?? .default
    }

    /// English key for the settings chip (`L` in the app).
    public var title: String {
        switch self {
        case .light: return "Light"
        case .medium: return "Medium"
        case .strong: return "Strong"
        }
    }
}

/// Key click and haptic switches and the chosen key sound. The app writes them to the App Group
/// `UserDefaults`; the keyboard reads them. Both switches default to on, the sound to `soft`.
public struct KeyFeedbackSettings: Equatable, Sendable {
    public static let soundKey = "soundEnabled"
    public static let hapticsKey = "hapticsEnabled"

    public var sound: Bool
    public var haptics: Bool
    /// Which sound a key makes while `sound` is on (`KeySound.key` in the App Group).
    public var choice: KeySound
    /// How strong the tap is while `haptics` is on.
    public var strength: KeyHaptic

    public init(sound: Bool = true, haptics: Bool = true, choice: KeySound = .default, strength: KeyHaptic = .default) {
        self.sound = sound
        self.haptics = haptics
        self.choice = choice
        self.strength = strength
    }

    /// Reads the switches; a missing value (or no App Group access, as for a
    /// keyboard without Full Access) counts as on.
    public init(defaults: UserDefaults?) {
        self.sound = defaults?.object(forKey: Self.soundKey) as? Bool ?? true
        self.haptics = defaults?.object(forKey: Self.hapticsKey) as? Bool ?? true
        self.choice = KeySound(raw: defaults?.string(forKey: KeySound.key))
        self.strength = KeyHaptic(raw: defaults?.string(forKey: KeyHaptic.key))
    }

    /// The sound to play for a key, nil when the switch is off.
    public func source(for kind: KeySound.Kind) -> KeySound.Source? {
        sound ? choice.source(for: kind) : nil
    }

    /// What the keyboard can actually do. iOS gives a keyboard extension input
    /// clicks and haptics only with Full Access, so without it both are off
    /// (and the keyboard skips the calls instead of making silent ones).
    public func effective(hasFullAccess: Bool) -> KeyFeedbackSettings {
        hasFullAccess ? self : KeyFeedbackSettings(sound: false, haptics: false, choice: choice, strength: strength)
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
