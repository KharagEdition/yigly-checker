package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardHeight
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.layout.NumberRow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The keyboard options added after the iOS port (Android first): number row, height, preview, emoji, cursor slide. */
class KeyboardOptionsTest {

    private fun engine(script: String, wylie: Boolean = false, text: String = ""): Pair<TypingEngine, FakeDocument> {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, script)
        store.putBoolean(KeyboardSettings.Key.WYLIE, wylie)
        val engine = TypingEngine(FakeEnglish(), null, store)
        val doc = FakeDocument(text)
        engine.document = doc
        engine.refresh()
        return engine to doc
    }

    @Test
    fun defaults() {
        val s = KeyboardSettings(freshStore())
        assertFalse(s.numberRow)
        assertEquals(KeyboardHeight.NORMAL, s.keyboardHeight)
        assertTrue(s.keyPreview)
        assertEquals(emptyList<String>(), s.recentEmoji)
    }

    @Test
    fun settingsAreStored() {
        val store = freshStore()
        val s = KeyboardSettings(store)
        s.numberRow = true
        s.keyboardHeight = KeyboardHeight.TALL
        s.keyPreview = false
        val again = KeyboardSettings(store)
        assertTrue(again.numberRow)
        assertEquals(KeyboardHeight.TALL, again.keyboardHeight)
        assertFalse(again.keyPreview)
        assertEquals(KeyboardHeight.NORMAL, KeyboardHeight.fromRaw("nonsense"))
    }

    @Test
    fun recentEmojiAreMostRecentFirstWithoutDuplicatesAndCapped() {
        val s = KeyboardSettings(freshStore())
        s.useEmoji("😀"); s.useEmoji("❤️"); s.useEmoji("😀")
        assertEquals(listOf("😀", "❤️"), s.recentEmoji)
        repeat(40) { s.useEmoji(String(Character.toChars(0x1F600 + it))) }
        assertEquals(KeyboardSettings.RECENT_EMOJI_LIMIT, s.recentEmoji.size)
    }

    @Test
    fun numberRowDigits() {
        assertEquals("1234567890", NumberRow.keys(tibetanDigits = false).joinToString("") { it.label })
        assertEquals("༡༢༣༤༥༦༧༨༩༠", NumberRow.keys(tibetanDigits = true).joinToString("") { it.label })
    }

    @Test
    fun emojiIsTypedAsIsAndCommitsAPendingWylieSyllable() {
        val (engine, doc) = engine("tibetan", wylie = true)
        for (c in "bkra") engine.handle(KeyAction.Text(c.toString()))
        engine.insertLiteral("🙏")
        assertEquals("བཀྲ🙏", doc.text)
        assertEquals("", engine.wylieBuffer)
    }

    @Test
    fun emojiIsNotCapitalizedOrStacked() {
        val (engine, doc) = engine("tibetan")
        engine.handle(KeyAction.Text("ས"))
        engine.handle(KeyAction.Subjoin)
        engine.insertLiteral("👍")
        assertEquals("ས👍", doc.text)
        assertFalse(engine.subjoinArmed)
    }

    @Test
    fun cursorSlideMovesTheCursor() {
        val (engine, doc) = engine("english", text = "hello")
        engine.moveCursor(-2)
        assertEquals("hel", doc.textBeforeCursor)
        engine.moveCursor(1)
        assertEquals("hell", doc.textBeforeCursor)
    }
}
