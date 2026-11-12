import Foundation

/// Where each letter key sits, so the engine knows which keys are neighbours
/// (LatinIME `ProximityInfo`). Units are arbitrary but must be the same on
/// both axes; the keyboard passes the layout from `Keyboard/Layout/KeyLayout.swift`.
public struct KeyboardGeometry: Sendable {
    public struct Key: Sendable {
        public let codePoint: UInt32
        public let x, y, width, height: Double
        var centerX: Double { x + width / 2 }
        var centerY: Double { y + height / 2 }

        public init(character: Character, x: Double, y: Double, width: Double, height: Double) {
            self.codePoint = Lexicon.key(String(character)).first ?? 0
            self.x = x; self.y = y; self.width = width; self.height = height
        }
    }

    public let keys: [Key]
    public let mostCommonKeyWidth: Double
    private let index: [UInt32: Int]

    public init(keys: [Key], mostCommonKeyWidth: Double) {
        self.keys = keys
        self.mostCommonKeyWidth = mostCommonKeyWidth
        var index: [UInt32: Int] = [:]
        for (i, key) in keys.enumerated() where index[key.codePoint] == nil { index[key.codePoint] = i }
        self.index = index
    }

    /// Builds rows of keys, each row centred like the SwiftUI keyboard does.
    /// `rows` holds (character or nil for a function key, width in key units);
    /// `rowHeight` is in the same units (a 1-unit key is 1 wide).
    public init(rows: [[(character: Character?, width: Double)]], rowHeight: Double) {
        let widest = rows.map { $0.reduce(0) { $0 + $1.width } }.max() ?? 0
        var keys: [Key] = []
        for (r, row) in rows.enumerated() {
            var x = (widest - row.reduce(0) { $0 + $1.width }) / 2
            for item in row {
                if let character = item.character {
                    keys.append(Key(character: character, x: x, y: Double(r) * rowHeight,
                                    width: item.width, height: rowHeight))
                }
                x += item.width
            }
        }
        self.init(keys: keys, mostCommonKeyWidth: 1)
    }

    /// The English letter page of `EnglishLayout` (10-unit rows, Shift and
    /// Backspace 1.4 wide), rows 1.5 units tall as on an iPhone.
    public static let qwerty: KeyboardGeometry = {
        typealias Row = [(character: Character?, width: Double)]
        func letters(_ s: String) -> Row { s.map { (character: Optional($0), width: 1.0) } }
        let function: Row = [(character: nil, width: 1.4)]
        return KeyboardGeometry(rows: [
            letters("qwertyuiop"),
            letters("asdfghjkl"),
            function + letters("zxcvbnm") + function,
        ], rowHeight: 1.5)
    }()

    func key(for codePoint: UInt32) -> Key? {
        index[codePoint].map { keys[$0] }
    }
}

/// One typed character, optionally with where the finger landed (in
/// `KeyboardGeometry` units). Without a touch point the key centre is used.
public struct TouchPoint: Sendable {
    public let character: Character
    public let x: Double?
    public let y: Double?

    public init(_ character: Character, x: Double? = nil, y: Double? = nil) {
        self.character = character
        self.x = x
        self.y = y
    }
}

enum ProximityType { case match, proximity, additionalProximity, substitution }

/// Per-input proximity data (LatinIME `ProximityInfoState` for typing).
struct ProximityState {
    /// `ScoringParams::MAX_SPATIAL_DISTANCE`, the cap of `getPointToKeyLength`.
    static let maxPointToKeyLength: Float = 1.0
    /// `ProximityInfo.SEARCH_DISTANCE`: keys whose edge is this many key widths
    /// from the touch are "near".
    static let searchDistance = 1.2
    static let notOnKeyboard: Float = 10_000_000  // MAX_VALUE_FOR_WEIGHTING

    /// LatinIME `AdditionalProximityChars` for English: any vowel for a vowel.
    static let additional: [UInt32: [UInt32]] = {
        let vowels = "aeiou".unicodeScalars.map(\.value)
        return Dictionary(uniqueKeysWithValues: vowels.map { v in (v, vowels.filter { $0 != v }) })
    }()

    let size: Int
    /// What was typed, base-lowercased (LatinIME "primary code point").
    let primary: [UInt32]
    /// What was typed, as typed (for case checks).
    let typed: [Character]
    private let near: [[UInt32]]
    private let touches: [(x: Double, y: Double)?]
    private let geometry: KeyboardGeometry

    init(points: [TouchPoint], geometry: KeyboardGeometry) {
        self.geometry = geometry
        size = points.count
        typed = points.map(\.character)
        let primary = points.map { Lexicon.key(String($0.character)).first ?? 0 }
        self.primary = primary
        var touches: [(x: Double, y: Double)?] = []
        var near: [[UInt32]] = []
        for (i, point) in points.enumerated() {
            let touch: (x: Double, y: Double)?
            if let x = point.x, let y = point.y {
                touch = (x, y)
            } else if let key = geometry.key(for: primary[i]) {
                touch = (key.centerX, key.centerY)
            } else {
                touch = nil
            }
            touches.append(touch)
            near.append(touch.map { Self.nearKeys(geometry, $0, excluding: primary[i]) } ?? [])
        }
        self.touches = touches
        self.near = near
    }

    /// Keys whose rectangle is within `searchDistance` key widths of the touch,
    /// nearest first (Java `ProximityInfo.computeNearestNeighbors`).
    private static func nearKeys(_ geometry: KeyboardGeometry, _ touch: (x: Double, y: Double),
                                 excluding primary: UInt32) -> [UInt32] {
        let threshold = geometry.mostCommonKeyWidth * searchDistance
        return geometry.keys
            .map { key -> (UInt32, Double) in
                let dx = max(key.x - touch.x, 0, touch.x - (key.x + key.width))
                let dy = max(key.y - touch.y, 0, touch.y - (key.y + key.height))
                return (key.codePoint, dx * dx + dy * dy)
            }
            .filter { $0.0 != primary && $0.1 < threshold * threshold }
            .sorted { $0.1 < $1.1 }
            .map(\.0)
    }

    /// `ProximityInfoState::getProximityType`; `codePoint` is a trie (base-lowercase) character.
    func proximityType(at index: Int, _ codePoint: UInt32) -> ProximityType {
        if primary[index] == codePoint { return .match }
        if near[index].contains(codePoint) { return .proximity }
        if Self.additional[primary[index]]?.contains(codePoint) == true { return .additionalProximity }
        return .substitution
    }

    func isMatchOrProximity(at index: Int, _ codePoint: UInt32) -> Bool {
        guard index < size else { return false }
        let type = proximityType(at: index, codePoint)
        return type == .match || type == .proximity
    }

    /// `ProximityInfoState::getPointToKeyLength`: squared distance from the
    /// touch to the key centre in most-common-key widths, capped at 1.
    func pointToKeyLength(at index: Int, _ codePoint: UInt32) -> Float {
        guard index < size else { return Self.notOnKeyboard }
        if let key = geometry.key(for: codePoint), let touch = touches[index] {
            let dx = (touch.x - key.centerX) / geometry.mostCommonKeyWidth
            let dy = (touch.y - key.centerY) / geometry.mostCommonKeyWidth
            return min(Float(dx * dx + dy * dy), Self.maxPointToKeyLength)
        }
        if codePoint == primary[index] { return 0 }  // typed a key we have no position for
        if Self.isIntentionalOmission(codePoint) { return 0 }
        return Self.notOnKeyboard
    }

    /// `ProximityInfoState::existsAdjacentProximityChars`.
    func existsAdjacentProximityChars(at index: Int) -> Bool {
        let current = primary[index]
        for neighbour in [index - 1, index + 1] where neighbour >= 0 && neighbour < size {
            if primary[neighbour] == current || near[neighbour].contains(current) { return true }
        }
        return false
    }

    /// `CharUtils::isIntentionalOmissionCodePoint`: apostrophe and hyphen.
    static func isIntentionalOmission(_ codePoint: UInt32) -> Bool {
        codePoint == 0x27 || codePoint == 0x2D
    }
}
