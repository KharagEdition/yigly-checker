package com.kharagedition.yiglychecker.data.dictionary

import android.content.SharedPreferences
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

/**
 * The device's copy of the personal dictionary and its dismissal counter. One place for the app, the
 * keyboard and the floating assistant (they run in one process): [PrefsDictionaryStore], the
 * SharedPreferences file [PrefsDictionaryStore.PREFS_NAME]. Excluded from backup like every other
 * file (res/xml/backup_rules.xml). Cleared on sign-out.
 */
interface DictionaryStore {
    /** The account's list as last synced, with the edits in [pendingAdd] / [pendingRemove] applied. */
    var words: List<String>

    /** The server's version of the list at the last sync; 0 before the first one. */
    var version: Long

    /** Edits not yet accepted by the server (signed out, offline, or on their way). */
    var pendingAdd: List<String>
    var pendingRemove: List<String>

    /** When the list was last read from the server (ms since the epoch); 0 = never. */
    var syncedAt: Long

    /** The dismissal counter as the core module's JSON (`{ entries, never }`); device only, never synced. */
    var dismissals: String?

    /** The account the list belongs to (its uid); null for a list made signed out, or before the first sign-in. */
    var owner: String?

    /**
     * The most words the account's plan allows, as the server last said (`limit`); [DEFAULT_LIMIT]
     * (Free's) before it has, and signed out. Local adds stop here.
     */
    var limit: Int

    fun clear()

    companion object {
        /** Free's limit: a device's before the server has said the account's plan (and signed out). */
        const val DEFAULT_LIMIT = 100
    }
}

class PrefsDictionaryStore(private val prefs: SharedPreferences, private val gson: Gson = Gson()) : DictionaryStore {
    private val listType = object : TypeToken<List<String>>() {}.type

    private fun list(key: String): List<String> =
        prefs.getString(key, null)?.let { runCatching { gson.fromJson<List<String>>(it, listType) }.getOrNull() }
            ?.filterNotNull().orEmpty()

    private fun putList(key: String, value: List<String>) = prefs.edit().putString(key, gson.toJson(value)).apply()

    override var words: List<String>
        get() = list(KEY_WORDS)
        set(value) = putList(KEY_WORDS, value)

    override var version: Long
        get() = prefs.getLong(KEY_VERSION, 0)
        set(value) = prefs.edit().putLong(KEY_VERSION, value).apply()

    override var pendingAdd: List<String>
        get() = list(KEY_PENDING_ADD)
        set(value) = putList(KEY_PENDING_ADD, value)

    override var pendingRemove: List<String>
        get() = list(KEY_PENDING_REMOVE)
        set(value) = putList(KEY_PENDING_REMOVE, value)

    override var syncedAt: Long
        get() = prefs.getLong(KEY_SYNCED_AT, 0)
        set(value) = prefs.edit().putLong(KEY_SYNCED_AT, value).apply()

    override var dismissals: String?
        get() = prefs.getString(KEY_DISMISSALS, null)
        set(value) = prefs.edit().putString(KEY_DISMISSALS, value).apply()

    override var owner: String?
        get() = prefs.getString(KEY_OWNER, null)
        set(value) = prefs.edit().putString(KEY_OWNER, value).apply()

    // A file written before limits existed has no key: Free's until the next sync says the plan's.
    override var limit: Int
        get() = prefs.getInt(KEY_LIMIT, DictionaryStore.DEFAULT_LIMIT)
        set(value) = prefs.edit().putInt(KEY_LIMIT, value).apply()

    override fun clear() = prefs.edit().clear().apply()

    companion object {
        const val PREFS_NAME = "yigly_dictionary"
        private const val KEY_WORDS = "words"
        private const val KEY_VERSION = "version"
        private const val KEY_PENDING_ADD = "pending_add"
        private const val KEY_PENDING_REMOVE = "pending_remove"
        private const val KEY_SYNCED_AT = "synced_at"
        private const val KEY_DISMISSALS = "dismissals"
        private const val KEY_OWNER = "owner"
        private const val KEY_LIMIT = "limit"
    }
}

/** In memory, for tests and previews. */
class MemoryDictionaryStore : DictionaryStore {
    override var words: List<String> = emptyList()
    override var version: Long = 0
    override var pendingAdd: List<String> = emptyList()
    override var pendingRemove: List<String> = emptyList()
    override var syncedAt: Long = 0
    override var dismissals: String? = null
    override var owner: String? = null
    override var limit: Int = DictionaryStore.DEFAULT_LIMIT

    override fun clear() {
        words = emptyList(); version = 0; pendingAdd = emptyList(); pendingRemove = emptyList(); syncedAt = 0; dismissals = null; owner = null
        limit = DictionaryStore.DEFAULT_LIMIT
    }
}
