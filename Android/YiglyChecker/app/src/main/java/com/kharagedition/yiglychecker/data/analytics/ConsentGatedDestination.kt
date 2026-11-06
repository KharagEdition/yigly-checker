package com.kharagedition.yiglychecker.data.analytics

/**
 * A third-party destination (Firebase, Amplitude) that only gets events and the user id while the
 * user has analytics consent on (`consent.analytics` in the profile, off by default). Our own backend
 * gets every event regardless and drops the user id server-side when consent is off
 * (docs/design/FEEDBACK-AND-TRACKING.md); a third party has no such step, so the gate is here.
 *
 * The user id asked for while consent is off is remembered and handed over if consent is turned on.
 */
class ConsentGatedDestination(
    private val delegate: AnalyticsDestination,
    private val allowed: () -> Boolean
) : AnalyticsDestination {

    @Volatile
    private var userId: String? = null

    override fun track(event: String, props: Map<String, Any?>, screen: String?) {
        if (allowed()) delegate.track(event, props, screen)
    }

    override fun setUserId(userId: String?) {
        this.userId = userId
        delegate.setUserId(if (allowed()) userId else null)
    }

    @Volatile
    private var anonId: String? = null

    override fun setAnonymousId(anonId: String) {
        this.anonId = anonId
        if (allowed()) delegate.setAnonymousId(anonId)
    }

    /** Consent changed: give the destination the ids, or take the user id away. */
    fun consentChanged() {
        val on = allowed()
        if (on) anonId?.let(delegate::setAnonymousId)
        delegate.setUserId(if (on) userId else null)
    }
}
