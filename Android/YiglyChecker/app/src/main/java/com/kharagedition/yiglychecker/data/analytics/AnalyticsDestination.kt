package com.kharagedition.yiglychecker.data.analytics

/**
 * One place product events are delivered to (our backend, Firebase, Amplitude, ...).
 *
 * Adding a destination = implementing this interface and registering it in [Analytics.init].
 * Implementations must be cheap and non-blocking; [CompositeEventSink] isolates their failures.
 * Same rule as [EventSink]: never put user-typed text in props.
 */
interface AnalyticsDestination {

    fun track(event: String, props: Map<String, Any?>, screen: String?)

    /** The signed-in user's opaque backend id, or null after sign-out. Never an email or a name. */
    fun setUserId(userId: String?) = Unit

    /** The install's random id, for destinations that keep a device identity of their own. */
    fun setAnonymousId(anonId: String) = Unit
}
