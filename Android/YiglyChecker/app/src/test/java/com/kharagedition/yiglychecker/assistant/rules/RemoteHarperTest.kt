package com.kharagedition.yiglychecker.assistant.rules

import android.content.ServiceConnection
import android.os.IBinder
import io.mockk.mockk
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Harper in its own process, seen through a fake binding: it recovers after failures (owner report
 * 2026-12-08: the floating assistant over WhatsApp lost its device rules until it was restarted) and
 * never leaks a binding.
 */
class RemoteHarperTest {

    /** HarperService as the system gives it: [answer] is what its lint returns (or throws). */
    private class FakeRules(var answer: (Array<String>, Array<String>?) -> Array<String?>?) : IEnglishRules {
        val himalayanSent = mutableListOf<Boolean>()
        var calls = 0

        override fun lint(inputs: Array<String>, himalayan: Array<String>?, user: Array<String>?): Array<String?>? {
            calls++
            himalayanSent += himalayan != null
            return answer(inputs, himalayan)
        }

        override fun asBinder(): IBinder = throw UnsupportedOperationException()
    }

    private class FakeConnector(val rules: FakeRules) : RemoteHarper.Connector {
        /** Connections bound and not yet unbound. */
        val bound = mutableListOf<ServiceConnection>()
        var binds = 0

        /** False: the process is slow to start, [connect] completes it. */
        var connectAtOnce = true
        private val binder = mockk<IBinder>(relaxed = true)

        @Synchronized
        override fun bind(connection: ServiceConnection): Boolean {
            binds++
            bound += connection
            if (connectAtOnce) connection.onServiceConnected(null, binder)
            return true
        }

        @Synchronized
        override fun unbind(connection: ServiceConnection) {
            bound -= connection
        }

        override fun rules(binder: IBinder): IEnglishRules = rules

        fun connect() = bound.last().onServiceConnected(null, binder)
        fun processDied() = bound.last().onServiceDisconnected(null)
    }

    private var clock = 0L
    private val ok: (Array<String>, Array<String>?) -> Array<String?>? = { inputs, _ -> Array(inputs.size) { "[]" } }
    private val rules = FakeRules(ok)
    private val connector = FakeConnector(rules)

    private fun harper(idleMillis: Long = 60_000, bindTimeoutMillis: Long = 5_000) =
        RemoteHarper(connector, idleMillis, bindTimeoutMillis, FailureBackoff(now = { clock }))

    private suspend fun RemoteHarper.lintOne() = lint(listOf("She go home.")) { WordLists(listOf("Losar"), emptySet()) }

    @Test
    fun `Harper comes back after its process failed three times in a row`() = runBlocking {
        val harper = harper()
        rules.answer = { _, _ -> throw RuntimeException("DeadObjectException: killed for memory") }
        repeat(FailureBackoff.MAX_FAILURES) { assertNull(harper.lintOne()) }
        assertEquals("each failure lets go of the binding", 0, connector.bound.size)

        // The phone has memory again, but the cooldown is not over: skipped, the caller falls back.
        rules.answer = ok
        val callsBefore = rules.calls
        assertNull(harper.lintOne())
        assertEquals(callsBefore, rules.calls)

        clock += FailureBackoff.BASE_COOLDOWN_MILLIS
        assertEquals(listOf("[]"), harper.lintOne())
        assertEquals(listOf("[]"), harper.lintOne())
        harper.release()
        assertEquals(0, connector.bound.size)
    }

    @Test
    fun `a check cancelled while Harper starts keeps its one binding for the next check`() = runBlocking {
        val harper = harper()
        connector.connectAtOnce = false
        // CheckSession cancels the instant check on every keystroke, often while the process starts.
        repeat(3) {
            val job = launch(Dispatchers.Default) { harper.lintOne() }
            while (connector.binds == 0) delay(1)
            delay(20)
            job.cancelAndJoin()
        }
        assertEquals("one bind, not one per keystroke", 1, connector.binds)
        assertEquals("the binding is remembered, not leaked", 1, connector.bound.size)

        val next = async(Dispatchers.Default, start = CoroutineStart.DEFAULT) { harper.lintOne() }
        delay(20)
        connector.connect()
        assertEquals(listOf("[]"), next.await())
        assertEquals(1, connector.binds)
        harper.release()
        assertEquals(0, connector.bound.size)
    }

    @Test
    fun `a binding left by a cancelled check is let go when no check comes`() = runBlocking {
        val harper = harper(idleMillis = 50)
        connector.connectAtOnce = false
        val job = launch(Dispatchers.Default) { harper.lintOne() }
        while (connector.binds == 0) delay(1)
        job.cancelAndJoin()
        var waited = 0
        while (connector.bound.isNotEmpty() && waited < 5_000) {
            delay(10)
            waited += 10
        }
        assertEquals(0, connector.bound.size)
    }

    @Test
    fun `a bind that never connects times out and is let go`() = runBlocking {
        val harper = harper(bindTimeoutMillis = 50)
        connector.connectAtOnce = false
        assertNull(harper.lintOne())
        assertEquals(0, connector.bound.size)
    }

    @Test
    fun `a process the system restarted is used on the same binding, with the word list sent again`() = runBlocking {
        val harper = harper()
        assertEquals(listOf("[]"), harper.lintOne())
        assertEquals(listOf("[]"), harper.lintOne())
        connector.processDied()
        connector.connect()
        assertEquals(listOf("[]"), harper.lintOne())
        assertEquals("no second bind that would keep the first one alive", 1, connector.binds)
        assertEquals(1, connector.bound.size)
        assertEquals(listOf(true, false, true), rules.himalayanSent)
        harper.release()
    }

    @Test
    fun `a success clears the failures`() = runBlocking {
        val harper = harper()
        var fail = true
        rules.answer = { inputs, h -> if (fail) null else ok(inputs, h) }
        repeat(FailureBackoff.MAX_FAILURES - 1) { assertNull(harper.lintOne()) }
        fail = false
        assertEquals(listOf("[]"), harper.lintOne())
        fail = true
        repeat(FailureBackoff.MAX_FAILURES - 1) { assertNull(harper.lintOne()) }
        fail = false
        assertTrue("still tried: the earlier failures were cleared", harper.lintOne() != null)
        harper.release()
    }
}
