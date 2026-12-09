import Foundation

/// The emoji page's categories (the same code point blocks as Android's `EmojiCatalog`). Only
/// characters this system knows as emoji are listed, so an older iOS without the newest emoji
/// leaves them out (Android checks the font instead). Emoji that default to text style get
/// U+FE0F so they draw in colour.
public enum EmojiCatalog {
    public struct Category: Identifiable, Equatable, Sendable {
        public let id: String
        /// The tab's emoji.
        public let icon: String
        public let emoji: [String]
    }

    public static let categories: [Category] = [
        make("smileys", "😀", [0x1F600...0x1F64F, 0x1F910...0x1F92F, 0x1F970...0x1F97A, 0x1FAE0...0x1FAE8]),
        make("people", "👍", [0x1F446...0x1F450, 0x270C...0x270C, 0x270B...0x270B, 0x261D...0x261D, 0x270A...0x270A,
                              0x1F466...0x1F487, 0x1F4AA...0x1F4AA, 0x1F9D0...0x1F9DF, 0x1F64B...0x1F64F]),
        make("hearts", "❤️", [0x2764...0x2764, 0x1F493...0x1F49F, 0x1F5A4...0x1F5A4, 0x1F90D...0x1F90E,
                              0x1FA75...0x1FA77, 0x1F48B...0x1F48C]),
        make("animals", "🐶", [0x1F400...0x1F43F, 0x1F980...0x1F9AE, 0x1F331...0x1F344, 0x1F338...0x1F33F]),
        make("food", "🍎", [0x1F345...0x1F37F, 0x1F950...0x1F96F, 0x1F9C0...0x1F9CB]),
        make("activity", "⚽", [0x26BD...0x26BE, 0x26F3...0x26F3, 0x1F3C0...0x1F3D3, 0x1F380...0x1F393, 0x1F3A0...0x1F3BF]),
        make("travel", "🚗", [0x1F680...0x1F6C5, 0x1F3D4...0x1F3F0, 0x1F30D...0x1F320]),
        make("objects", "💡", [0x1F4A1...0x1F4FF, 0x1F50A...0x1F53D, 0x1F550...0x1F567]),
        make("symbols", "☸️", symbols.map { $0...$0 }),
    ].filter { !$0.emoji.isEmpty }

    private static let symbols: [UInt32] = [
        0x2638, 0x262F, 0x1F549, 0x1F64F, 0x2705, 0x274C, 0x2753, 0x2757, 0x2B50, 0x1F31F, 0x2728, 0x1F525,
        0x1F4AF, 0x267B, 0x2714, 0x2795, 0x2796, 0x27A1, 0x1F197, 0x1F195, 0x1F199,
    ]

    private static func make(_ id: String, _ icon: String, _ blocks: [ClosedRange<UInt32>]) -> Category {
        var seen = Set<String>()
        let emoji = blocks.flatMap { Array($0) }.compactMap(emoji(for:)).filter { seen.insert($0).inserted }
        return Category(id: id, icon: icon, emoji: emoji)
    }

    /// The emoji for one code point, or nil if this system doesn't know it as an emoji.
    static func emoji(for codePoint: UInt32) -> String? {
        guard let scalar = Unicode.Scalar(codePoint) else { return nil }
        let properties = scalar.properties
        guard properties.isEmoji, properties.generalCategory != .unassigned else { return nil }
        return properties.isEmojiPresentation ? String(scalar) : String(scalar) + "\u{FE0F}"
    }
}
