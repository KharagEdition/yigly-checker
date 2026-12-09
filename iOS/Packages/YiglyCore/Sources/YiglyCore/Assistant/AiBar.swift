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
    /// 70 per button).
    public static func labelsFit(width: Double, buttons: Int) -> Bool {
        width >= 330 + Double(buttons) * 70
    }

    static func unique(_ actions: [AiAction]) -> [AiAction] {
        var seen: [AiAction] = []
        for action in actions where !seen.contains(action) { seen.append(action) }
        return seen
    }
}
