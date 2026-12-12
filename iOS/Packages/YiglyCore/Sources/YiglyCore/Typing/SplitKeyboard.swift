import Foundation

/// How the keys are laid out when the phone is on its side (Settings › Landscape layout). The app
/// writes the choice to the App Group under `LandscapeLayout.key`; the keyboard reads it when it
/// appears. Portrait is always full width.
public enum LandscapeLayout: String, CaseIterable, Sendable {
    /// One keyboard across the screen, as before the choice existed.
    case full
    /// Two halves at the thumbs with an empty middle.
    case split
    /// The two halves with a number pad between them.
    case splitWithPad = "splitPad"

    /// App Group key of the choice.
    public static let key = "landscapeLayout"
    public static let `default` = LandscapeLayout.split

    /// Unknown or missing values read as `split`.
    public init(raw: String?) {
        self = raw.flatMap(LandscapeLayout.init(rawValue:)) ?? .default
    }

    /// English key for the settings chip (`L` in the app).
    public var title: String {
        switch self {
        case .full: return "Full width"
        case .split: return "Split"
        case .splitWithPad: return "Split with number pad"
        }
    }

    /// The layout on screen: the choice in landscape on a phone, full width otherwise.
    public func onScreen(landscape: Bool, phone: Bool = true) -> LandscapeLayout {
        landscape && phone ? self : .full
    }
}

/// The room between the halves of the split landscape keyboard (Settings › Space between the halves),
/// in percent of the keyboard's width. Same key, range and default as Android's `SplitGap`.
public enum SplitGap {
    public static let key = "splitGap"
    public static let min = 4
    public static let max = 40
    public static let step = 2
    public static let defaultPercent = 16

    /// The slider's first step with the number pad in the middle: the pad and its margin need this much.
    public static let minWithPad = 26

    public static func clamp(_ value: Int) -> Int { Swift.min(Swift.max(value, min), max) }
}

/// The split landscape keyboard: which keys of a row go to the left half and which to the right,
/// and how wide the halves are. Plain numbers (no UIKit), so the rule is unit-tested; the keyboard
/// passes each row's key widths and where its space bar is.
///
/// The rule works on any row, so every page splits the same way:
///
/// - A row **with a wide bar** (space, or the Tibetan letters' ་) splits at the bar: the keys before
///   it and a bar go left, a bar and the keys after it go right. Each bar takes what its half has left.
/// - Any other row splits at its middle: a key goes left when its centre is at or before the
///   middle of the row, otherwise right.
///
/// English: `q w e r t | y u i o p`, `a s d f g | h j k l`, `⇧ z x c v | b n m ⌫`,
/// `123 བོད , space | space . return`. Tibetan (standard layout): `྄ ཉ ེ ར ཏ | ཡ ུ ི ོ པ`,
/// `འ ས ད ང ག | ཧ ཇ ཀ ལ`, `⇧ ཟ ཛ ཅ ཙ | བ ན མ ⌫`, `༡༢༣ 🌐 ␣ ་ | ་ ། return`.
public enum SplitKeyboard {

    /// A key of the row in one half.
    public struct Piece: Equatable, Sendable {
        /// Its place in the row that was split.
        public let index: Int
        /// Its width as a fraction of the half; the pieces of a half add up to 1.
        public let width: Double

        public init(index: Int, width: Double) {
            self.index = index
            self.width = width
        }
    }

    public struct Halves: Equatable, Sendable {
        public let left: [Piece]
        public let right: [Piece]
    }

    /// A half is this many key units wide when a space bar fills it up (five letter keys).
    public static let halfUnits: Double = 5
    /// A space bar is never narrower than this many units.
    public static let minSpaceUnits: Double = 1.25

    /// Splits a row. `widths`: each key's width in units; `spaceIndex`: where the space bar is, if
    /// the row has one (it then appears in both halves). Widths below zero count as zero.
    public static func split(widths: [Double], spaceIndex: Int? = nil) -> Halves {
        let widths = widths.map { max(0, $0) }
        var left: [(index: Int, units: Double)] = []
        var right: [(index: Int, units: Double)] = []

        if let space = spaceIndex, widths.indices.contains(space) {
            left = widths[..<space].enumerated().map { (index: $0.offset, units: $0.element) }
            right = widths[(space + 1)...].enumerated().map { (index: space + 1 + $0.offset, units: $0.element) }
            let leftSpace = max(minSpaceUnits, halfUnits - left.reduce(0) { $0 + $1.units })
            let rightSpace = max(minSpaceUnits, halfUnits - right.reduce(0) { $0 + $1.units })
            left.append((index: space, units: leftSpace))
            right.insert((index: space, units: rightSpace), at: 0)
        } else {
            let middle = widths.reduce(0, +) / 2
            var start = 0.0
            for (index, width) in widths.enumerated() {
                let centre = start + width / 2
                // The small allowance keeps a key whose centre is exactly the middle on the left
                // whatever the rounding of the sums (0.8 + 0.8 + … is not exact).
                if centre <= middle + 1e-9 {
                    left.append((index: index, units: width))
                } else {
                    right.append((index: index, units: width))
                }
                start += width
            }
        }
        return Halves(left: fractions(left), right: fractions(right))
    }

    private static func fractions(_ keys: [(index: Int, units: Double)]) -> [Piece] {
        let total = keys.reduce(0) { $0 + $1.units }
        guard total > 0 else { return keys.map { Piece(index: $0.index, width: 0) } }
        return keys.map { Piece(index: $0.index, width: $0.units / total) }
    }

    /// How the keyboard's width is shared, as fractions of it: each half, and the pad between
    /// them if there is one. What is left over is empty.
    public struct Columns: Equatable, Sendable {
        public let half: Double
        public let pad: Double?

        /// The middle, between the halves.
        public var gap: Double { 1 - half * 2 }
    }

    /// The number pad between the halves, and the margin around it, whatever gap the user chose.
    static let minPad = 0.22
    static let padMargin = 0.04

    /// nil for the full-width keyboard. `gapPercent`: the user's `SplitGap`.
    public static func columns(_ layout: LandscapeLayout, gapPercent: Int) -> Columns? {
        let gap = Double(SplitGap.clamp(gapPercent)) / 100
        switch layout {
        case .full: return nil
        case .split: return Columns(half: (1 - gap) / 2, pad: nil)
        case .splitWithPad:
            let middle = max(gap, minPad + padMargin)
            return Columns(half: (1 - middle) / 2, pad: middle - padMargin)
        }
    }
}
