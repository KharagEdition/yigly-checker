package com.kharagedition.yiglychecker.assistant.rules

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * The JNI functions of libyigly_harper (Android/harper-native/src/lib.rs): harper-core 3.2.0, the
 * English grammar and spelling rules the web app, extension and desktop app run as harper.js.
 * Strings in are plain Kotlin strings; the lints come back as ASCII JSON.
 */
internal object HarperNative {
    @JvmStatic external fun nativeCreate(): Long
    @JvmStatic external fun nativeDestroy(handle: Long)
    @JvmStatic external fun nativeImportWords(handle: Long, words: String): Boolean
    @JvmStatic external fun nativeClearWords(handle: Long): Boolean
    @JvmStatic external fun nativeLint(handle: Long, text: String): String?
}

/** Lints English with Harper. Separate from [NativeHarper] so the rules can be tested with a fake. */
interface EnglishLinter {
    /**
     * Harper's lints of each of [inputs] as JSON (`[{kind,start,end,message,suggestions}]`, UTF-16
     * spans), null for an input it failed on, with [words] (the Himalayan list and the user's words,
     * already in Harper's form) known. Null when Harper is not available at all.
     */
    suspend fun lint(inputs: List<String>, words: suspend () -> WordLists): List<String?>?

    /** Frees Harper's memory; the next [lint] loads it again. */
    suspend fun release() {}
}

/** The words Harper is given: the fixed Himalayan list, and the personal dictionary's English words. */
data class WordLists(val himalayan: List<String>, val user: Set<String>)

/**
 * Harper in this process, loaded on first use off the caller's thread and kept until [release] (low
 * memory, app in the background). Calls are serialised. The text is never logged or stored.
 *
 * Words: on load the Himalayan list and the user's words are imported. Later a word added is imported
 * on its own; a word removed clears the list and imports everything again (as harper-words.ts does on
 * the web, where Harper cannot forget one word either).
 *
 * If the library cannot load (no build for this ABI, a broken install) or Harper fails to start,
 * [lint] returns null and the caller falls back; after [MAX_LOAD_FAILURES] it stops trying.
 */
class NativeHarper(
    private val loadLibrary: () -> Unit = { System.loadLibrary(LIBRARY) },
    private val dispatcher: CoroutineDispatcher = Dispatchers.Default,
    /** Timings and counts only, never the text. */
    private val log: (String) -> Unit = {}
) : EnglishLinter {
    private val mutex = Mutex()
    private var handle = 0L
    private var importedUser: Set<String> = emptySet()
    private var loadFailures = 0
    private var libraryLoaded = false

    /** How long the last load took (library, curated dictionary, word lists), in ms; -1 before the first. */
    @Volatile
    var loadMillis: Long = -1L
        private set

    override suspend fun lint(inputs: List<String>, words: suspend () -> WordLists): List<String?>? =
        withContext(dispatcher) {
            mutex.withLock {
                val lists = words()
                val h = if (handle != 0L) handle else loadLocked(lists) ?: return@withLock null
                if (!syncWordsLocked(h, lists)) return@withLock null
                val started = System.nanoTime()
                val out = inputs.map { HarperNative.nativeLint(h, it) }
                log("lint: ${inputs.size} inputs, ${inputs.sumOf { it.length }} chars, ${(System.nanoTime() - started) / 1_000_000} ms")
                out
            }
        }

    override suspend fun release() = withContext(dispatcher) { mutex.withLock { destroyLocked() } }

    private fun loadLocked(lists: WordLists): Long? {
        if (loadFailures >= MAX_LOAD_FAILURES) return null
        val started = System.nanoTime()
        return try {
            if (!libraryLoaded) {
                loadLibrary()
                libraryLoaded = true
            }
            val h = HarperNative.nativeCreate()
            if (h == 0L) throw IllegalStateException("Harper did not start")
            if (!HarperNative.nativeImportWords(h, (lists.himalayan + lists.user).joinToString("\n"))) {
                HarperNative.nativeDestroy(h)
                throw IllegalStateException("Harper did not take the word list")
            }
            handle = h
            importedUser = lists.user
            loadMillis = (System.nanoTime() - started) / 1_000_000
            log("loaded in $loadMillis ms")
            h
        } catch (e: Throwable) {
            // Includes UnsatisfiedLinkError: no library for this device's ABI.
            loadFailures++
            null
        }
    }

    /** Brings Harper's added words to [user]; false when Harper failed (it is dropped and reloaded next time). */
    private fun syncWordsLocked(h: Long, lists: WordLists): Boolean {
        val user = lists.user
        if (user == importedUser) return true
        val ok = if (importedUser.any { it !in user }) {
            // Harper cannot forget one word: start again with the Himalayan list and the new words.
            HarperNative.nativeClearWords(h) && HarperNative.nativeImportWords(h, (lists.himalayan + user).joinToString("\n"))
        } else {
            HarperNative.nativeImportWords(h, (user - importedUser).joinToString("\n"))
        }
        if (!ok) {
            destroyLocked()
            return false
        }
        importedUser = user
        return true
    }

    private fun destroyLocked() {
        if (handle != 0L) runCatching { HarperNative.nativeDestroy(handle) }
        handle = 0L
        importedUser = emptySet()
    }

    companion object {
        /** libyigly_harper.so, built from Android/harper-native by the Gradle task buildHarperAndroid. */
        const val LIBRARY = "yigly_harper"
        const val MAX_LOAD_FAILURES = 3
    }
}
