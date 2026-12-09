package com.kharagedition.yiglychecker.assistant.rules

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The device rules' retry rule: a cooldown after failures in a row, never a permanent off-switch. */
class FailureBackoffTest {

    private var clock = 1_000L
    private val backoff = FailureBackoff(maxFailures = 3, baseCooldownMillis = 60_000, maxCooldownMillis = 600_000, now = { clock })

    @Test
    fun `fewer failures than the limit never stop the engine`() {
        repeat(2) {
            assertTrue(backoff.canTry())
            backoff.failed()
        }
        assertTrue(backoff.canTry())
    }

    @Test
    fun `three failures skip the engine for the cooldown, then it is tried again`() {
        repeat(3) { backoff.failed() }
        assertFalse(backoff.canTry())
        clock += 59_999
        assertFalse(backoff.canTry())
        clock += 1
        assertTrue(backoff.canTry())
    }

    @Test
    fun `each failure after the cooldown doubles it, up to the cap`() {
        repeat(3) { backoff.failed() }
        val cooldowns = mutableListOf<Long>()
        repeat(6) {
            var waited = 0L
            while (!backoff.canTry()) {
                clock += 1_000
                waited += 1_000
            }
            cooldowns += waited
            backoff.failed()
        }
        assertTrue(cooldowns.toString(), cooldowns == listOf(60_000L, 120_000L, 240_000L, 480_000L, 600_000L, 600_000L))
    }

    @Test
    fun `a success starts again from zero`() {
        repeat(3) { backoff.failed() }
        clock += 60_000
        backoff.failed() // cooldown now 120 s
        clock += 120_000
        assertTrue(backoff.canTry())
        backoff.succeeded()
        repeat(2) { backoff.failed() }
        assertTrue("two failures after a success are under the limit", backoff.canTry())
        backoff.failed()
        clock += 60_000
        assertTrue("the cooldown is back to the base", backoff.canTry())
    }
}
