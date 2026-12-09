package com.kharagedition.yiglychecker.data.analytics

import com.google.gson.Gson
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class EventTrackerTest {

    private var clock = 1_800_000_000_000L
    private var ids = 0
    private val sent = mutableListOf<EventBatch>()

    /** [accept] answers each send; true = the server took the batch. */
    private fun TestScope.tracker(accept: () -> Boolean = { true }) = EventTracker(
        scope = backgroundScope,
        device = DeviceInfo("1.30-dev", "Android 15", "Pixel 9", { "bo-IN" }),
        anonId = { "anon-1" },
        send = { batch -> sent += batch; accept() },
        now = { clock },
        newId = { "id-${ids++}" },
        retryDelayMs = 1_000
    )

    @Test
    fun `track only queues until 20 events are waiting`() = runTest {
        val t = tracker()
        repeat(19) { t.track("screen_viewed") }
        runCurrent()
        assertTrue(sent.isEmpty())
        assertEquals(19, t.queued)

        t.track("screen_viewed")
        runCurrent()
        assertEquals(1, sent.size)
        assertEquals(20, sent[0].events.size)
        assertEquals(0, t.queued)
    }

    @Test
    fun `the batch carries the install, session and device`() = runTest {
        val t = tracker()
        t.track("check_requested", mapOf("trigger" to "button", "text_chars" to 42), screen = "editor")
        t.flushNow()

        val batch = sent.single()
        assertEquals("android", batch.platform)
        assertEquals("anon-1", batch.anonId)
        assertEquals(t.currentSessionId, batch.sessionId)
        assertEquals("1.30-dev", batch.appVersion)
        assertEquals("Android 15", batch.osVersion)
        assertEquals("Pixel 9", batch.deviceModel)
        assertEquals("bo-IN", batch.locale)
        val e = batch.events.single()
        assertEquals("check_requested", e.event)
        assertEquals("editor", e.screen)
        assertEquals(mapOf("trigger" to "button", "text_chars" to 42), e.props)
        assertTrue(e.eventId.isNotBlank())
        assertEquals("2027-01-15T08:00:00Z", e.ts)
    }

    @Test
    fun `a flush sends at most 50 events per request`() = runTest {
        val t = tracker()
        // The auto-flushes launched at 20 haven't run yet: one flush finds all 120 queued.
        repeat(120) { t.track("suggestion_shown") }
        t.flushNow()
        runCurrent()
        assertEquals(listOf(50, 50, 20), sent.map { it.events.size })
        assertEquals(120, sent.flatMap { it.events }.map { it.eventId }.toSet().size)
    }

    @Test
    fun `the queue keeps the newest 500 events`() = runTest {
        val t = tracker(accept = { false })
        // Fill without running any flush.
        repeat(600) { t.track("e$it") }
        assertEquals(EventTracker.MAX_QUEUE, t.queued)
    }

    @Test
    fun `a failed batch is retried once, then dropped`() = runTest {
        var calls = 0
        val t = tracker(accept = { calls++; false })
        t.track("app_opened")
        t.flush()
        runCurrent()
        assertEquals(1, calls)
        advanceTimeBy(1_001)
        runCurrent()
        assertEquals(2, calls)
        assertEquals(sent[0], sent[1]) // the same events, so the server can de-duplicate by eventId
        advanceTimeBy(60_000)
        runCurrent()
        assertEquals(2, calls)
        assertEquals(0, t.queued)
    }

    @Test
    fun `a retry that succeeds sends nothing more`() = runTest {
        var calls = 0
        val t = tracker(accept = { calls++ > 0 })
        t.track("app_opened")
        t.flush()
        advanceTimeBy(5_000)
        runCurrent()
        assertEquals(2, calls)
    }

    @Test
    fun `start flushes every 10 seconds`() = runTest {
        val t = tracker()
        t.start()
        t.track("app_opened")
        advanceTimeBy(9_000)
        runCurrent()
        assertTrue(sent.isEmpty())
        advanceTimeBy(1_001)
        runCurrent()
        assertEquals(1, sent.size)
        t.stop()
    }

    @Test
    fun `a new session starts after 30 idle minutes, and batches don't mix sessions`() = runTest {
        val t = tracker()
        t.track("a")
        val first = t.currentSessionId
        clock += EventTracker.SESSION_IDLE_MS - 1
        t.track("b")
        assertEquals(first, t.currentSessionId)
        clock += EventTracker.SESSION_IDLE_MS + 1
        t.track("c")
        val second = t.currentSessionId
        assertNotEquals(first, second)

        t.flushNow()
        assertEquals(2, sent.size)
        assertEquals(first, sent[0].sessionId)
        assertEquals(listOf("a", "b"), sent[0].events.map { it.event })
        assertEquals(second, sent[1].sessionId)
        assertEquals(listOf("c"), sent[1].events.map { it.event })
    }

    @Test
    fun `a send that throws counts as failed and never reaches the caller`() = runTest {
        var calls = 0
        val t = EventTracker(
            scope = backgroundScope,
            device = DeviceInfo(null, null, null, { null }),
            anonId = { throw IllegalStateException("no store") },
            send = { calls++; throw java.io.IOException("offline") },
            retryDelayMs = 10
        )
        t.track("app_opened")
        t.flushNow()
        assertEquals(2, calls)
        assertEquals(0, t.queued)
    }

    @Test
    fun `props are flat, short and without nulls`() {
        val long = "x".repeat(300)
        val props = EventTracker.cleanProps(
            mapOf("ok" to "yes", "n" to 3, "b" to true, "gone" to null, "long" to long, "k".repeat(50) to 1)
        )!!
        assertEquals("yes", props["ok"])
        assertEquals(3, props["n"])
        assertEquals(true, props["b"])
        assertFalse("gone" in props)
        assertEquals(200, (props["long"] as String).length)
        assertTrue("k".repeat(40) in props)
        assertNull(EventTracker.cleanProps(mapOf("only" to null)))
        assertEquals(20, EventTracker.cleanProps((1..30).associate { "p$it" to it })!!.size)
    }

    @Test
    fun `the JSON matches the server's schema`() {
        val json = Gson().toJson(
            EventBatch(anonId = "a", sessionId = "s", events = listOf(ClientEvent("app_opened", "2026-11-02T10:00:00Z", "e", null, null)))
        )
        assertEquals(
            """{"platform":"android","anonId":"a","sessionId":"s","events":[{"event":"app_opened","ts":"2026-11-02T10:00:00Z","eventId":"e"}]}""",
            json
        )
    }
}
