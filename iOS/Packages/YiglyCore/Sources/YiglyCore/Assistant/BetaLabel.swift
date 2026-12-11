import Foundation

/// Which AI features carry the small "Beta" pill (owner's decision, 2026-12-11): the ones still
/// being improved. Grammar and spelling checking (Review / Check, instant rules, suggestions) is
/// not beta and never shows it. Same split on Android, Desktop and the extension.
///
/// The keys are the English labels the app and the keyboard show through `L` (tab names, tiles,
/// Home tools), so a view asks `BetaLabel.isBeta(titleKey)` for the label it already has.
public enum BetaLabel {
    /// The pill's English key.
    public static let text = "Beta"

    /// The line under the translation language picker: the count of `TranslationLanguages.all`.
    public static let translateLanguagesLine = "%lld languages · Beta"

    /// English keys of the beta features: Translate, Rewrite / Tone (and Honorific), Humanize,
    /// Write / Generate, and the newer AI actions (Reply, More and its tiles, My tones, My assistants).
    public static let betaTitles: Set<String> = [
        "Translate",
        "Rewrite", "Tone", "Change tone", "Honorific",
        "Humanize",
        "Write", "Generate",
        "Reply",
        "More", "Summary", "Continue writing", "Explain",
        "My tones", "My assistants",
    ]

    public static func isBeta(_ titleKey: String) -> Bool { betaTitles.contains(titleKey) }

    // MARK: - The pill's size (in YiglyCore so it is tested; the views are Xcode-only)

    /// Point size of the pill's text for `label` (the pill's text in the app language). Tibetan is
    /// one step larger, like other Tibetan text (docs/design/MOBILE-DESIGN.md): at 10 pt the vowel
    /// signs and stacked letters of "ཚོད་ལྟའི་པར་གཞི།" are too small to read.
    public static func pillFontSize(label: String) -> Double {
        TibetanScript.contains(label) ? 11 : 10
    }

    /// Roughly the width one pill, with its gap, adds to a named button in the keyboard's AI bar:
    /// "Beta" is about 36 pt, the Tibetan label more than twice that. `AiBar.labelsFit` counts it.
    public static func pillWidth(label: String) -> Double {
        TibetanScript.contains(label) ? 84 : 36
    }

    /// What a screen reader says for a labelled feature: "Translate, beta". `title` and `beta`
    /// are already in the app language; no pill, just the title.
    public static func accessibilityLabel(_ title: String, beta: String?) -> String {
        guard let beta, !beta.isEmpty else { return title }
        return "\(title), \(beta.lowercased())"
    }
}

public extension AiAction {
    /// Review (grammar and spelling) is not beta; the other bar buttons are.
    var isBeta: Bool { BetaLabel.isBeta(title) }
}

public extension AssistAction {
    /// Every More tile (Summary, Continue writing, Explain, Honorific) is beta.
    var isBeta: Bool { BetaLabel.isBeta(title) }
}

public extension QuickTool {
    /// Check grammar is not beta; Change tone, Translate and Humanize are.
    var isBeta: Bool { BetaLabel.isBeta(title) }
}
