package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.ClipboardKeep
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** K3: how long a clip is kept (1 hour, 1 day, until deleted), how many (10, 25, 50), and Clear all. */
class ClipboardChoicesTest {
    private var clock = 1_000_000L
    private val store = InMemoryKeyValueStore()
    private val settings = KeyboardSettings(store)
    private val history = ClipboardHistory(store) { clock }

    private fun texts() = history.items.map { it.text }

    @Test
    fun defaultsAreOneHourAndTwentyFive() {
        assertEquals(ClipboardKeep.HOUR, settings.clipboardKeep)
        assertEquals(25, settings.clipboardLimit)
    }

    @Test
    fun unknownSavedValuesFallBackToTheDefaults() {
        store.putString(KeyboardSettings.Key.CLIPBOARD_KEEP, "week")
        store.putString(KeyboardSettings.Key.CLIPBOARD_LIMIT, "1000")
        assertEquals(ClipboardKeep.HOUR, settings.clipboardKeep)
        assertEquals(KeyboardSettings.DEFAULT_CLIPBOARD_LIMIT, settings.clipboardLimit)
        settings.clipboardLimit = 7
        assertEquals(KeyboardSettings.DEFAULT_CLIPBOARD_LIMIT, settings.clipboardLimit)
    }

    @Test
    fun oneHourDropsAClipAfterAnHour() {
        history.add("code 4821")
        clock += ClipboardKeep.HOUR.millis!! - 1
        assertEquals(listOf("code 4821"), texts())
        clock += 1
        assertTrue(texts().isEmpty())
    }

    @Test
    fun oneDayKeepsItPastAnHourAndDropsItAfterADay() {
        settings.clipboardKeep = ClipboardKeep.DAY
        history.add("address")
        clock += ClipboardKeep.HOUR.millis!! * 5
        assertEquals(listOf("address"), texts())
        clock += ClipboardKeep.DAY.millis!!
        assertTrue(texts().isEmpty())
        assertNull(store.getString(ClipboardHistory.KEY))
    }

    @Test
    fun untilDeletedNeverExpires() {
        settings.clipboardKeep = ClipboardKeep.UNTIL_DELETED
        history.add("note")
        clock += ClipboardKeep.DAY.millis!! * 365
        assertEquals(listOf("note"), texts())
        history.remove("note")
        assertTrue(texts().isEmpty())
    }

    @Test
    fun shorteningTheTimeAppliesToClipsAlreadyKept() {
        settings.clipboardKeep = ClipboardKeep.DAY
        history.add("yesterday")
        clock += ClipboardKeep.HOUR.millis!! * 2
        settings.clipboardKeep = ClipboardKeep.HOUR
        assertTrue(texts().isEmpty())
    }

    @Test
    fun eachLimitKeepsThatManyNewestUnpinned() {
        for (limit in KeyboardSettings.CLIPBOARD_LIMITS) {
            history.clearAll()
            settings.clipboardLimit = limit
            repeat(limit + 5) { history.add("item $it"); clock += 1 }
            assertEquals(limit, texts().size)
            assertEquals("item ${limit + 4}", texts().first())
            assertEquals("item 5", texts().last())
        }
    }

    @Test
    fun loweringTheLimitTrimsTheOldestAndKeepsPinned() {
        settings.clipboardLimit = 50
        history.add("pinned"); history.setPinned("pinned", true); clock += 1
        repeat(30) { history.add("item $it"); clock += 1 }
        settings.clipboardLimit = 10
        val left = texts()
        assertEquals(11, left.size)
        assertEquals("pinned", left.first())
        assertEquals("item 29", left[1])
        assertEquals("item 20", left.last())
    }

    @Test
    fun pinnedItemsDoNotCountAgainstTheLimit() {
        settings.clipboardLimit = 10
        repeat(12) { history.add("pin $it"); history.setPinned("pin $it", true); clock += 1 }
        repeat(10) { history.add("item $it"); clock += 1 }
        assertEquals(22, texts().size)
    }

    @Test
    fun clearAllRemovesPinnedToo() {
        history.add("a"); history.add("b"); history.setPinned("a", true)
        history.clearAll()
        assertTrue(texts().isEmpty())
        assertNull(store.getString(ClipboardHistory.KEY))
    }

    @Test
    fun anItemUnpinnedInPlaceDoesNotPushANewerClipOut() {
        settings.clipboardKeep = ClipboardKeep.UNTIL_DELETED
        settings.clipboardLimit = 10
        history.add("old"); history.setPinned("old", true); clock += 1
        repeat(10) { history.add("item $it"); clock += 1 }
        history.setPinned("old", false)
        val left = texts()
        assertEquals(10, left.size)
        // "old" was unpinned just now, so it counts as the newest; the oldest real clip goes.
        assertEquals("old", left.first())
        assertTrue("item 9" in left)
        assertTrue("item 0" !in left)
    }
}
