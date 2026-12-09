import Foundation

/// The five Fitzpatrick skin tones (U+1F3FB–U+1F3FF) and the plain yellow default, for hand and
/// person emoji (Android's `EmojiSkinTone`, same list and raw values). The keyboard remembers one
/// choice (`KeyboardSettings.emojiSkinTone`) and draws and types every emoji that takes a tone with
/// it; long-press such an emoji to choose another.
public enum EmojiSkinTone: String, CaseIterable, Sendable {
    case `default`, light, mediumLight, medium, mediumDark, dark

    /// Unknown or missing values read as `default`.
    public init(raw: String?) {
        self = raw.flatMap(EmojiSkinTone.init(rawValue:)) ?? .default
    }

    /// The modifier added after the emoji ("" for the default yellow).
    public var modifier: String {
        switch self {
        case .default: return ""
        case .light: return "\u{1F3FB}"
        case .mediumLight: return "\u{1F3FC}"
        case .medium: return "\u{1F3FD}"
        case .mediumDark: return "\u{1F3FE}"
        case .dark: return "\u{1F3FF}"
        }
    }

    /// Unicode `Emoji_Modifier_Base` (emoji-data.txt, Emoji 15): the emoji a tone may follow.
    /// The same ranges as Android's `EmojiSkinTone.BASES`.
    static let bases: [ClosedRange<UInt32>] = [
        0x261D...0x261D, 0x26F9...0x26F9, 0x270A...0x270D, 0x1F385...0x1F385, 0x1F3C2...0x1F3C4,
        0x1F3C7...0x1F3C7, 0x1F3CA...0x1F3CC, 0x1F442...0x1F443, 0x1F446...0x1F450, 0x1F466...0x1F478,
        0x1F47C...0x1F47C, 0x1F481...0x1F483, 0x1F485...0x1F487, 0x1F48F...0x1F48F, 0x1F491...0x1F491,
        0x1F4AA...0x1F4AA, 0x1F574...0x1F575, 0x1F57A...0x1F57A, 0x1F590...0x1F590, 0x1F595...0x1F596,
        0x1F645...0x1F647, 0x1F64B...0x1F64F, 0x1F6A3...0x1F6A3, 0x1F6B4...0x1F6B6, 0x1F6C0...0x1F6C0,
        0x1F6CC...0x1F6CC, 0x1F90C...0x1F90C, 0x1F90F...0x1F90F, 0x1F918...0x1F91F, 0x1F926...0x1F926,
        0x1F930...0x1F939, 0x1F93C...0x1F93E, 0x1F977...0x1F977, 0x1F9B5...0x1F9B6, 0x1F9B8...0x1F9B9,
        0x1F9BB...0x1F9BB, 0x1F9CD...0x1F9CF, 0x1F9D1...0x1F9DD, 0x1FAC3...0x1FAC5, 0x1FAF0...0x1FAF8,
    ]
    private static let variationSelector: UInt32 = 0xFE0F
    private static let modifiers: ClosedRange<UInt32> = 0x1F3FB...0x1F3FF

    /// The emoji without any tone (and without the emoji presentation selector).
    public static func base(_ emoji: String) -> String {
        var scalars = String.UnicodeScalarView()
        for scalar in emoji.unicodeScalars where scalar.value != variationSelector && !modifiers.contains(scalar.value) {
            scalars.append(scalar)
        }
        return String(scalars)
    }

    /// The same emoji, whatever its tone.
    public static func sameEmoji(_ a: String, _ b: String) -> Bool { base(a) == base(b) }

    /// True for a single hand or person emoji that a tone may follow.
    public static func takesTone(_ emoji: String) -> Bool {
        let scalars = Array(base(emoji).unicodeScalars)
        guard scalars.count == 1 else { return false }
        return bases.contains { $0.contains(scalars[0].value) }
    }

    /// `emoji` in `tone`; emoji that take no tone come back unchanged.
    public static func apply(_ emoji: String, _ tone: EmojiSkinTone) -> String {
        guard takesTone(emoji) else { return emoji }
        return base(emoji) + tone.modifier
    }
}
