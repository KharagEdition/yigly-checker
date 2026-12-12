import Foundation

/// The sound a key makes (Settings › Key sound), the same three for the English and Tibetan
/// layouts. The app writes the choice to the App Group under `KeySound.key`; the keyboard reads
/// it when it appears. `soft` is the iPhone's own keyboard click; the other two are Yigly's own
/// samples (iOS/Shared/KeySounds, made by iOS/Tools/KeySounds/generate_key_sounds.py).
public enum KeySound: String, CaseIterable, Sendable {
    case soft, typewriter, pop

    /// App Group key of the choice.
    public static let key = "keySoundChoice"
    public static let `default` = KeySound.soft

    /// Unknown or missing values read as `soft`, the sound the keyboard had before the choice.
    public init(raw: String?) {
        self = raw.flatMap(KeySound.init(rawValue:)) ?? .default
    }

    /// English key for the settings row (`L` in the app).
    public var title: String {
        switch self {
        case .soft: return "Soft click"
        case .typewriter: return "Typewriter"
        case .pop: return "Pop"
        }
    }

    /// Which variant of the sound a key plays, as the iPhone keyboard has three clicks.
    public enum Kind: String, CaseIterable, Sendable {
        /// A key that types a character (letters, digits, punctuation, emoji, a pasted clip).
        case letter
        case delete
        /// Space, return, Shift and every other key that types no character.
        case modifier

        public static func of(_ action: KeyAction) -> Kind {
            switch action {
            case .text: return .letter
            case .backspace: return .delete
            case .shift, .space, .returnKey, .nextKeyboard, .page, .switchScript, .toggleWylie, .subjoin:
                return .modifier
            }
        }
    }

    /// Where a sound comes from: a system sound (`AudioServicesPlaySystemSound` with this number)
    /// or a file in the bundle, registered once with `AudioServicesCreateSystemSoundID`.
    public enum Source: Equatable, Sendable {
        case system(UInt32)
        /// Resource name without the extension (`fileExtension`).
        case file(String)
    }

    public static let fileExtension = "wav"

    /// The iPhone keyboard's own three clicks: letter, delete, and space/return/Shift.
    public static func systemClick(_ kind: Kind) -> UInt32 {
        switch kind {
        case .letter: return 1104
        case .delete: return 1155
        case .modifier: return 1156
        }
    }

    public func source(for kind: Kind) -> Source {
        switch self {
        case .soft: return .system(Self.systemClick(kind))
        case .typewriter, .pop: return .file(fileName(for: kind))
        }
    }

    /// `key_<sound>` for a letter, `key_<sound>_delete`, `key_<sound>_modifier`.
    func fileName(for kind: Kind) -> String {
        kind == .letter ? "key_\(rawValue)" : "key_\(rawValue)_\(kind.rawValue)"
    }

    /// The files this sound needs registered before its first key (none for `soft`).
    public var fileNames: [String] {
        switch self {
        case .soft: return []
        case .typewriter, .pop: return Kind.allCases.map(fileName(for:))
        }
    }
}
