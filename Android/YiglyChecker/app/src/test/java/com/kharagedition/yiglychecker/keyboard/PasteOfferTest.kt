package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.PasteOffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** K5: the "paste what you copied" chip and each of its privacy rules. */
class PasteOfferTest {
    private var clock = 10_000_000L
    private val offer = PasteOffer { clock }
    private val normal = FieldPrivacy.NORMAL
    private val password = FieldPrivacy(isPassword = true, noLearning = false, noSuggestions = false)
    private val incognito = FieldPrivacy(isPassword = false, noLearning = true, noSuggestions = false)
    private val noSuggestions = FieldPrivacy(isPassword = false, noLearning = false, noSuggestions = true)

    private fun copyNow(text: String, sensitive: Boolean = false) = offer.copied(text, sensitive, copiedAt = null, seenAsItHappened = true)

    @Test
    fun aFreshCopyIsOfferedAndPastedOnce() {
        copyNow("Lhasa, Barkhor street 12")
        assertNotNull(offer.chip(normal))
        assertEquals("Lhasa, Barkhor street 12", offer.use(normal))
        assertNull(offer.chip(normal))
        assertNull(offer.use(normal))
    }

    @Test
    fun theSameTextIsNotOfferedAgainAfterUse() {
        copyNow("hello")
        offer.use(normal)
        copyNow("hello")
        assertNull(offer.chip(normal))
        copyNow("something new")
        assertNotNull(offer.chip(normal))
    }

    @Test
    fun goneAfterOneMinute() {
        copyNow("hello")
        clock += PasteOffer.LIFETIME_MILLIS - 1
        assertNotNull(offer.chip(normal))
        clock += 1
        assertNull(offer.chip(normal))
        assertNull(offer.use(normal))
    }

    @Test
    fun neverInPasswordFields() {
        copyNow("hello")
        assertNull(offer.chip(password))
        assertNull(offer.use(password))
        // Still there for an ordinary field within the minute.
        assertNotNull(offer.chip(normal))
    }

    @Test
    fun neverInIncognitoOrNumberFields() {
        copyNow("hello")
        assertNull(offer.chip(incognito))
        val pin = FieldPrivacy.of(inputType = FieldPrivacy.TYPE_CLASS_NUMBER)
        assertFalse(pin.mayOfferPaste)
        assertNull(offer.chip(pin))
    }

    @Test
    fun shownInNoSuggestionFields() {
        copyNow("hello")
        assertNotNull(offer.chip(noSuggestions))
    }

    @Test
    fun neverForSensitiveClips() {
        copyNow("hunter2", sensitive = true)
        assertNull(offer.chip(normal))
    }

    @Test
    fun aSensitiveCopyRemovesTheChipOfTheEarlierOne() {
        copyNow("address")
        copyNow("", sensitive = true)
        assertNull(offer.chip(normal))
    }

    @Test
    fun aCopySeenLaterCountsOnlyIfItsCopyTimeIsRecent() {
        offer.copied("old", sensitive = false, copiedAt = clock - 5 * 60_000, seenAsItHappened = false)
        assertNull(offer.chip(normal))
        offer.copied("recent", sensitive = false, copiedAt = clock - 20_000, seenAsItHappened = false)
        val chip = offer.chip(normal)
        assertEquals("recent", chip?.text)
        assertEquals(clock + 40_000, chip?.expiresAt)
    }

    @Test
    fun aCopySeenLaterWithoutACopyTimeIsNotOffered() {
        offer.copied("unknown age", sensitive = false, copiedAt = null, seenAsItHappened = false)
        assertNull(offer.chip(normal))
    }

    @Test
    fun aCopyTimeFromTheFutureIsNotOffered() {
        offer.copied("clock skew", sensitive = false, copiedAt = clock + 60_000, seenAsItHappened = false)
        assertNull(offer.chip(normal))
    }

    @Test
    fun blankIsIgnored() {
        copyNow("  \n ")
        assertNull(offer.chip(normal))
    }

    @Test
    fun thePreviewShowsTheFirstFewCharactersOnOneLine() {
        assertEquals("short", PasteOffer.preview("short"))
        assertEquals("line one line tw…", PasteOffer.preview("line one\n\nline two and more"))
        val long = "a".repeat(100)
        assertTrue(PasteOffer.preview(long).length <= PasteOffer.PREVIEW_CHARS + 1)
        assertTrue(PasteOffer.preview(long).endsWith("…"))
    }

    @Test
    fun thePreviewDoesNotSplitAnEmojiOrTibetan() {
        val text = "😀".repeat(20)
        val preview = PasteOffer.preview(text)
        assertEquals("😀".repeat(PasteOffer.PREVIEW_CHARS) + "…", preview)
        assertEquals("བཀྲ་ཤིས་བདེ་ལེགས", PasteOffer.preview("བཀྲ་ཤིས་བདེ་ལེགས"))
    }

    @Test
    fun clearForgetsTheChip() {
        copyNow("hello")
        offer.clear()
        assertNull(offer.chip(normal))
    }
}
