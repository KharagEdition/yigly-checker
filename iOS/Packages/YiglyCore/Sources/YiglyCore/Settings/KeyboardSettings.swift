import Foundation

/// Preferences set in the app and read by the keyboard, stored in the App Group
/// `UserDefaults`. `script` and `wylie` are the keys `TypingEngine` already reads
/// and writes, so the keyboard picks them up once it builds its engine with
/// `KeyboardSettings.sharedDefaults` (KeyboardModel does). `TypingEngine` also
/// reads `autocorrect`; the key click and haptic switches use the keys of the
/// keyboard's `KeyFeedbackSettings` (`soundEnabled`, `hapticsEnabled`).
public struct KeyboardSettings: @unchecked Sendable {
    public enum Key {
        public static let script = "script"
        public static let wylie = "wylie"
        public static let autocorrect = "autocorrect"
        public static let keySound = "soundEnabled"
        public static let haptics = "hapticsEnabled"
        public static let saveHistory = "saveHistory"
        // Same keys as Android's KeyboardSettings (KeyValueStore.kt).
        public static let numberRow = "numberRow"
        public static let keyboardHeight = "keyboardHeight"
        public static let keyPreview = "keyPreview"
        public static let recentEmoji = "recentEmoji"
        public static let clipboardHistory = "clipboardHistoryEnabled"
        /// The Tibetan grammar rules read the field while typing (`TypingRules`).
        public static let checkWhileTyping = "checkWhileTyping"
        // Clipboard choices (K3), read by `ClipboardHistory`; same keys and values as Android.
        public static let clipboardKeep = "clipboardKeep"
        public static let clipboardLimit = "clipboardLimit"
    }

    /// The App Group defaults; standard defaults where the group isn't available
    /// (Linux tests, builds without the entitlement).
    public static var sharedDefaults: UserDefaults {
        UserDefaults(suiteName: AppConfig.appGroupID) ?? .standard
    }

    public let defaults: UserDefaults

    public init(defaults: UserDefaults = KeyboardSettings.sharedDefaults) {
        self.defaults = defaults
        defaults.register(defaults: [
            Key.script: TypingEngine.Script.tibetan.rawValue,
            Key.wylie: false,
            Key.autocorrect: true,
            Key.keySound: true,
            Key.haptics: true,
            Key.saveHistory: true,
            Key.numberRow: false,
            Key.keyboardHeight: KeyboardHeight.normal.rawValue,
            Key.keyPreview: true,
            Key.clipboardHistory: true,
            Key.checkWhileTyping: false,
        ])
    }

    /// The script the keyboard opens with. The keyboard also saves the last one used here.
    public var script: TypingEngine.Script {
        get { TypingEngine.Script(rawValue: defaults.string(forKey: Key.script) ?? "") ?? .tibetan }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.script) }
    }

    /// Tibetan is typed with Extended Wylie on Latin keys.
    public var wylie: Bool {
        get { defaults.bool(forKey: Key.wylie) }
        nonmutating set { defaults.set(newValue, forKey: Key.wylie) }
    }

    /// Autocorrect on space (English and Tibetan).
    public var autocorrect: Bool {
        get { defaults.bool(forKey: Key.autocorrect) }
        nonmutating set { defaults.set(newValue, forKey: Key.autocorrect) }
    }

    /// Key click sound (the system click, which also follows the iPhone's own setting).
    public var keySound: Bool {
        get { defaults.bool(forKey: Key.keySound) }
        nonmutating set { defaults.set(newValue, forKey: Key.keySound) }
    }

    /// A light haptic tap on each key (needs Full Access on iOS).
    public var haptics: Bool {
        get { defaults.bool(forKey: Key.haptics) }
        nonmutating set { defaults.set(newValue, forKey: Key.haptics) }
    }

    /// Keep a local history of checks and rewrites (History tab).
    public var saveHistory: Bool {
        get { defaults.bool(forKey: Key.saveHistory) }
        nonmutating set { defaults.set(newValue, forKey: Key.saveHistory) }
    }

    /// A row of digits above the letters (English 1–0, Tibetan ༡–༠).
    public var numberRow: Bool {
        get { defaults.bool(forKey: Key.numberRow) }
        nonmutating set { defaults.set(newValue, forKey: Key.numberRow) }
    }

    /// The Tibetan grammar rules read the field a moment after typing stops and ✨ shows how many fixes
    /// they found. Runs on the phone; nothing is sent. Off by default (as Android's "Check while typing").
    public var checkWhileTyping: Bool {
        get { defaults.bool(forKey: Key.checkWhileTyping) }
        nonmutating set { defaults.set(newValue, forKey: Key.checkWhileTyping) }
    }

    /// The keyboard keeps what you copy for its 📋 page.
    public var clipboardHistory: Bool {
        get { defaults.bool(forKey: Key.clipboardHistory) }
        nonmutating set { defaults.set(newValue, forKey: Key.clipboardHistory) }
    }

    /// How long an unpinned clip stays in the 📋 list. Default one hour, as before the choice existed.
    public var clipboardKeep: ClipboardKeep {
        get { ClipboardKeep(raw: defaults.string(forKey: Key.clipboardKeep)) }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.clipboardKeep) }
    }

    public static let clipboardLimits = [10, 25, 50]
    public static let defaultClipboardLimit = 25

    /// How many unpinned clips the 📋 list keeps: one of `clipboardLimits`. Read as a number or a
    /// string (Android stores a string); anything else is the default.
    public var clipboardLimit: Int {
        get {
            let stored = defaults.object(forKey: Key.clipboardLimit)
            let value = (stored as? Int) ?? (stored as? String).flatMap { Int($0) }
            return value.flatMap { Self.clipboardLimits.contains($0) ? $0 : nil } ?? Self.defaultClipboardLimit
        }
        nonmutating set {
            if Self.clipboardLimits.contains(newValue) {
                defaults.set(newValue, forKey: Key.clipboardLimit)
            } else {
                defaults.removeObject(forKey: Key.clipboardLimit)
            }
        }
    }

    public static let recentEmojiLimit = 32

    /// Emoji used last, most recent first (at most `recentEmojiLimit`). Stored as one string
    /// joined by newlines, as on Android.
    public var recentEmoji: [String] {
        get {
            (defaults.string(forKey: Key.recentEmoji) ?? "").components(separatedBy: "\n").filter { !$0.isEmpty }
        }
        nonmutating set {
            defaults.set(newValue.prefix(Self.recentEmojiLimit).joined(separator: "\n"), forKey: Key.recentEmoji)
        }
    }

    /// Puts `emoji` first in the recent list.
    public func useEmoji(_ emoji: String) {
        recentEmoji = [emoji] + recentEmoji.filter { $0 != emoji }
    }

    /// How tall the keys are.
    public var keyboardHeight: KeyboardHeight {
        get { KeyboardHeight(raw: defaults.string(forKey: Key.keyboardHeight)) }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.keyboardHeight) }
    }

    /// The enlarged balloon over a pressed key (the long-press strip opens either way).
    public var keyPreview: Bool {
        get { defaults.bool(forKey: Key.keyPreview) }
        nonmutating set { defaults.set(newValue, forKey: Key.keyPreview) }
    }
}

/// How tall the keys are, relative to the default (same values as Android).
public enum KeyboardHeight: String, CaseIterable, Sendable {
    case short, normal, tall

    /// Unknown or missing values read as `normal`.
    public init(raw: String?) {
        self = raw.flatMap(KeyboardHeight.init(rawValue:)) ?? .normal
    }

    public var scale: Double {
        switch self {
        case .short: return 0.88
        case .normal: return 1
        case .tall: return 1.12
        }
    }

    public var title: String {
        switch self {
        case .short: return "Short"
        case .normal: return "Normal"
        case .tall: return "Tall"
        }
    }
}

/// How long the 📋 list keeps an unpinned clip (same raw values as Android's `ClipboardKeep`).
public enum ClipboardKeep: String, CaseIterable, Sendable {
    case hour, day
    case untilDeleted = "forever"

    /// Unknown or missing values read as `hour`.
    public init(raw: String?) {
        self = raw.flatMap(ClipboardKeep.init(rawValue:)) ?? .hour
    }

    /// nil = until the user deletes it.
    public var seconds: TimeInterval? {
        switch self {
        case .hour: return 60 * 60
        case .day: return 24 * 60 * 60
        case .untilDeleted: return nil
        }
    }

    /// English key for the settings chip (`L` in the app).
    public var title: String {
        switch self {
        case .hour: return "1 hour"
        case .day: return "1 day"
        case .untilDeleted: return "Until deleted"
        }
    }

    /// English key for the empty 📋 page.
    public var emptyClipboardText: String {
        switch self {
        case .hour: return "Copy text in any app and it shows up here for an hour. Pin an item to keep it."
        case .day: return "Copy text in any app and it shows up here for a day. Pin an item to keep it."
        case .untilDeleted: return "Copy text in any app and it shows up here until you remove it."
        }
    }
}
