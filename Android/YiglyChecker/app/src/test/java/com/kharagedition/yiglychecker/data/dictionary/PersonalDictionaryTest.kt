package com.kharagedition.yiglychecker.data.dictionary

import com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine
import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.assistant.settle
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryResponse
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** A fake `/v1/user/dictionary`: set operations on one list, like the backend; counts the calls. */
class FakeDictionaryServer(words: List<String> = emptyList()) : DictionaryRemote {
    val words = words.toMutableList()
    var version = 1L
    var offline = false

    /** The next update is refused as a bad request (400). */
    var refuseNext = false

    /** Runs inside the next GET, before it answers (the user editing while the call is on its way). */
    var duringGet: (suspend () -> Unit)? = null

    val updates = mutableListOf<Pair<List<String>, List<String>>>()
    var gets = 0

    override suspend fun get(): RemoteResult {
        if (offline) return RemoteResult.Failed(retry = true)
        gets++
        duringGet?.let { duringGet = null; it() }
        return RemoteResult.Ok(DictionaryResponse(words = words.toList(), version = version))
    }

    override suspend fun update(add: List<String>, remove: List<String>): RemoteResult {
        if (offline) return RemoteResult.Failed(retry = true)
        if (refuseNext) {
            refuseNext = false
            return RemoteResult.Failed(retry = false)
        }
        updates += add to remove
        words.removeAll(remove.toSet())
        add.filterNot { it in words }.forEach { if (words.size < 1000) words += it }
        version++
        return RemoteResult.Ok(DictionaryResponse(words = words.toList(), version = version))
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
        s.server.words += "Dharamsala"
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
    fun `words are checked by the core module, and the list stops at 1,000`() = runTest {
        val s = setup(signedIn = false)
        assertEquals(AddResult.Rejected("has_space"), s.dictionary.addWord("Dalai Lama"))
        assertEquals(AddResult.Rejected("empty"), s.dictionary.addWord("  "))
        assertEquals(AddResult.Rejected("mixed_script"), s.dictionary.addWord("Samyeབསམ"))
        assertEquals(AddResult.Added("Samye"), s.dictionary.addWord("Samye"))
        assertEquals(AddResult.AlreadyThere("Samye"), s.dictionary.addWord("Samye"))

        val full = setup(signedIn = false, store = MemoryDictionaryStore().apply { words = (1..1000).map { "w$it" } })
        assertEquals(AddResult.Rejected("list_full"), full.dictionary.addWord("Samye"))
        s.rules.release()
        full.rules.release()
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
