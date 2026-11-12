package com.kharagedition.yiglychecker.data.analytics

/** Our own event pipeline (`POST /v1/events`); the user is identified there by the Bearer token. */
class BackendDestination(private val tracker: EventTracker) : AnalyticsDestination {

    override fun track(event: String, props: Map<String, Any?>, screen: String?) =
        tracker.track(event, props, screen)
}
