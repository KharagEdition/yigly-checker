package com.kharagedition.yiglychecker.data.analytics

import com.amplitude.android.Amplitude

/** Amplitude. Registered only when an API key is configured (see `AMPLITUDE_API_KEY` in build.gradle.kts). */
class AmplitudeDestination(private val amplitude: Amplitude) : AnalyticsDestination {

    override fun track(event: String, props: Map<String, Any?>, screen: String?) {
        val properties = EventTracker.cleanProps(props).orEmpty() + listOfNotNull(screen?.let { "screen" to it })
        amplitude.track(event, properties)
    }

    override fun setUserId(userId: String?) {
        amplitude.setUserId(userId)
    }

    override fun setAnonymousId(anonId: String) {
        amplitude.setDeviceId(anonId)
    }
}
