package com.kharagedition.yiglychecker.data.dictionary

import android.content.Context
import com.kharagedition.yiglychecker.assistant.ReviewIssue
import com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine
import com.kharagedition.yiglychecker.assistant.dictionary.DictionaryEngine
import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.assistant.dictionary.SessionDictionary
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.local.AccountData
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryResponse
import com.kharagedition.yiglychecker.service.utils.RepositoryFactory
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** What adding a word did. */
sealed interface AddResult {
    data class Added(val word: String) : AddResult
    data class AlreadyThere(val word: String) : AddResult

    /** The word cannot be added: a `WordProblem` of the core module (`too_long`, `has_space`, …) or `list_full`. */
    data class Rejected(val problem: String) : AddResult

    /** The rules engine could not run (very rare); nothing changed. */
    data object Unavailable : AddResult
}

/**
 * The personal dictionary on this device (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1): the
 * account's words, kept in [store] so the instant check works offline, synced with
 * `/v1/user/dictionary` by operations so two devices never undo each other.
 *
 * - Every edit is applied here at once and queued ([DictionaryStore.pendingAdd] / `pendingRemove`); a
 *   sync sends the queue (at most 100 of each per call) and then reads the account's list, keeping
 *   any edit made meanwhile on top.
 * - Signed out, the list is this device's only: edits stay queued, and the first sync after sign-in
 *   sends them, so the device's words are added to the account's (a union; nothing is removed).
 * - Syncs on app start, on sign-in ([AccountData.signIns]), when the settings list opens, after an
 *   edit, and before a check when the copy is older than [STALE_MILLIS].
 * - Sign-out and account deletion ([AccountData.signOuts]) forget the list, the queue and the
 *   dismissal counter; a sign-in of a different account than the list's ([onSignedIn]) does too.
 * - The list's size limit is the account's plan's, as the server last said ([DictionaryStore.limit]:
 *   Free 100, Starter 5,000, Premium 50,000); Free's before it has, and signed out. A list over its
 *   limit (the plan went down) keeps every word and takes no new one until removals bring it under.
 * - Once the copy is the signed-in account's and has a version, syncs send `since` (that version),
 *   so the server answers with only what changed instead of the whole list.
 *
 * All the dictionary's logic (what a word is, the filter, the counter) is the core module run in the
 * rules bundle ([engine]). Words are never logged or sent to analytics.
 */
class PersonalDictionary(
    private val store: DictionaryStore,
    private val engine: DictionaryEngine,
    private val remote: DictionaryRemote,
    private val signedIn: () -> Boolean,
    private val scope: CoroutineScope,
    private val clock: () -> Long = System::currentTimeMillis
) : SessionDictionary {
    /** Guards every read-modify-write of [store]. */
    private val lock = Mutex()

    /** One sync at a time. */
    private val syncLock = Mutex()

    private val _list = MutableStateFlow(store.words)

    /** The words, for the settings list. */
    val list: StateFlow<List<String>> = _list.asStateFlow()

    private val _limit = MutableStateFlow(store.limit)

    /** The account's limit (the settings list's `n / limit`, and its "full" message). */
    val limit: StateFlow<Int> = _limit.asStateFlow()

    /** Last sync attempt, so a phone that is offline does not try before every check. */
    @Volatile
    private var lastAttempt = 0L

    /** Goes up on sign-out: an answer to a call made before it is not written into the cleared store. */
    private var generation = 0

    override fun words(): List<String> = _list.value

    override fun beforeCheck() {
        val now = clock()
        if (signedIn() && now - store.syncedAt >= STALE_MILLIS && now - lastAttempt >= RETRY_MILLIS) syncInBackground()
    }

    fun syncInBackground() {
        scope.launch { sync() }
    }

    // ── Editing ─────────────────────────────────────────────────────────

    /** Adds [raw] as typed (normalised by the core module). */
    suspend fun addWord(raw: String): AddResult {
        val result = lock.withLock {
            val check = engine.validateWord(raw) ?: return@withLock AddResult.Unavailable
            val word = check.word
            if (!check.ok || word == null) return@withLock AddResult.Rejected(check.problem ?: "unsupported_character")
            val words = store.words
            if (word in words) return@withLock AddResult.AlreadyThere(word)
            val ops = engine.applyListOps(words, add = listOf(word), remove = emptyList(), max = store.limit)
                ?: return@withLock AddResult.Unavailable
            ops.rejected?.firstOrNull()?.let { return@withLock AddResult.Rejected(it.problem ?: "unsupported_character") }
            setWords(ops.words.orEmpty())
            store.pendingRemove = store.pendingRemove - word
            store.pendingAdd = (store.pendingAdd - word) + word
            AddResult.Added(word)
        }
        if (result is AddResult.Added) syncInBackground()
        return result
    }

    override suspend fun add(word: String): Boolean = addWord(word).let { it is AddResult.Added || it is AddResult.AlreadyThere }

    override suspend fun remove(word: String) {
        lock.withLock {
            setWords(store.words - word)
            val pending = store.pendingAdd
            // Never sent: dropping it from the queue is enough.
            if (word in pending) store.pendingAdd = pending - word
            else store.pendingRemove = (store.pendingRemove - word) + word
        }
        syncInBackground()
    }

    /** Sign-out: the next person on this phone must not see this account's words or counts. */
    suspend fun forget() {
        lock.withLock {
            generation++
            store.clear()
            _list.value = emptyList()
            _limit.value = store.limit
        }
    }

    /**
     * The server accepted a sign-in of [uid]. A list made signed out (no owner) is joined to this
     * account by the next sync. A list of another account (it was never signed out, for example the
     * session expired) is forgotten first, so its queued words never reach this account.
     */
    suspend fun onSignedIn(uid: String?) {
        lock.withLock {
            val owner = store.owner
            if (uid != null && owner != null && owner != uid) {
                generation++
                store.clear()
                _list.value = emptyList()
                _limit.value = store.limit
            }
            if (uid != null) store.owner = uid
        }
        sync()
    }

    // ── Sync ────────────────────────────────────────────────────────────

    /**
     * Sends the queue, then reads the account's list. True when the device now has the account's
     * list. Does nothing signed out (the queue waits for sign-in).
     */
    suspend fun sync(): Boolean = syncLock.withLock {
        if (!signedIn()) return@withLock false
        lastAttempt = clock()
        val started = lock.withLock { generation }
        // A refused batch was applied here but never on the server: only the whole list undoes it.
        var wholeList = false
        while (true) {
            val (add, remove) = lock.withLock { store.pendingAdd.take(MAX_OPS) to store.pendingRemove.take(MAX_OPS) }
            if (add.isEmpty() && remove.isEmpty()) break
            val since = lock.withLock { since() }
            when (val result = remote.update(add, remove, since)) {
                is RemoteResult.Ok -> lock.withLock {
                    if (generation != started) return@withLock false
                    unqueue(add, remove)
                    adopt(result.data, since, sentAdd = add)
                    true
                }.also { if (!it) return@withLock false }
                is RemoteResult.Failed -> {
                    if (result.retry) return@withLock false
                    // The server refused the request itself: sending it again would never work.
                    lock.withLock { if (generation == started) unqueue(add, remove) }
                    wholeList = true
                }
            }
        }
        val since = if (wholeList) null else lock.withLock { since() }
        when (val result = remote.get(since)) {
            is RemoteResult.Ok -> lock.withLock {
                if (generation != started) return@withLock false
                adopt(result.data, since, sentAdd = emptyList())
                store.syncedAt = clock()
                true
            }
            is RemoteResult.Failed -> false
        }
    }

    /** The version to send as `since`: only for a copy of the signed-in account that has been synced. */
    private fun since(): Long? = store.version.takeIf { it > 0 && store.owner != null }

    private fun unqueue(add: List<String>, remove: List<String>) {
        store.pendingAdd = store.pendingAdd - add.toSet()
        store.pendingRemove = store.pendingRemove - remove.toSet()
    }

    /**
     * The server's answer to a call sent with [since]: the whole list (`words`; an older server sends
     * only that) replaces the copy; only the changes (`full: false`) are applied to it, less the words
     * of [sentAdd] the server refused (added here before sending; its change log never mentions them).
     * Either way the edits still queued (made while the call was on its way) go on top.
     */
    private suspend fun adopt(data: DictionaryResponse, since: Long?, sentAdd: List<String>) {
        data.limit?.let { setLimit(it) }
        val words = data.words
        val changes = data.changes
        val server = when {
            data.full != false && words != null -> words
            // Changes since the version this call sent, which is still the copy's (one sync at a time).
            data.full == false && changes != null && since != null && since == store.version -> {
                val refused = data.rejected.orEmpty().mapNotNull { it.word }.toSet()
                val current = if (refused.isEmpty()) store.words else store.words - sentAdd.filter { it in refused }.toSet()
                applyChanges(current, changes.add.orEmpty(), changes.remove.orEmpty())
            }
            // Neither (not expected): keep the copy and its version, so the next sync asks again.
            else -> return
        }.take(MAX_DEVICE_WORDS)
        val add = store.pendingAdd
        val remove = store.pendingRemove
        val next = if (add.isEmpty() && remove.isEmpty()) server
        else engine.applyListOps(server, add, remove, store.limit)?.words ?: server
        setWords(next)
        store.version = data.version
    }

    private fun setLimit(limit: Int) {
        val value = limit.coerceIn(0, MAX_DEVICE_WORDS)
        store.limit = value
        _limit.value = value
    }

    private fun setWords(words: List<String>) {
        store.words = words
        _list.value = words
    }

    // ── Checks ──────────────────────────────────────────────────────────

    override suspend fun wordsInText(text: String, words: List<String>): List<String> =
        engine.wordsInText(text, words, SessionDictionary.MAX_WORDS_PER_CHECK)

    override suspend fun filter(text: String, issues: List<ReviewIssue>, words: List<String>): List<ReviewIssue> =
        engine.filter(text, issues, words)

    override suspend fun wordFromSpan(span: String): String? = engine.wordFromSpan(span)

    // ── Offer to add after repeated Dismiss (device only) ───────────────

    override suspend fun noteDismissal(word: String, textKey: String) {
        lock.withLock {
            val state = store.dismissals ?: engine.emptyDismissals() ?: return@withLock
            engine.noteDismissal(state, word, textKey, clock())?.let { store.dismissals = it }
        }
    }

    override suspend fun shouldOffer(word: String): Boolean {
        val state = store.dismissals ?: return false
        return engine.shouldOffer(state, word)
    }

    override suspend fun answerOffer(word: String, answer: OfferAnswer) {
        lock.withLock {
            val state = store.dismissals ?: engine.emptyDismissals() ?: return@withLock
            engine.answerOffer(state, word, answer, clock())?.let { store.dismissals = it }
        }
    }

    companion object {
        /**
         * The most words a device's copy holds: the largest plan's limit (Premium). The account's own
         * limit is the server's `limit` ([DictionaryStore.limit]), never a number of the app's.
         */
        const val MAX_DEVICE_WORDS = 50_000

        /**
         * [words] after the server's changes since a version: removes, then adds not yet there, with no
         * limit and no check (the server's list is the truth, even over the plan's limit after a
         * downgrade). Like the core module's `applyListChanges`.
         */
        fun applyChanges(words: List<String>, add: List<String>, remove: List<String>): List<String> {
            if (add.isEmpty() && remove.isEmpty()) return words
            val removing = remove.toSet()
            val out = words.filterTo(ArrayList(words.size + add.size)) { it !in removing }
            val have = out.toHashSet()
            for (word in add) if (have.add(word)) out += word
            return out
        }

        /** Adds, and removes, in one sync call. */
        const val MAX_OPS = 100

        /** A copy older than this is refreshed before a check. */
        const val STALE_MILLIS = 10 * 60 * 1000L

        /** At most one automatic sync attempt this often (offline phones). */
        const val RETRY_MILLIS = 60 * 1000L

        @Volatile
        private var shared: PersonalDictionary? = null

        /** The one instance of this process: the app, the keyboard and the floating assistant share it. */
        fun shared(context: Context): PersonalDictionary {
            shared?.let { return it }
            val app = context.applicationContext
            return synchronized(this) {
                shared ?: create(app).also { shared = it }
            }
        }

        private fun create(app: Context): PersonalDictionary {
            // Opened on first use, off the main thread (a sync), not at app start.
            val tokens by lazy { TokenManager(app) }
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
            val dictionary = PersonalDictionary(
                store = PrefsDictionaryStore(app.getSharedPreferences(PrefsDictionaryStore.PREFS_NAME, Context.MODE_PRIVATE)),
                engine = BundleDictionaryEngine(TibetanRules.shared(app)),
                remote = ApiDictionaryRemote { RepositoryFactory.api(app) },
                signedIn = { tokens.hasValidToken() },
                scope = scope
            )
            scope.launch { AccountData.signOuts.drop(1).collect { dictionary.forget() } }
            scope.launch { AccountData.signIns.drop(1).collect { dictionary.onSignedIn(AccountData.lastSignedIn) } }
            return dictionary
        }
    }
}
