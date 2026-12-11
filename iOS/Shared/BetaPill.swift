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
    var body: some View {
        Text(L(BetaLabel.text))
            .font(.system(size: 10, weight: .medium))
            .foregroundColor(Palette.ink2)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 5)
            .padding(.vertical, 1)
            .background(Capsule().fill(Palette.paper))
            .overlay(Capsule().stroke(Palette.line, lineWidth: 1))
            .accessibilityHidden(true)
    }
}

/// `title` (already in the app language) as VoiceOver should say it: "Translate, beta" when the
/// feature named by the English key `key` is beta, else just `title`.
func betaAccessibilityLabel(_ title: String, key: String) -> String {
    BetaLabel.accessibilityLabel(title, beta: BetaLabel.isBeta(key) ? L(BetaLabel.text) : nil)
}
