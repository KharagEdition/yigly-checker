package com.kharagedition.yiglychecker.keyboard.core

import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

/**
 * Text copied while the keyboard was the phone's keyboard, newest first, for the 📋 panel.
 *
 * Kept on the phone only, in the keyboard's own preferences. Like Gboard, an item is dropped an
 * hour after it was copied unless it is pinned, so passwords and codes do not stay around; the
 * keyboard also skips clips the copying app marks as sensitive.
 */
class ClipboardHistory(private val store: KeyValueStore, private val now: () -> Long = System::currentTimeMillis) {

    data class Item(val text: String, val time: Long, val pinned: Boolean = false)

    /** Pinned items first, then the rest, each newest first. Expired items are deleted, not just hidden. */
    val items: List<Item>
        get() {
            val live = pruneExpired()
            return live.filter { it.pinned } + live.filter { !it.pinned }
        }

    /** Deletes unpinned items older than an hour from storage. Returns what is left. */
    fun pruneExpired(): List<Item> {
        val all = load()
        val live = all.filter { it.pinned || now() - it.time < EXPIRY_MILLIS }
        if (live.size != all.size) save(live)
        return live
    }

    /** Records a copy. Blank text is ignored; copying the same text again moves it to the top. */
    fun add(text: String) {
        if (text.isBlank()) return
        val clipped = text.take(MAX_LENGTH)
        val existing = load()
        val pinned = existing.firstOrNull { it.text == clipped }?.pinned ?: false
        val rest = existing.filter { it.text != clipped && (it.pinned || now() - it.time < EXPIRY_MILLIS) }
        val unpinned = rest.filter { !it.pinned }.take(MAX_ITEMS - 1)
        save(listOf(Item(clipped, now(), pinned)) + rest.filter { it.pinned } + unpinned)
    }

    fun setPinned(text: String, pinned: Boolean) =
        save(load().map { if (it.text == text) it.copy(pinned = pinned, time = now()) else it })

    fun remove(text: String) = save(load().filter { it.text != text })

    /** Removes everything, pinned items too (clipboard history turned off). */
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
        const val MAX_ITEMS = 20
        const val MAX_LENGTH = 5_000
        const val EXPIRY_MILLIS = 60 * 60 * 1000L
        private val gson = Gson()
        private val listType = object : TypeToken<List<Item>>() {}.type
    }
}
