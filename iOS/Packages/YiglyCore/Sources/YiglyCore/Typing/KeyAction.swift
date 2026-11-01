import Foundation

/// What a key does. Layouts (in the keyboard target) map keys to these;
/// `TypingEngine` decides what each one means in the current state.
public enum KeyAction: Equatable, Sendable {
    /// Inserts text. In English letter mode and Wylie mode Shift applies.
    case text(String)
    case backspace
    case shift
    case space
    case returnKey
    /// The 🌐 key: next system keyboard (App Review requires it).
    case nextKeyboard
    case page(KeyboardPage)
    /// English ⇄ Tibetan.
    case switchScript
    /// Tibetan standard layout ⇄ Wylie (type Latin, get Tibetan).
    case toggleWylie
    /// Tibetan: the next consonant is typed in its subjoined (stacked) form.
    case subjoin
}

public enum KeyboardPage: Equatable, Sendable {
    case letters, numbers, symbols
}
