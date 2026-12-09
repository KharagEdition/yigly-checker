import Foundation

/// One keyboard colour set, as `0xAARRGGBB`: the tokens of docs/design/COLORS.md, "Keyboard themes".
/// The keyboard reads its colours from here only. Same table as Android's `KeyboardColorTheme.kt`.
public struct KeyboardTokens: Equatable, Sendable {
    /// Behind the keys.
    public let ground: UInt32
    /// Behind the suggestion bar.
    public let bar: UInt32
    /// Letter keys.
    public let key: UInt32
    /// Shift, ⌫, 123, language.
    public let keyFn: UInt32
    /// Letters on every key, suggestions.
    public let keyText: UInt32
    /// Bar icons, Wylie Latin in the bar.
    public let keySub: UInt32
    /// A letter key while held.
    public let pressed: UInt32
    /// Return key, chosen long-press letter.
    public let accent: UInt32
    public let onAccent: UInt32
    /// Key preview and long-press strip.
    public let popup: UInt32
    public let shadow: UInt32

    static let opaque: UInt32 = 0xFF00_0000

    /// Light set: the bar is the ground and a held letter key takes the function-key colour.
    static func light(_ ground: UInt32, _ key: UInt32, _ keyFn: UInt32, _ keyText: UInt32, _ keySub: UInt32,
                      _ accent: UInt32, _ onAccent: UInt32, _ popup: UInt32) -> KeyboardTokens {
        make(ground, key, keyFn, keyText, keySub, accent, onAccent, popup, shadow: 0x4D00_0000)
    }

    static func dark(_ ground: UInt32, _ key: UInt32, _ keyFn: UInt32, _ keyText: UInt32, _ keySub: UInt32,
                     _ accent: UInt32, _ onAccent: UInt32, _ popup: UInt32) -> KeyboardTokens {
        make(ground, key, keyFn, keyText, keySub, accent, onAccent, popup, shadow: 0x9900_0000)
    }

    private static func make(_ ground: UInt32, _ key: UInt32, _ keyFn: UInt32, _ keyText: UInt32,
                             _ keySub: UInt32, _ accent: UInt32, _ onAccent: UInt32, _ popup: UInt32,
                             shadow: UInt32) -> KeyboardTokens {
        KeyboardTokens(ground: opaque | ground, bar: opaque | ground, key: opaque | key, keyFn: opaque | keyFn,
                       keyText: opaque | keyText, keySub: opaque | keySub, pressed: opaque | keyFn,
                       accent: opaque | accent, onAccent: opaque | onAccent, popup: opaque | popup, shadow: shadow)
    }
}

/// The keyboard's colour themes. Each has a light and a dark set; which one shows follows the app
/// or the text field (`KeyboardTheme.resolve`). Colour themes are free. Mistake red and fix green are
/// not here: they belong to the ✨ panel, which keeps the app palette in every theme.
public enum KeyboardColorTheme: String, CaseIterable, Sendable {
    case paper, night, snow, saffron, maroon, turquoise, juniper

    public static let `default`: KeyboardColorTheme = .paper

    /// An unknown or missing value (an older or newer app wrote it) falls back to Paper.
    public init(raw: String?) {
        self = raw.flatMap(KeyboardColorTheme.init(rawValue:)) ?? .default
    }

    /// The set to draw with: dark when the keyboard shows dark.
    public func tokens(dark: Bool) -> KeyboardTokens { dark ? darkSet : lightSet }

    /// The name in the picker: an English key of the app's string tables (shown with `L`).
    public var title: String {
        switch self {
        case .paper: return "Paper"
        case .night: return "Night"
        case .snow: return "Snow"
        case .saffron: return "Saffron"
        case .maroon: return "Maroon"
        case .turquoise: return "Turquoise"
        case .juniper: return "Juniper"
        }
    }

    public var lightSet: KeyboardTokens {
        switch self {
        case .paper: return .light(0xD1D4D9, 0xFFFFFF, 0xABB0BA, 0x000000, 0x555557, 0x1155CC, 0xFFFFFF, 0xFFFFFF)
        case .night: return .light(0xC9CEE0, 0xF1F3FA, 0xA9B0CC, 0x14182B, 0x434A66, 0x1F4FB8, 0xFFFFFF, 0xF1F3FA)
        case .snow: return .light(0xDCE7EE, 0xFFFFFF, 0xB9CBD8, 0x0E1A24, 0x45596A, 0x1155CC, 0xFFFFFF, 0xFFFFFF)
        case .saffron: return .light(0xF0D49C, 0xFFF8EA, 0xDDB461, 0x2A1A05, 0x5E4313, 0x1150C0, 0xFFFFFF, 0xFFF8EA)
        case .maroon: return .light(0xE6CFCF, 0xFFF7F6, 0xC79797, 0x2B0D10, 0x62323A, 0x1155CC, 0xFFFFFF, 0xFFF7F6)
        case .turquoise: return .light(0xBFE3DF, 0xF4FBFA, 0x8CC9C2, 0x06231F, 0x2A5550, 0x1150C0, 0xFFFFFF, 0xF4FBFA)
        case .juniper: return .light(0xCFDCCB, 0xF7FAF5, 0xA6BDA0, 0x13200F, 0x3A5034, 0x1155CC, 0xFFFFFF, 0xF7FAF5)
        }
    }

    public var darkSet: KeyboardTokens {
        switch self {
        case .paper: return .dark(0x2B2B2D, 0x6B6B6D, 0x464648, 0xFFFFFF, 0xB0B0B0, 0x8AB4F8, 0x062E6F, 0x717174)
        case .night: return .dark(0x0B1020, 0x28304C, 0x181E33, 0xE8ECF8, 0x9AA3C0, 0x8AB4F8, 0x0B1F4A, 0x323B5C)
        case .snow: return .dark(0x1A2229, 0x3A4853, 0x27323B, 0xF2F7FA, 0xA9BAC6, 0x9CC2FA, 0x0B2550, 0x45545F)
        case .saffron: return .dark(0x2A1C0A, 0x5A3E14, 0x3D2A0D, 0xFFF1D6, 0xD9B98A, 0x9CC2FA, 0x0B2550, 0x6A4A1A)
        case .maroon: return .dark(0x2A0E12, 0x5C1F27, 0x40141A, 0xFBEDEE, 0xD7A9AE, 0x9CC2FA, 0x0B2550, 0x6B2731)
        case .turquoise: return .dark(0x0C2624, 0x1E4A46, 0x143532, 0xE6F7F5, 0x9CCFC8, 0x9CC2FA, 0x0B2550, 0x285A55)
        case .juniper: return .dark(0x141E13, 0x2F432C, 0x1F2D1D, 0xEEF5EC, 0xA9C2A3, 0x9CC2FA, 0x0B2550, 0x3A5236)
        }
    }
}

/// The keyboard's look, chosen in the app (Settings › Keyboard theme) and read by the keyboard
/// from the App Group defaults. Same keys as Android's `KeyboardLookSettings`.
public struct KeyboardLookSettings: @unchecked Sendable {
    public enum Key {
        public static let theme = "keyboardTheme"
        public static let photo = "keyboardPhoto"
        public static let photoDim = "keyboardPhotoDim"
        /// Counts the copies the app saved, so the keyboard decodes the photo again only after a new one.
        public static let photoVersion = "keyboardPhotoVersion"
        /// Android's "Borderless keys" key (K2); iOS reads it so the photo's dimming floor applies
        /// as soon as the switch exists here too.
        public static let borderlessKeys = "borderlessKeys"
        /// The plan the app or the keyboard last read from the server was Premium. A keyboard
        /// can't ask while hidden or offline, so "Use my photo" goes by this, like Android's cached quota.
        public static let premium = "keyboardPlanPremium"
    }

    public let defaults: UserDefaults

    public init(defaults: UserDefaults = KeyboardSettings.sharedDefaults) {
        self.defaults = defaults
    }

    public var theme: KeyboardColorTheme {
        get { KeyboardColorTheme(raw: defaults.string(forKey: Key.theme)) }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.theme) }
    }

    /// "Use my photo" is on (Premium; see `KeyboardPhoto.shows`).
    public var photo: Bool {
        get { defaults.bool(forKey: Key.photo) }
        nonmutating set { defaults.set(newValue, forKey: Key.photo) }
    }

    /// Dimming over the photo, in percent (`KeyboardPhoto.minDim`–`maxDim`); a missing or bad value
    /// reads as the default.
    public var photoDim: Int {
        get {
            switch defaults.object(forKey: Key.photoDim) {
            case let number as NSNumber: return KeyboardPhoto.clampDim(number.intValue)
            case let text as String: return Int(text).map(KeyboardPhoto.clampDim) ?? KeyboardPhoto.defaultDim
            default: return KeyboardPhoto.defaultDim
            }
        }
        nonmutating set { defaults.set(KeyboardPhoto.clampDim(newValue), forKey: Key.photoDim) }
    }

    /// Raised by the app each time it saves a new copy (`photoSaved`).
    public var photoVersion: Int { defaults.integer(forKey: Key.photoVersion) }

    public func photoSaved() {
        defaults.set(photoVersion &+ 1, forKey: Key.photoVersion)
    }

    public var borderlessKeys: Bool { defaults.bool(forKey: Key.borderlessKeys) }

    /// The last plan seen was Premium (false until one is read).
    public var premium: Bool {
        get { defaults.bool(forKey: Key.premium) }
        nonmutating set { defaults.set(newValue, forKey: Key.premium) }
    }
}

/// WCAG 2 contrast between two opaque colours (1 to 21).
public enum ColorContrast {
    public static func ratio(_ a: UInt32, _ b: UInt32) -> Double {
        let la = luminance(a)
        let lb = luminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    public static func luminance(_ argb: UInt32) -> Double {
        func channel(_ shift: UInt32) -> Double {
            let c = Double((argb >> shift) & 0xFF) / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }
}
