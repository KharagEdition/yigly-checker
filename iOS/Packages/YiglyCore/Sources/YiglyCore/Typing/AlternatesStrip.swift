import Foundation

/// Geometry of the long-press strip: where its cells sit above the held key,
/// and which cell the finger is on. Plain numbers (points in the keyboard's
/// coordinate space) so the keyboard view only draws it.
public struct AlternatesStrip: Equatable, Sendable {
    public let count: Int
    public let cellWidth: Double
    /// Left edge of the first cell.
    public let originX: Double
    /// The cell selected before the finger moves: the one over the key.
    public let initialIndex: Int

    /// Keys in the left half grow the strip to the right (first cell over the
    /// key), keys in the right half grow it to the left (last cell over the key).
    /// The strip is then kept `margin` inside the keyboard, and cells shrink if
    /// they don't all fit.
    public init(count: Int, keyMinX: Double, keyWidth: Double, preferredCellWidth: Double,
                containerWidth: Double, margin: Double = 3) {
        let count = max(count, 1)
        let usable = max(containerWidth - 2 * margin, 1)
        let cell = min(preferredCellWidth, usable / Double(count))
        let width = cell * Double(count)
        let keyMidX = keyMinX + keyWidth / 2
        let ideal = keyMidX < containerWidth / 2
            ? keyMidX - cell / 2
            : keyMidX + cell / 2 - width
        let origin = min(max(ideal, margin), containerWidth - margin - width)

        self.count = count
        self.cellWidth = cell
        self.originX = origin
        self.initialIndex = Self.clampedIndex(x: keyMidX, origin: origin, cell: cell, count: count)
    }

    public var width: Double { cellWidth * Double(count) }

    public func cellMinX(_ index: Int) -> Double { originX + cellWidth * Double(index) }

    /// The cell under `x`; past either end, the end cell.
    public func index(atX x: Double) -> Int {
        Self.clampedIndex(x: x, origin: originX, cell: cellWidth, count: count)
    }

    /// The cell to insert on release, or nil when the finger has slid more
    /// than `cancelDistance` below the bottom of the key (the user backed out).
    public func selection(atX x: Double, belowKeyBottomBy distance: Double,
                          cancelDistance: Double) -> Int? {
        distance > cancelDistance ? nil : index(atX: x)
    }

    private static func clampedIndex(x: Double, origin: Double, cell: Double, count: Int) -> Int {
        guard cell > 0 else { return 0 }
        let raw = Int(((x - origin) / cell).rounded(.down))
        return min(max(raw, 0), count - 1)
    }
}

/// One hold on a key with a strip: which cell is chosen as the finger moves. Until the finger has
/// moved `slop` from `startX`, where it went down, the key's own cell stays chosen: a key wider than
/// a cell (the ་ bar) is often held off its centre, and a trembling finger must not pick the
/// neighbour. From then on it is the cell under the finger, also when the finger comes back.
public struct AlternatesHold: Equatable, Sendable {
    private let strip: AlternatesStrip
    private let startX: Double
    private let slop: Double
    private var moved = false

    public init(strip: AlternatesStrip, startX: Double, slop: Double = 9) {
        self.strip = strip
        self.startX = startX
        self.slop = slop
    }

    public mutating func selection(atX x: Double, belowKeyBottomBy distance: Double,
                                   cancelDistance: Double) -> Int? {
        if abs(x - startX) >= slop { moved = true }
        guard let under = strip.selection(atX: x, belowKeyBottomBy: distance, cancelDistance: cancelDistance) else { return nil }
        return moved ? under : strip.initialIndex
    }
}
