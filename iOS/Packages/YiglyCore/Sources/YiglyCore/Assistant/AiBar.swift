import Foundation

/// An action of the ✨ panel that can sit in the suggestion bar as a one-tap button.
/// Same raw values as Android's `AiAction` (keyboard/core/AiBar.kt), so the saved list reads the same.
public enum AiAction: String, CaseIterable, Sendable {
    case check, rewrite, humanize, translate

    /// The panel tab's English key (`AssistantModel.Feature`'s raw value), shown through `L`.
    public var title: String {
        switch self {
        case .check: return "Review"
        case .rewrite: return "Rewrite"
        case .humanize: return "Humanize"
        case .translate: return "Translate"
        }
    }

    /// SF Symbol for the bar and the chooser.
    public var systemImage: String {
        switch self {
        case .check: return "checkmark.circle"
        case .rewrite: return "wand.and.stars"
        case .humanize: return "person"
        case .translate: return "character.bubble"
        }
    }
}

/// The one-tap AI buttons at the start of the suggestion bar (K1): they share the bar with the word
/// suggestions, no second row. Port of Android's `AiBar`; plain Swift so the rules are unit-tested:
///
/// - nothing is sent until the user taps a button. A tap opens the ✨ panel on that tab;
/// - the buttons are hidden in password, no-suggestion and number fields (`FieldPrivacy.maySend`:
///   the panel may not read those fields anyway), and while a Wylie syllable is being typed (the
///   bar shows its preview);
/// - with no words in the bar they show their names (if there is room); with words, icons only.
///
/// The user picks and orders them (`KeyboardSettings.aiBarButtons`); at most `max` show.
public enum AiBar {
    public static let max = 3
    public static let defaultButtons: [AiAction] = [.check, .rewrite, .translate]
    static let separator: Character = ","

    /// A saved list: unknown and repeated names dropped, at most `max`. Never saved (nil): `fallback`.
    /// An empty string is a saved choice of no buttons.
    public static func parse(_ raw: String?, fallback: [AiAction] = defaultButtons) -> [AiAction] {
        guard let raw else { return fallback }
        var seen: [AiAction] = []
        for part in raw.split(separator: separator) {
            guard let action = AiAction(rawValue: part.trimmingCharacters(in: .whitespaces)),
                  !seen.contains(action) else { continue }
            seen.append(action)
        }
        return Array(seen.prefix(max))
    }

    public static func format(_ actions: [AiAction]) -> String {
        unique(actions).prefix(max).map(\.rawValue).joined(separator: String(separator))
    }

    /// The buttons to draw now.
    public static func shown(_ saved: [AiAction], privacy: FieldPrivacy, typingWylie: Bool) -> [AiAction] {
        guard privacy.maySend, !typingWylie else { return [] }
        return Array(saved.prefix(max))
    }

    /// Names next to the icons only when the bar has no words to show.
    public static func showsLabels(suggestionCount: Int) -> Bool { suggestionCount == 0 }

    /// Names fit beside the bar's own buttons only on a wide enough keyboard (Android: 330 dp plus
    /// 70 per button), with `pillWidth` more for each of the `betaButtons` that carry a Beta pill
    /// (`BetaLabel.pillWidth`). When they do not fit the bar shows icons only: no squeezed names.
    public static func labelsFit(width: Double, buttons: Int, betaButtons: Int = 0, pillWidth: Double = 0) -> Bool {
        width >= 330 + Double(buttons) * 70 + Double(betaButtons) * pillWidth
    }

    // MARK: - Choose your AI buttons (A3)

    /// The actions not in the bar, in the panel's usual order, for the chooser's "More actions" list.
    public static func others(_ chosen: [AiAction]) -> [AiAction] {
        AiAction.allCases.filter { !chosen.contains($0) }
    }

    /// Adds `action` at the end; unchanged when it is there already or the bar is full.
    public static func add(_ chosen: [AiAction], _ action: AiAction) -> [AiAction] {
        chosen.contains(action) || chosen.count >= max ? chosen : chosen + [action]
    }

    public static func remove(_ chosen: [AiAction], _ action: AiAction) -> [AiAction] {
        chosen.filter { $0 != action }
    }

    /// Moves the button at `from` to `to` (the move up / move down actions). Out of range: unchanged.
    public static func move(_ chosen: [AiAction], from: Int, to: Int) -> [AiAction] {
        guard chosen.indices.contains(from), chosen.indices.contains(to), from != to else { return chosen }
        var list = chosen
        list.insert(list.remove(at: from), at: to)
        return list
    }

    /// SwiftUI `List.onMove`: `offsets` dropped before position `destination` (counted in the list
    /// before the move, as `Array.move(fromOffsets:toOffset:)` does).
    public static func move(_ chosen: [AiAction], fromOffsets offsets: IndexSet, toOffset destination: Int) -> [AiAction] {
        let valid = offsets.filter { chosen.indices.contains($0) }
        guard !valid.isEmpty, (0...chosen.count).contains(destination) else { return chosen }
        let moving = valid.map { chosen[$0] }
        let before = valid.filter { $0 < destination }.count
        var rest = chosen.enumerated().filter { !valid.contains($0.offset) }.map(\.element)
        rest.insert(contentsOf: moving, at: destination - before)
        return rest
    }

    /// The ✨ panel's tabs that are AI buttons: the user's buttons first, in their order, then the rest.
    /// (The panel adds its other tabs, Reply and More, after these.)
    public static func panelOrder(_ chosen: [AiAction]) -> [AiAction] {
        unique(chosen) + others(chosen)
    }

    static func unique(_ actions: [AiAction]) -> [AiAction] {
        var seen: [AiAction] = []
        for action in actions where !seen.contains(action) { seen.append(action) }
        return seen
    }
}
