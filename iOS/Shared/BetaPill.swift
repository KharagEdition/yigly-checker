import SwiftUI
import YiglyCore

/// The small, quiet "Beta" pill next to an AI feature that is still being improved (YiglyCore
/// `BetaLabel` says which; grammar and spelling checking never shows it). Palette tokens only:
/// secondary text on the page colour with the card border, like the app's other small chips.
/// Compiled into the app and the keyboard (project.yml: `Shared/`).
///
/// The pill itself is hidden from VoiceOver: the feature's own label says it instead
/// (`betaAccessibilityLabel`, "Translate, beta").
struct BetaPill: View {
    /// On a surface that is not a Palette colour (the keyboard's themed bar): the text and the
    /// hairline take this colour and the pill has no fill, as on Android. `nil`: Palette tokens.
    var tint: Color? = nil

    /// The pill's text in the app language.
    private var label: String { L(BetaLabel.text) }

    var body: some View {
        Text(label)
            // Tibetan one step larger (`BetaLabel.pillFontSize`).
            .font(.system(size: CGFloat(BetaLabel.pillFontSize(label: label)), weight: .medium))
            .foregroundColor(tint ?? Palette.ink2)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 5)
            .padding(.vertical, 1)
            .background(Capsule().fill(tint == nil ? Palette.paper : Color.clear))
            .overlay(Capsule().stroke(tint ?? Palette.line, lineWidth: 1))
            .accessibilityHidden(true)
    }
}

/// `title` (already in the app language) as VoiceOver should say it: "Translate, beta" when the
/// feature named by the English key `key` is beta, else just `title`.
func betaAccessibilityLabel(_ title: String, key: String) -> String {
    BetaLabel.accessibilityLabel(title, beta: BetaLabel.isBeta(key) ? L(BetaLabel.text) : nil)
}
