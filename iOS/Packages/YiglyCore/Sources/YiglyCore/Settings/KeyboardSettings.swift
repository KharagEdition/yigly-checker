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
        /// How strong the haptic tap is (`KeyHaptic`).
        public static let hapticStrength = KeyHaptic.key
        /// Which of the three key sounds plays (`KeySound`).
        public static let keySoundChoice = KeySound.key
        public static let saveHistory = "saveHistory"
        // Same keys as Android's KeyboardSettings (KeyValueStore.kt).
        public static let numberRow = "numberRow"
        public static let keyboardHeight = "keyboardHeight"
        public static let keyPreview = "keyPreview"
        public static let recentEmoji = "recentEmoji"
        public static let clipboardHistory = "clipboardHistoryEnabled"
        /// The Tibetan grammar rules read the field while typing (`TypingRules`).
        public static let checkWhileTyping = "checkWhileTyping"
        /// The one-tap AI buttons in the suggestion bar, comma-separated (`AiBar`; Android `aiBarButtons`).
        public static let aiBarButtons = "aiBarButtons"
        /// The skin tone of hand and person emoji (K6); same key and values as Android.
        public static let emojiSkinTone = "emojiSkinTone"
        // Clipboard choices (K3), read by `ClipboardHistory`; same keys and values as Android.
        public static let clipboardKeep = "clipboardKeep"
        public static let clipboardLimit = "clipboardLimit"
        // Size and fit (K2); same keys as Android. `keyboardHeight` now holds a percent; the old
        // "short", "normal" and "tall" are read as 88, 100 and 112 and rewritten as numbers.
        public static let keyboardHeightLandscape = "keyboardHeightLandscape"
        public static let keyTextSize = "keyTextSize"
        /// Full width, split, or split with a number pad when the phone is on its side (`LandscapeLayout`).
        public static let landscapeLayout = LandscapeLayout.key
        /// The room between the halves of the split keyboard, in percent (`SplitGap`).
        public static let splitGap = SplitGap.key
        public static let borderlessKeys = "borderlessKeys"
        // Typing switches (K4), read by `TypingEngine`; all on by default, as on Android.
        public static let doubleSpacePeriod = "doubleSpacePeriod"
        public static let backspaceUndoesAutocorrect = "backspaceUndoesAutocorrect"
        public static let autoCapitalize = "autoCapitalize"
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
            Key.keyboardHeight: KeyboardHeight.defaultPercent,
            Key.keyTextSize: KeyTextSize.defaultPercent,
            Key.borderlessKeys: false,
            Key.keyPreview: true,
            Key.clipboardHistory: true,
            Key.checkWhileTyping: false,
            Key.doubleSpacePeriod: true,
            Key.backspaceUndoesAutocorrect: true,
            Key.autoCapitalize: true,
        ])
        migrateLegacyHeight()
    }

    /// Rewrites an old height name ("short", "normal", "tall") or a string percent as a number, so
    /// the app's slider (`@AppStorage` reads numbers only) shows what the keyboard uses.
    public func migrateLegacyHeight() {
        for key in [Key.keyboardHeight, Key.keyboardHeightLandscape] {
            if let text = defaults.object(forKey: key) as? String {
                defaults.set(KeyboardHeight.percent(from: text), forKey: key)
            }
        }
    }

    /// English: two spaces after a word type ". " (Tibetan's second space turns a tsheg into a space either way).
    public var doubleSpacePeriod: Bool {
        get { defaults.bool(forKey: Key.doubleSpacePeriod) }
        nonmutating set { defaults.set(newValue, forKey: Key.doubleSpacePeriod) }
    }

    /// The backspace right after an autocorrection puts back the word as typed.
    public var backspaceUndoesAutocorrect: Bool {
        get { defaults.bool(forKey: Key.backspaceUndoesAutocorrect) }
        nonmutating set { defaults.set(newValue, forKey: Key.backspaceUndoesAutocorrect) }
    }

    /// English: Shift turns on by itself at the start of a sentence.
    public var autoCapitalize: Bool {
        get { defaults.bool(forKey: Key.autoCapitalize) }
        nonmutating set { defaults.set(newValue, forKey: Key.autoCapitalize) }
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

    /// Key sound on or off; which sound is `keySoundChoice`.
    public var keySound: Bool {
        get { defaults.bool(forKey: Key.keySound) }
        nonmutating set { defaults.set(newValue, forKey: Key.keySound) }
    }

    /// The sound a key makes: soft click (the iPhone's own), typewriter or pop.
    public var keySoundChoice: KeySound {
        get { KeySound(raw: defaults.string(forKey: Key.keySoundChoice)) }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.keySoundChoice) }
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

    /// The one-tap AI buttons at the start of the suggestion bar, in order (K1). Never set:
    /// `AiBar.defaultButtons`; an empty list is the user's choice of none.
    public var aiBarButtons: [AiAction] {
        get { AiBar.parse(defaults.string(forKey: Key.aiBarButtons)) }
        nonmutating set { defaults.set(AiBar.format(newValue), forKey: Key.aiBarButtons) }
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

    /// Puts `emoji` first in the recent list (the same emoji in another skin tone is replaced).
    public func useEmoji(_ emoji: String) {
        recentEmoji = [emoji] + recentEmoji.filter { !EmojiSkinTone.sameEmoji($0, emoji) }
    }

    /// The skin tone hand and person emoji are drawn and typed in (long-press one to change it).
    public var emojiSkinTone: EmojiSkinTone {
        get { EmojiSkinTone(raw: defaults.string(forKey: Key.emojiSkinTone)) }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.emojiSkinTone) }
    }

    /// Portrait key height, in percent of the default (`KeyboardHeight.min`–`max`).
    public var keyboardHeight: Int {
        get { KeyboardHeight.percent(from: defaults.object(forKey: Key.keyboardHeight)) }
        nonmutating set { defaults.set(KeyboardHeight.clamp(newValue), forKey: Key.keyboardHeight) }
    }

    /// Landscape key height, in percent, set apart from portrait. Until it is set it follows the
    /// portrait height, as landscape did before it had its own.
    public var landscapeHeight: Int {
        get {
            guard let stored = defaults.object(forKey: Key.keyboardHeightLandscape) else { return keyboardHeight }
            return KeyboardHeight.percent(from: stored)
        }
        nonmutating set { defaults.set(KeyboardHeight.clamp(newValue), forKey: Key.keyboardHeightLandscape) }
    }

    /// The keys in landscape: full width, split in two halves (the default), or split with a
    /// number pad between them. Portrait is always full width.
    public var landscapeLayout: LandscapeLayout {
        get { LandscapeLayout(raw: defaults.string(forKey: Key.landscapeLayout)) }
        nonmutating set { defaults.set(newValue.rawValue, forKey: Key.landscapeLayout) }
    }

    /// The room between the halves of the split keyboard, in percent of the width.
    public var splitGap: Int {
        get { (defaults.object(forKey: Key.splitGap) as? Int).map(SplitGap.clamp) ?? SplitGap.defaultPercent }
        nonmutating set { defaults.set(SplitGap.clamp(newValue), forKey: Key.splitGap) }
    }

    /// The height scale for the orientation on screen (1 = the default).
    public func heightScale(landscape: Bool) -> Double {
        Double(landscape ? landscapeHeight : keyboardHeight) / 100
    }

    /// Key label size, in percent of the default (`KeyTextSize.min`–`max`).
    public var keyTextSize: Int {
        get {
            let stored = defaults.object(forKey: Key.keyTextSize)
            let value = (stored as? Int) ?? (stored as? Double).map { Int($0.rounded()) } ?? (stored as? String).flatMap { Int($0) }
            return value.map(KeyTextSize.clamp) ?? KeyTextSize.defaultPercent
        }
        nonmutating set { defaults.set(KeyTextSize.clamp(newValue), forKey: Key.keyTextSize) }
    }

    /// Letter keys drawn without a key shape (function keys keep theirs).
    public var borderlessKeys: Bool {
        get { defaults.bool(forKey: Key.borderlessKeys) }
        nonmutating set { defaults.set(newValue, forKey: Key.borderlessKeys) }
    }

    /// The enlarged balloon over a pressed key (the long-press strip opens either way).
    public var keyPreview: Bool {
        get { defaults.bool(forKey: Key.keyPreview) }
        nonmutating set { defaults.set(newValue, forKey: Key.keyPreview) }
    }
}

/// How tall the keys are, in percent of the default, from a slider in steps of `step` (same rules
/// as Android's `KeyboardHeight`).
public enum KeyboardHeight {
    public static let min = 80
    public static let max = 130
    public static let defaultPercent = 100
    public static let step = 2

    /// The three choices the slider replaced, with the percent each one meant.
    static let legacy = ["short": 88, "normal": 100, "tall": 112]

    public static func clamp(_ percent: Int) -> Int { Swift.min(Swift.max(percent, min), max) }

    /// A saved value: a number (Int, Double or string), or one of the old names (migrated).
    /// Anything else is the default.
    public static func percent(from stored: Any?) -> Int {
        switch stored {
        case let number as Int: return clamp(number)
        case let number as Double: return clamp(Int(number.rounded()))
        case let text as String:
            if let old = legacy[text] { return old }
            return Int(text).map(clamp) ?? defaultPercent
        default: return defaultPercent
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

/// Key label size, in percent of the default (same as Android's `KeyTextSize`).
public enum KeyTextSize {
    public static let min = 80
    public static let max = 140
    public static let defaultPercent = 100
    public static let step = 5

    public static func clamp(_ percent: Int) -> Int { Swift.min(Swift.max(percent, min), max) }
}
