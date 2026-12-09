import Foundation

/// The bar's 🎤 (K7 on Android switches to the phone's voice keyboard). An iOS keyboard extension
/// cannot start dictation or switch to the dictation keyboard, so on iOS the key only shows a short
/// hint pointing to the system 🎤 under the keys. Plain Swift so the rule is unit-tested.
public enum VoiceHint {
    /// How long the hint stays in the bar.
    public static let seconds: Double = 5

    /// The key shows between words only (the bar's words need the room), never in password fields
    /// (as on Android), and not while a Wylie syllable or the ✨ panel, emoji or clipboard page shows.
    public static func showsKey(privacy: FieldPrivacy, suggestionCount: Int, typingWylie: Bool,
                                otherPageShowing: Bool) -> Bool {
        !privacy.isPassword && suggestionCount == 0 && !typingWylie && !otherPageShowing
    }
}
