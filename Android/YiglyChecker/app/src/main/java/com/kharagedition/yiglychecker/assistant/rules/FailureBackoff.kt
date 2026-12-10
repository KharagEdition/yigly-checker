package com.kharagedition.yiglychecker.assistant.rules

/**
 * When to try an engine again after it failed ([RemoteHarper], [TibetanRules]). After [maxFailures]
 * failures in a row it is not tried for a cooldown, then tried once more; each failure after that
 * doubles the cooldown, up to [maxCooldownMillis]. A success starts again from zero.
 *
 * Never a permanent off-switch: on a phone under memory pressure the system can end Harper's process
 * or a QuickJS load can fail a few times in a row, and the rules must come back once it has memory
 * again, without the app or the floating assistant being restarted.
 *
 * Not thread-safe: the owner calls it under its own lock.
 */
class FailureBackoff(
    private val maxFailures: Int = MAX_FAILURES,
    private val baseCooldownMillis: Long = BASE_COOLDOWN_MILLIS,
    private val maxCooldownMillis: Long = MAX_COOLDOWN_MILLIS,
    /** A monotonic clock in ms (not wall time, which the user can move). */
    private val now: () -> Long = { System.nanoTime() / 1_000_000 }
) {
    init {
        require(maxFailures > 0 && baseCooldownMillis > 0 && maxCooldownMillis >= baseCooldownMillis)
    }

    private var failures = 0
    private var cooldownMillis = 0L
    private var until = 0L

    /** False while cooling down: the caller skips the engine and falls back. */
    fun canTry(): Boolean = failures < maxFailures || now() - until >= 0

    fun failed() {
        failures++
        if (failures >= maxFailures) {
            cooldownMillis = if (cooldownMillis == 0L) baseCooldownMillis else minOf(cooldownMillis * 2, maxCooldownMillis)
            until = now() + cooldownMillis
        }
    }

    fun succeeded() {
        failures = 0
        cooldownMillis = 0L
    }

    companion object {
        const val MAX_FAILURES = 3
        const val BASE_COOLDOWN_MILLIS = 60_000L
        const val MAX_COOLDOWN_MILLIS = 10 * 60_000L
    }
}
