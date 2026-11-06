package com.kharagedition.yiglychecker.data.analytics

import android.util.Log

/**
 * Sends every event to all [destinations]. A destination that throws is logged and skipped, so one
 * broken SDK can neither lose events for the others nor crash the app.
 */
class CompositeEventSink(
    private val destinations: List<AnalyticsDestination>,
    private val onFailure: (destination: String, error: Exception) -> Unit = { name, e -> Log.w(TAG, "$name failed", e) }
) : EventSink {

    override fun track(event: String, props: Map<String, Any?>, screen: String?) =
        forEachDestination { it.track(event, props, screen) }

    fun setUserId(userId: String?) = forEachDestination { it.setUserId(userId) }

    fun setAnonymousId(anonId: String) = forEachDestination { it.setAnonymousId(anonId) }

    private inline fun forEachDestination(action: (AnalyticsDestination) -> Unit) {
        for (destination in destinations) {
            try {
                action(destination)
            } catch (e: Exception) {
                onFailure(destination::class.java.simpleName, e)
            }
        }
    }

    private companion object {
        const val TAG = "Analytics"
    }
}
