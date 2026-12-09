package com.kharagedition.yiglychecker.keyboard.core

/**
 * What the Return key does in the field being typed in, from its `EditorInfo.imeOptions`. One rule
 * for the key's label and for what pressing it does, so the two can never disagree (a key labelled
 * "search" that types a line break).
 *
 * The rule is LatinIME's and Gboard's: the field's editor action (Search, Send, Go…) runs unless the
 * field sets `IME_FLAG_NO_ENTER_ACTION` or has no action (`IME_ACTION_NONE`/`UNSPECIFIED`); then
 * Return types a line break. Multi-line does not matter: an ordinary multi-line `TextView` sets
 * `IME_FLAG_NO_ENTER_ACTION` itself, and a multi-line field that asks for an action (the Play
 * Store's search box) wants it.
 *
 * Plain Kotlin so the rule is unit-tested; the constants are the framework's (`EditorInfo`).
 */
object ReturnKey {
    // android.view.inputmethod.EditorInfo
    const val IME_MASK_ACTION = 0x000000ff
    const val IME_ACTION_UNSPECIFIED = 0x00000000
    const val IME_ACTION_NONE = 0x00000001
    const val IME_ACTION_GO = 0x00000002
    const val IME_ACTION_SEARCH = 0x00000003
    const val IME_ACTION_SEND = 0x00000004
    const val IME_ACTION_NEXT = 0x00000005
    const val IME_ACTION_DONE = 0x00000006
    const val IME_ACTION_PREVIOUS = 0x00000007
    const val IME_FLAG_NO_ENTER_ACTION = 0x40000000

    /** The editor action Return performs (for `InputConnection.performEditorAction`), or null for a line break. */
    fun editorAction(imeOptions: Int): Int? {
        if (imeOptions and IME_FLAG_NO_ENTER_ACTION != 0) return null
        return when (val action = imeOptions and IME_MASK_ACTION) {
            IME_ACTION_NONE, IME_ACTION_UNSPECIFIED -> null
            else -> action
        }
    }

    /** The key's label: the action Return performs, or "return" when it types a line break. */
    fun label(imeOptions: Int): String = when (editorAction(imeOptions)) {
        IME_ACTION_GO -> "go"
        IME_ACTION_SEARCH -> "search"
        IME_ACTION_SEND -> "send"
        IME_ACTION_DONE -> "done"
        IME_ACTION_NEXT -> "next"
        IME_ACTION_PREVIOUS -> "prev"
        else -> "return"
    }
}
