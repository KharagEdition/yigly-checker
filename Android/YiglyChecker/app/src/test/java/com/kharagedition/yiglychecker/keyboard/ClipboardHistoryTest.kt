package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ClipboardHistoryTest {
    private var clock = 1_000_000L
    private val store = InMemoryKeyValueStore()
    private val history = ClipboardHistory(store) { clock }

    private fun texts() = history.items.map { it.text }

    @Test
    fun newestFirstAndDuplicatesMoveToTop() {
        history.add("one"); clock += 1
        history.add("two"); clock += 1
        history.add("one")
        assertEquals(listOf("one", "two"), texts())
    }

    @Test
    fun blankIsIgnored() {
        history.add("   ")
        assertTrue(history.items.isEmpty())
    }

    @Test
    fun itemsExpireAfterAnHourUnlessPinned() {
        history.add("code 4821")
        history.add("keep me")
        history.setPinned("keep me", true)
        clock += ClipboardHistory.EXPIRY_MILLIS
        assertEquals(listOf("keep me"), texts())
    }

    @Test
    fun pinnedComeFirst() {
        history.add("old"); clock += 1
        history.setPinned("old", true); clock += 1
        history.add("new")
        assertEquals(listOf("old", "new"), texts())
    }

    @Test
    fun keepsAtMostTheDefaultLimitOfUnpinned() {
        repeat(30) { history.add("item $it"); clock += 1 }
        assertEquals(KeyboardSettings.DEFAULT_CLIPBOARD_LIMIT, history.items.size)
        assertEquals("item 29", texts().first())
    }

    @Test
    fun clearKeepsPinnedAndClearAllRemovesThem() {
        history.add("a"); history.add("b"); history.setPinned("a", true)
        history.clearUnpinned()
        assertEquals(listOf("a"), texts())
        history.clearAll()
        assertTrue(history.items.isEmpty())
    }

    @Test
    fun survivesANewInstanceAndBadData() {
        history.add("saved")
        assertEquals(listOf("saved"), ClipboardHistory(store) { clock }.items.map { it.text })
        store.putString(ClipboardHistory.KEY, "not json")
        assertTrue(ClipboardHistory(store) { clock }.items.isEmpty())
    }
}
