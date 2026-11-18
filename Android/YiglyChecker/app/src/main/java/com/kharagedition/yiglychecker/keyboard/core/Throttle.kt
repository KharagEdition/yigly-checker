package com.kharagedition.yiglychecker.keyboard.core

/** Lets something happen at most once per [intervalMs] (for example an analytics event). */
class Throttle(private val intervalMs: Long, private val now: () -> Long = System::currentTimeMillis) {
    private var last: Long? = null

    /** True (and remembers the time) when the interval has passed since the last true. */
    fun tryFire(): Boolean {
        val t = now()
        val previous = last
        if (previous != null && t - previous < intervalMs) return false
        last = t
        return true
    }
}
