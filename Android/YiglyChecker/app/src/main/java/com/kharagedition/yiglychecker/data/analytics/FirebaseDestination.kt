package com.kharagedition.yiglychecker.data.analytics

import android.os.Bundle
import com.google.firebase.analytics.FirebaseAnalytics

/** Firebase Analytics (GA4). */
class FirebaseDestination(private val firebase: FirebaseAnalytics) : AnalyticsDestination {

    override fun track(event: String, props: Map<String, Any?>, screen: String?) {
        val bundle = Bundle()
        for ((key, value) in FirebaseEventMapper.params(props, screen)) {
            when (value) {
                is Long -> bundle.putLong(key, value)
                is Double -> bundle.putDouble(key, value)
                else -> bundle.putString(key, value.toString())
            }
        }
        firebase.logEvent(FirebaseEventMapper.eventName(event), bundle)
    }

    override fun setUserId(userId: String?) = firebase.setUserId(userId)
}
