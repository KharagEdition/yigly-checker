package com.kharagedition.yiglychecker.keyboard.core

import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

/**
 * Text copied while the keyboard was the phone's keyboard, newest first, for the 📋 panel.
 *
 * Kept on the phone only, in the keyboard's own preferences. Like Gboard, an item is dropped an
 * hour after it was copied unless it is pinned, so passwords and codes do not stay around; the user
 * may choose a day or "until deleted" instead ([KeyboardSettings.clipboardKeep]) and how many items
 * are kept ([KeyboardSettings.clipboardLimit]). The keyboard also skips clips the copying app marks
 * as sensitive.
 */
class ClipboardHistory(private val store: KeyValueStore, private val now: () -> Long = System::currentTimeMillis) {

    data class Item(val text: String, val time: Long, val pinned: Boolean = false)

    /** Pinned items first, then the rest, each newest first. Expired items are deleted, not just hidden. */
    val items: List<Item>
        get() {
            val live = pruneExpired()
            return live.filter { it.pinned } + live.filter { !it.pinned }
        }

    /**
     * Deletes expired unpinned items, and the oldest unpinned ones over the limit, from storage.
     * Returns what is left. Choices are read each time, so a shorter time or a lower limit chosen
     * in the app applies the next time the list is read.
     */
    fun pruneExpired(): List<Item> {
        val all = load()
        val live = keep(all)
        if (live.size != all.size) save(live)
        return live
    }

    private val settings = KeyboardSettings(store)

    private fun isLive(item: Item): Boolean {
        if (item.pinned) return true
        val expiry = settings.clipboardKeep.millis ?: return true
        return now() - item.time < expiry
    }

    /**
     * Pinned items, then the newest unpinned ones up to the limit, newest first. Sorted by time, not
     * stored order: an item unpinned in place must not push a newer clip out.
     */
    private fun keep(items: List<Item>): List<Item> {
        val live = items.filter { isLive(it) }
        return live.filter { it.pinned } + live.filter { !it.pinned }.sortedByDescending { it.time }.take(settings.clipboardLimit)
    }

    /** Records a copy. Blank text is ignored; copying the same text again moves it to the top. */
    fun add(text: String) {
        if (text.isBlank()) return
        val clipped = text.take(MAX_LENGTH)
        val existing = load()
        val pinned = existing.firstOrNull { it.text == clipped }?.pinned ?: false
        val rest = existing.filter { it.text != clipped }
        save(keep(listOf(Item(clipped, now(), pinned)) + rest.filter { it.pinned } + rest.filter { !it.pinned }))
    }

    fun setPinned(text: String, pinned: Boolean) =
        save(load().map { if (it.text == text) it.copy(pinned = pinned, time = now()) else it })

    fun remove(text: String) = save(load().filter { it.text != text })

    /** Removes everything, pinned items too (clipboard history turned off, or "Clear all" in settings). */
    fun clearAll() = save(emptyList())

    /** Removes everything that is not pinned. */
    fun clearUnpinned() = save(load().filter { it.pinned })

    private fun load(): List<Item> {
        val raw = store.getString(KEY) ?: return emptyList()
        return try {
            gson.fromJson<List<Item>>(raw, listType) ?: emptyList()
        } catch (_: RuntimeException) {
            emptyList()
        }
    }

    private fun save(items: List<Item>) = store.putString(KEY, if (items.isEmpty()) null else gson.toJson(items))

    companion object {
        const val KEY = "clipboardHistory"
        const val MAX_LENGTH = 5_000
        /** The default keep time (one hour). */
        val EXPIRY_MILLIS: Long = ClipboardKeep.HOUR.millis!!
        private val gson = Gson()
        private val listType = object : TypeToken<List<Item>>() {}.type
    }
}
