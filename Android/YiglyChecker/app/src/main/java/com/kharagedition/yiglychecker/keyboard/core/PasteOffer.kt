package com.kharagedition.yiglychecker.keyboard.core

/**
 * "Paste what you copied": right after the user copies text, the suggestion bar offers it once as a
 * chip; a tap pastes it. Plain Kotlin so the privacy rules are unit-tested:
 *
 * - never in password or private fields ([FieldPrivacy.mayOfferPaste]);
 * - never for clips the copying app marked sensitive (passwords, one-time codes);
 * - the chip shows the first [PREVIEW_CHARS] characters only, on one line;
 * - it goes after one use or [LIFETIME_MILLIS] after the copy, and the same text is not offered again.
 *
 * Held in memory only; nothing here is stored or sent.
 *
 * @param now milliseconds on the same clock as the copy times passed to [copied].
 */
class PasteOffer(private val now: () -> Long = System::currentTimeMillis) {

    data class Chip(val text: String, val preview: String, val expiresAt: Long)

    private var pending: Chip? = null
    /** The last text offered, so the same copy is offered only once. */
    private var lastOffered: String? = null

    /**
     * A copy was seen. [copiedAt] is when it was copied, or null when that is not known (then it
     * counts only if [seenAsItHappened]: the clipboard listener fired while the keys were showing).
     */
    fun copied(text: String, sensitive: Boolean, copiedAt: Long?, seenAsItHappened: Boolean) {
        if (sensitive) { pending = null; return }
        if (text.isBlank() || text == lastOffered) return
        val time = copiedAt ?: if (seenAsItHappened) now() else return
        val expiresAt = time + LIFETIME_MILLIS
        // A copy from the future (clock change) or from too long ago is not "right after".
        if (time > now() + CLOCK_SLACK_MILLIS || expiresAt <= now()) return
        lastOffered = text
        pending = Chip(text, preview(text), expiresAt)
    }

    /** The chip to show in a field with [privacy], if any. An expired chip is dropped. */
    fun chip(privacy: FieldPrivacy): Chip? {
        val chip = pending ?: return null
        if (now() >= chip.expiresAt) { pending = null; return null }
        return if (privacy.mayOfferPaste) chip else null
    }

    /** The chip was tapped: its text, and it is gone. Null when it expired or the field is private. */
    fun use(privacy: FieldPrivacy): String? {
        val chip = chip(privacy) ?: return null
        pending = null
        return chip.text
    }

    /** Forgets the chip (clipboard history turned off, keyboard closed for good). */
    fun clear() { pending = null }

    companion object {
        const val LIFETIME_MILLIS = 60_000L
        const val PREVIEW_CHARS = 16
        private const val CLOCK_SLACK_MILLIS = 5_000L

        /** The first [PREVIEW_CHARS] characters, line breaks and runs of spaces as one space, "…" when cut. */
        fun preview(text: String): String {
            val flat = text.trim().replace(Regex("""\s+"""), " ")
            if (flat.codePointCount(0, flat.length) <= PREVIEW_CHARS) return flat
            val end = flat.offsetByCodePoints(0, PREVIEW_CHARS)
            return flat.substring(0, end).trimEnd() + "…"
        }
    }
}
