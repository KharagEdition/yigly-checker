package com.kharagedition.yiglychecker.keyboard.core

// Port of YiglyCore/Typing/KeyAction.swift.

/** What a key does. Layouts map keys to these; [TypingEngine] decides what each one means in the current state. */
sealed class KeyAction {
    /** Inserts text. In English letter mode and Wylie mode Shift applies. */
    data class Text(val text: String) : KeyAction()
    object Backspace : KeyAction()
    object Shift : KeyAction()
    object Space : KeyAction()
    object Return : KeyAction()
    /** The 🌐 key: next system keyboard. */
    object NextKeyboard : KeyAction()
    data class Page(val page: KeyboardPage) : KeyAction()
    /** English ⇄ Tibetan. */
    object SwitchScript : KeyAction()
    /** Tibetan standard layout ⇄ Wylie (type Latin, get Tibetan). */
    object ToggleWylie : KeyAction()
    /** Tibetan: the next consonant is typed in its subjoined (stacked) form. */
    object Subjoin : KeyAction()
    /** The number pad's 123 ⇄ ༡༢༣ key ([NumberPad]). The keyboard model keeps the choice; the typing engine ignores it. */
    object ToggleDigits : KeyAction()
}

enum class KeyboardPage { LETTERS, NUMBERS, SYMBOLS }
