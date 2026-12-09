package com.kharagedition.yiglychecker.data.dictionary

import com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine
import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.assistant.settle
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import android.content.SharedPreferences
import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryChanges
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryRejection
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryResponse
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * A fake `/v1/user/dictionary`, like the backend: set operations on one list with the plan's [limit]
 * (a list over it keeps its words and takes no new one), a change log so `since` gets only the
 * changes, and `rejected` for refused adds. [legacy]: an older server, answering `{ words, version }`
 * only. Counts the calls and records the `since` each one sent.
 */
class FakeDictionaryServer(words: List<String> = emptyList(), var limit: Int = 50_000) : DictionaryRemote {
    val words = words.toMutableList()
    var version = 1L
    var offline = false

    /** An older server: no `full`, `changes`, `count` or `limit`; `since` ignored. */
    var legacy = false

    /** Versions before this are no longer in the change log: `since` older than it gets the whole list. */
    var logFrom = 1L

    /** The next update is refused as a bad request (400). */
    var refuseNext = false

    /** Runs inside the next GET, before it answers (the user editing while the call is on its way). */
    var duringGet: (suspend () -> Unit)? = null

    val updates = mutableListOf<Pair<List<String>, List<String>>>()
    var gets = 0
    val getSinces = mutableListOf<Long?>()
    val updateSinces = mutableListOf<Long?>()

    /** Whether each answer was the whole list (true) or only changes (false). */
    val answeredFull = mutableListOf<Boolean>()

    /** (version, word, present after it) */
    private val log = mutableListOf<Triple<Long, String, Boolean>>()

    /** Another device of the account adds or removes a word. */
    fun otherDevice(add: List<String> = emptyList(), remove: List<String> = emptyList()) {
        version++
        remove.filter { words.remove(it) }.forEach { log += Triple(version, it, false) }
        add.filter { it !in words }.forEach { words += it; log += Triple(version, it, true) }
    }

    override suspend fun get(since: Long?): RemoteResult {
        if (offline) return RemoteResult.Failed(retry = true)
        gets++
        getSinces += since
        duringGet?.let { duringGet = null; it() }
        return RemoteResult.Ok(answer(since, rejected = null))
    }

    override suspend fun update(add: List<String>, remove: List<String>, since: Long?): RemoteResult {
        if (offline) return RemoteResult.Failed(retry = true)
        if (refuseNext) {
            refuseNext = false
            return RemoteResult.Failed(retry = false)
        }
        updates += add to remove
        updateSinces += since
        val rejected = mutableListOf<DictionaryRejection>()
        val next = version + 1
        var changed = false
        for (w in remove) if (words.remove(w)) { log += Triple(next, w, false); changed = true }
        for (w in add) {
            if (w in words) continue
            if (words.size >= limit) { rejected += DictionaryRejection(w, "list_full"); continue }
            words += w
            log += Triple(next, w, true)
            changed = true
        }
        if (changed) version = next
        return RemoteResult.Ok(answer(since, rejected))
    }

    private fun answer(since: Long?, rejected: List<DictionaryRejection>?): DictionaryResponse {
        if (legacy) return DictionaryResponse(words = words.toList(), version = version, rejected = rejected).also { answeredFull += true }
        if (since != null && since in logFrom..version) {
            val last = linkedMapOf<String, Boolean>()
            log.filter { it.first > since }.forEach { (_, w, present) -> last.remove(w); last[w] = present }
            answeredFull += false
            return DictionaryResponse(
                full = false,
                changes = DictionaryChanges(add = last.filterValues { it }.keys.toList(), remove = last.filterValues { !it }.keys.toList()),
                version = version, count = words.size, limit = limit, rejected = rejected
            )
        }
        answeredFull += true
        return DictionaryResponse(full = true, words = words.toList(), version = version, count = words.size, limit = limit, rejected = rejected)
    }
}

/**
 * The personal dictionary on the device: edits, the sync queue (signed out, offline, sign-in union,
 * batches) and the dismissal counter, with the real rules bundle and a fake server.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class PersonalDictionaryTest {

    private class Setup(
        val dictionary: PersonalDictionary,
        val store: MemoryDictionaryStore,
        val server: FakeDictionaryServer,
        val rules: TibetanRules
    ) {
        var signedIn = true
        var now = 1_000_000L
    }

    private fun TestScope.setup(server: FakeDictionaryServer = FakeDictionaryServer(), signedIn: Boolean = true, store: MemoryDictionaryStore = MemoryDictionaryStore()): Setup {
        // The engine runs on the test's dispatcher, so everything is on the test clock.
        val rules = TibetanRules(
            { javaClass.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() } },
            dispatcher = StandardTestDispatcher(testScheduler)
        )
        lateinit var s: Setup
        val dictionary = PersonalDictionary(
            store = store,
            engine = BundleDictionaryEngine(rules),
            remote = server,
            signedIn = { s.signedIn },
            scope = backgroundScope,
            clock = { s.now }
        )
        s = Setup(dictionary, store, server, rules)
        s.signedIn = signedIn
        return s
    }

    @Test
    fun `signed out, words stay on the device and are queued`() = runTest {
        val s = setup(signedIn = false)
        assertEquals(AddResult.Added("Samye"), s.dictionary.addWord(" Samye "))
        assertEquals(AddResult.Added("བསམ་ཡས"), s.dictionary.addWord("བསམ་ཡས་"))
        settle()
        assertEquals(listOf("Samye", "བསམ་ཡས"), s.dictionary.list.value)
        assertEquals(listOf("Samye", "བསམ་ཡས"), s.store.pendingAdd)
        assertTrue("nothing is sent signed out", s.server.updates.isEmpty() && s.server.gets == 0)
        s.rules.release()
    }

    @Test
    fun `on sign-in the device's words are added to the account's (a union)`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Tenzin", "momo")), signedIn = false)
        s.dictionary.addWord("Samye")
        s.dictionary.addWord("momo")
        settle()
        s.signedIn = true
        s.dictionary.onSignedIn("uid-a")
        assertEquals(listOf(listOf("Samye", "momo") to emptyList<String>()), s.server.updates)
        assertEquals(listOf("Tenzin", "momo", "Samye"), s.server.words)
        assertEquals(listOf("Tenzin", "momo", "Samye"), s.dictionary.list.value)
        assertTrue(s.store.pendingAdd.isEmpty())
        assertEquals(s.now, s.store.syncedAt)
        assertEquals("uid-a", s.store.owner)
        s.rules.release()
    }

    @Test
    fun `a sign-in of another account never gets the last account's queued words`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Tenzin")))
        s.dictionary.onSignedIn("uid-a")
        // Offline edits of account A, then its session ends without a sign-out.
        s.server.offline = true
        s.dictionary.addWord("Samye")
        s.dictionary.noteDismissal("Lhasa", "f")
        settle()
        s.server.offline = false
        s.dictionary.onSignedIn("uid-b")
        assertTrue("nothing of A was sent", s.server.updates.isEmpty())
        assertEquals(listOf("Tenzin"), s.dictionary.list.value)
        assertNull(s.store.dismissals)
        assertEquals("uid-b", s.store.owner)
        s.rules.release()
    }

    @Test
    fun `an edit syncs at once when signed in, and another device's words arrive`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa")))
        s.dictionary.addWord("Samye")
        settle()
        assertEquals(listOf("Lhasa", "Samye"), s.server.words)
        assertEquals(listOf("Lhasa", "Samye"), s.dictionary.list.value)
        s.server.otherDevice(add = listOf("Dharamsala"))
        assertTrue(s.dictionary.sync())
        assertEquals(listOf("Lhasa", "Samye", "Dharamsala"), s.dictionary.list.value)
        s.rules.release()
    }

    @Test
    fun `remove sends a remove, but a word never sent just leaves the queue`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa")))
        s.dictionary.sync()
        s.dictionary.remove("Lhasa")
        settle()
        assertEquals(emptyList<String>() to listOf("Lhasa"), s.server.updates.last())
        assertTrue(s.server.words.isEmpty())

        s.signedIn = false
        s.dictionary.addWord("Samye")
        s.dictionary.remove("Samye")
        settle()
        assertTrue(s.store.pendingAdd.isEmpty() && s.store.pendingRemove.isEmpty())
        assertTrue(s.dictionary.list.value.isEmpty())
        s.rules.release()
    }

    @Test
    fun `offline the queue is kept and sent later, and a refused request is dropped`() = runTest {
        val s = setup()
        s.server.offline = true
        s.dictionary.addWord("Samye")
        settle()
        assertFalse(s.dictionary.sync())
        assertEquals(listOf("Samye"), s.store.pendingAdd)
        assertEquals(listOf("Samye"), s.dictionary.list.value)

        s.server.offline = false
        assertTrue(s.dictionary.sync())
        assertEquals(listOf("Samye"), s.server.words)
        assertTrue(s.store.pendingAdd.isEmpty())

        s.signedIn = false
        s.dictionary.addWord("momo")
        s.signedIn = true
        s.server.refuseNext = true
        // 400: sending it again would never work, so it leaves the queue (and the list follows the server).
        assertTrue(s.dictionary.sync())
        assertTrue(s.store.pendingAdd.isEmpty())
        assertEquals(listOf("Samye"), s.dictionary.list.value)
        s.rules.release()
    }

    @Test
    fun `a long queue goes in batches of 100`() = runTest {
        val store = MemoryDictionaryStore().apply {
            val words = (1..250).map { "word$it" }
            this.words = words
            pendingAdd = words
        }
        val s = setup(store = store)
        assertTrue(s.dictionary.sync())
        assertEquals(listOf(100, 100, 50), s.server.updates.map { it.first.size })
        assertEquals(250, s.server.words.size)
        s.rules.release()
    }

    @Test
    fun `an edit made while a sync is on its way is kept`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa")))
        s.server.duringGet = {
            s.signedIn = false // the background sync of the add waits for the next one
            s.dictionary.addWord("Samye")
        }
        assertTrue(s.dictionary.sync())
        assertEquals(listOf("Lhasa", "Samye"), s.dictionary.list.value)
        assertEquals(listOf("Samye"), s.store.pendingAdd)
        s.rules.release()
    }

    @Test
    fun `words are checked by the core module, and signed out the list stops at Free's 100`() = runTest {
        val s = setup(signedIn = false)
        assertEquals(AddResult.Rejected("has_space"), s.dictionary.addWord("Dalai Lama"))
        assertEquals(AddResult.Rejected("empty"), s.dictionary.addWord("  "))
        assertEquals(AddResult.Rejected("mixed_script"), s.dictionary.addWord("Samyeབསམ"))
        assertEquals(AddResult.Added("Samye"), s.dictionary.addWord("Samye"))
        assertEquals(AddResult.AlreadyThere("Samye"), s.dictionary.addWord("Samye"))
        assertEquals(DictionaryStore.DEFAULT_LIMIT, s.dictionary.limit.value)

        val almost = setup(signedIn = false, store = MemoryDictionaryStore().apply { words = (1..99).map { "w$it" } })
        assertEquals("the 100th fits", AddResult.Added("Samye"), almost.dictionary.addWord("Samye"))
        assertEquals("the 101st does not", AddResult.Rejected("list_full"), almost.dictionary.addWord("Lhasa"))
        assertEquals(100, almost.dictionary.list.value.size)
        s.rules.release()
        almost.rules.release()
    }

    @Test
    fun `the account's limit comes from the server - Free refuses the 101st, Premium takes more than 1,000`() = runTest {
        val free = setup(FakeDictionaryServer((1..100).map { "w$it" }, limit = 100))
        free.dictionary.onSignedIn("uid-a")
        assertEquals(100, free.store.limit)
        assertEquals(100, free.dictionary.limit.value)
        assertEquals(AddResult.Rejected("list_full"), free.dictionary.addWord("Samye"))
        free.dictionary.remove("w1")
        settle()
        assertEquals("a removal makes room", AddResult.Added("Samye"), free.dictionary.addWord("Samye"))
        free.rules.release()

        val premium = setup(FakeDictionaryServer((1..1000).map { "w$it" }, limit = 50_000))
        premium.dictionary.onSignedIn("uid-a")
        assertEquals(50_000, premium.dictionary.limit.value)
        assertEquals(AddResult.Added("Samye"), premium.dictionary.addWord("Samye"))
        settle()
        assertEquals(1001, premium.dictionary.list.value.size)
        assertEquals(1001, premium.server.words.size)
        premium.rules.release()
    }

    @Test
    fun `after a downgrade the list keeps every word but takes no new one`() = runTest {
        val s = setup(FakeDictionaryServer((1..120).map { "w$it" }, limit = 100))
        s.dictionary.onSignedIn("uid-a")
        assertEquals(120, s.dictionary.list.value.size)
        assertEquals(100, s.dictionary.limit.value)
        assertEquals(AddResult.Rejected("list_full"), s.dictionary.addWord("Samye"))
        s.rules.release()
    }

    @Test
    fun `a synced copy sends since and applies only the changes`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa", "momo")))
        s.dictionary.onSignedIn("uid-a")
        assertEquals("first sync: the whole list", listOf<Long?>(null), s.server.getSinces)
        val v = s.store.version
        assertTrue(v > 0)

        s.server.otherDevice(add = listOf("Dharamsala"), remove = listOf("momo"))
        assertTrue(s.dictionary.sync())
        assertEquals(v, s.server.getSinces.last())
        assertEquals(false, s.server.answeredFull.last())
        assertEquals(listOf("Lhasa", "Dharamsala"), s.dictionary.list.value)
        assertEquals(s.server.version, s.store.version)

        val before = s.store.version
        s.dictionary.addWord("Samye")
        settle()
        assertEquals("the update sends since too", before, s.server.updateSinces.last())
        assertEquals(false, s.server.answeredFull.last())
        assertEquals(listOf("Lhasa", "Dharamsala", "Samye"), s.dictionary.list.value)
        assertEquals(s.server.words, s.dictionary.list.value)
        s.rules.release()
    }

    @Test
    fun `a sent add the server refused leaves the copy`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa"), limit = 5000))
        s.dictionary.onSignedIn("uid-a")
        // The plan went down on another device; this one has not heard yet.
        s.server.limit = 1
        assertEquals(AddResult.Added("Samye"), s.dictionary.addWord("Samye"))
        settle()
        assertEquals(listOf(listOf("Samye") to emptyList<String>()), s.server.updates)
        assertEquals(false, s.server.answeredFull.last())
        assertEquals(listOf("Lhasa"), s.dictionary.list.value)
        assertTrue(s.store.pendingAdd.isEmpty())
        assertEquals(1, s.dictionary.limit.value)
        s.rules.release()
    }

    @Test
    fun `a whole answer replaces the copy, with queued edits on top`() = runTest {
        val store = MemoryDictionaryStore().apply {
            words = listOf("Old")
            version = 3
            owner = "uid-a"
        }
        // The server's change log no longer reaches version 3, so it sends the whole list.
        val server = FakeDictionaryServer(listOf("Lhasa")).apply { version = 9; logFrom = 8 }
        val s = setup(server, store = store)
        server.duringGet = {
            s.signedIn = false // the background sync of the add waits for the next one
            s.dictionary.addWord("Samye")
        }
        assertTrue(s.dictionary.sync())
        assertEquals(listOf<Long?>(3L), server.getSinces)
        assertEquals(listOf(true), server.answeredFull)
        assertEquals(listOf("Lhasa", "Samye"), s.dictionary.list.value)
        assertFalse("the word only this copy had is gone", "Old" in s.dictionary.list.value)
        assertEquals(listOf("Samye"), s.store.pendingAdd)
        assertEquals(9L, s.store.version)
        s.rules.release()
    }

    @Test
    fun `an older server's answer (words and version only) still works and keeps the limit`() = runTest {
        val store = MemoryDictionaryStore().apply { limit = 5000; owner = "uid-a"; version = 2; words = listOf("Old") }
        val s = setup(FakeDictionaryServer(listOf("Lhasa")).apply { legacy = true; version = 4 }, store = store)
        assertTrue(s.dictionary.sync())
        assertEquals(listOf("Lhasa"), s.dictionary.list.value)
        assertEquals(4L, s.store.version)
        assertEquals("no limit in the answer: the stored one stays", 5000, s.store.limit)
        s.rules.release()

        val old = Gson().fromJson("""{"words":["Lhasa"],"version":4}""", DictionaryResponse::class.java)
        assertNull(old.full)
        assertNull(old.limit)
        assertEquals(listOf("Lhasa"), old.words)
        val new = Gson().fromJson(
            """{"full":false,"changes":{"add":["a"],"remove":["b"]},"version":5,"count":120,"limit":100,"extra":1}""",
            DictionaryResponse::class.java
        )
        assertEquals(false, new.full)
        assertEquals(DictionaryChanges(listOf("a"), listOf("b")), new.changes)
        assertEquals(100, new.limit)
        assertEquals(120, new.count)
    }

    @Test
    fun `prefs written before limits existed load with Free's limit`() {
        val prefs = mockk<SharedPreferences> {
            every { getString("words", null) } returns """["Lhasa","Samye"]"""
            every { getLong("version", 0) } returns 5
            every { getInt("limit", any()) } answers { secondArg() }
        }
        val store = PrefsDictionaryStore(prefs)
        assertEquals(listOf("Lhasa", "Samye"), store.words)
        assertEquals(5L, store.version)
        assertEquals(DictionaryStore.DEFAULT_LIMIT, store.limit)
    }

    @Test
    fun `server changes are removes then adds, with no limit`() {
        assertEquals(
            listOf("a", "c", "d"),
            PersonalDictionary.applyChanges(listOf("a", "b", "c"), add = listOf("c", "d"), remove = listOf("b"))
        )
        assertEquals("a removed then re-added word goes to the end", listOf("b", "a"), PersonalDictionary.applyChanges(listOf("a", "b"), listOf("a"), listOf("a")))
    }

    @Test
    fun `sign-out resets the limit to Free's`() = runTest {
        val s = setup(FakeDictionaryServer(limit = 5000))
        s.dictionary.onSignedIn("uid-a")
        assertEquals(5000, s.dictionary.limit.value)
        s.dictionary.forget()
        assertEquals(DictionaryStore.DEFAULT_LIMIT, s.store.limit)
        assertEquals(DictionaryStore.DEFAULT_LIMIT, s.dictionary.limit.value)
        s.rules.release()
    }

    @Test
    fun `a check refreshes an old copy, not a fresh one`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa")))
        s.dictionary.beforeCheck()
        settle()
        assertEquals(1, s.server.gets)
        s.now += 5 * 60 * 1000
        s.dictionary.beforeCheck()
        settle()
        assertEquals("fresh: no sync", 1, s.server.gets)
        s.now += 6 * 60 * 1000
        s.dictionary.beforeCheck()
        settle()
        assertEquals(2, s.server.gets)
        s.rules.release()
    }

    @Test
    fun `three dismissals in different fields offer the word, then Not now and Never`() = runTest {
        val s = setup(signedIn = false)
        val d = s.dictionary
        d.noteDismissal("Samye", "field-1")
        d.noteDismissal("Samye", "field-1")
        d.noteDismissal("Samye", "field-1")
        assertFalse("the same field counts once", d.shouldOffer("Samye"))
        d.noteDismissal("Samye", "field-2")
        s.now += 1000
        d.noteDismissal("samye", "field-3")
        assertTrue("English case does not matter", d.shouldOffer("Samye"))

        d.answerOffer("Samye", OfferAnswer.NOT_NOW)
        assertFalse(d.shouldOffer("Samye"))
        listOf("a", "b", "c").forEach { d.noteDismissal("Samye", it) }
        assertTrue(d.shouldOffer("Samye"))

        d.answerOffer("Samye", OfferAnswer.NEVER)
        listOf("d", "e", "f").forEach { d.noteDismissal("Samye", it) }
        assertFalse(d.shouldOffer("Samye"))
        assertTrue("never asked: the word is not added", d.list.value.isEmpty())
        s.rules.release()
    }

    @Test
    fun `sign-out forgets the words, the queue and the counts`() = runTest {
        val s = setup(signedIn = false)
        s.dictionary.addWord("Samye")
        s.dictionary.noteDismissal("Lhasa", "f")
        s.store.version = 7
        s.dictionary.forget()
        assertTrue(s.dictionary.list.value.isEmpty())
        assertTrue(s.store.words.isEmpty() && s.store.pendingAdd.isEmpty())
        assertNull(s.store.dismissals)
        assertEquals(0L, s.store.version)
        s.rules.release()
    }

    @Test
    fun `an answer that arrives after sign-out is not written`() = runTest {
        val s = setup(FakeDictionaryServer(listOf("Lhasa")))
        s.server.duringGet = { s.dictionary.forget() }
        assertFalse(s.dictionary.sync())
        assertTrue(s.dictionary.list.value.isEmpty())
        assertTrue(s.store.words.isEmpty())
        s.rules.release()
    }
}
