import Foundation

/// Rules of the ✨ panel's Review tab, shared with Android's `CheckSession.check()`: Review is the
/// one tab that runs by itself (docs/design/ASSISTANT.md: "except Review's grammar check (free)"),
/// when the panel opens or the tab is chosen, and only if there is text that wasn't just checked.
public enum AssistantReview {
    /// Whether opening the panel or the tab should start a check of `text`.
    /// - Parameters:
    ///   - checkedText: the text the last finished check was for (nil if none finished).
    ///   - isChecking: a check is already running.
    public static func shouldCheck(text: String?, checkedText: String?, isChecking: Bool) -> Bool {
        guard let text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        guard !isChecking else { return false }
        return text != checkedText
    }

    /// "1 suggestion" / "3 suggestions", next to "Review suggestions".
    public static func countLabel(_ count: Int) -> String {
        count == 1 ? "1 suggestion" : "\(count) suggestions"
    }
}
