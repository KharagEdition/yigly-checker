package com.kharagedition.yiglychecker.data.analytics.crash

import com.google.firebase.crashlytics.FirebaseCrashlytics

class FirebaseCrashReporter(private val crashlytics: FirebaseCrashlytics) : CrashReporter {

    override fun log(message: String) = crashlytics.log(message)

    // Crashlytics has no "clear": an empty id removes the user.
    override fun setUserId(userId: String?) = crashlytics.setUserId(userId.orEmpty())
}
