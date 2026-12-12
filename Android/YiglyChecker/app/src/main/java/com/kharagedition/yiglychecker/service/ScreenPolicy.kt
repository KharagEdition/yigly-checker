package com.kharagedition.yiglychecker.service

/**
 * Whether the floating pill may show, and anything may be read, on the screen in front: asked on
 * top of [FieldPolicy], which judges one text field. Plain Kotlin so the rules are unit-tested; the
 * service passes what it sees.
 *
 * [FieldPolicy] alone left two holes, both seen on a bank's "Enter M-PIN" screen:
 * - The service learned which app it was in only when an ordinary text field got focus. A PIN pad
 *   drawn by the app itself is not such a field, so the pill stayed up with the app before
 *   (the "stale app" rule below).
 * - A sign-in or PIN screen has other fields too (user name, amount, a note). They are not prose.
 *
 * The pill is hidden, and nothing is read or kept, when:
 * - the app in front is blocked (the user's list, the default list, or a bank/payment app by name);
 * - the screen in front shows a password or PIN field, whichever field has focus;
 * - the field that has focus is one [FieldPolicy] refuses;
 * - no text field has focus and the app in front is not the app the last field was read in.
 *
 * Android does not tell an accessibility service that a window is `FLAG_SECURE`, so that cannot be
 * a rule; the rules above are what stands in for it.
 */
object ScreenPolicy {

    /** The node that has input focus in the window in front. */
    enum class Focus {
        /** A text field [FieldPolicy] lets the service read. */
        READABLE,
        /** A text field [FieldPolicy] refuses (password, number, secret id, blocked app). */
        REFUSED,
        /** No text field has focus, or it could not be found. */
        NONE
    }

    /**
     * @param foreground package of the window in front; null when it could not be read.
     * @param fieldPackage package of the app the last text field was seen in.
     * @param blocked `OverlaySettings.isBlocked`.
     */
    fun allows(
        foreground: String?,
        fieldPackage: String?,
        focus: Focus,
        passwordOnScreen: Boolean,
        blocked: (String) -> Boolean
    ): Boolean {
        if (foreground != null && blocked(foreground)) return false
        if (passwordOnScreen) return false
        if (focus == Focus.REFUSED) return false
        // Stale app: the last field belongs to another app than the one in front.
        if (focus == Focus.NONE && foreground != null && fieldPackage != null && foreground != fieldPackage) return false
        return true
    }

    /** Nodes looked at before giving up: a screen's sign-in fields are near the top of its tree. */
    const val SCAN_LIMIT = 200

    /**
     * Whether the tree under [root] has a node [isPassword] says yes to, looking at no more than
     * [limit] nodes (breadth first, so a deep list does not use the budget up). Only that one flag
     * of each node is asked for: no text is read. [release] is called for every child obtained
     * (not [root]).
     */
    fun <N : Any> hasPasswordField(
        root: N,
        childCount: (N) -> Int,
        child: (N, Int) -> N?,
        isPassword: (N) -> Boolean,
        release: (N) -> Unit = {},
        limit: Int = SCAN_LIMIT
    ): Boolean {
        val queue = ArrayDeque<N>()
        queue.add(root)
        var seen = 0
        var found = false
        while (queue.isNotEmpty()) {
            val node = queue.removeFirst()
            if (!found && seen < limit) {
                seen++
                if (isPassword(node)) {
                    found = true
                } else {
                    for (i in 0 until childCount(node)) child(node, i)?.let(queue::add)
                }
            }
            if (node !== root) release(node)
        }
        return found
    }

    /** `AccessibilityNodeInfo.recycle()` returns a node to the pool only before Android 13 (API 33); from 33 it does nothing. */
    fun needsRecycle(sdkInt: Int): Boolean = sdkInt < 33

    /**
     * Runs [block] with the window [root] (null when there is none), then hands the root back with
     * [release] on Android versions where that matters ([needsRecycle]), also when [block] throws.
     * The root must not be kept past [block].
     */
    inline fun <N : Any, R> withRoot(root: N?, sdkInt: Int, release: (N) -> Unit, block: (N?) -> R): R =
        try {
            block(root)
        } finally {
            if (root != null && needsRecycle(sdkInt)) release(root)
        }
}
