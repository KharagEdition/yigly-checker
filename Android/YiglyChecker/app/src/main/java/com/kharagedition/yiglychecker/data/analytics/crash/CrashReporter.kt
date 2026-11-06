package com.kharagedition.yiglychecker.data.analytics.crash

/** Crash reporting. Uncaught crashes are captured by the SDK itself; this adds context to them. */
interface CrashReporter {

    /** A breadcrumb shown with the next crash report. Never put user-typed text in it. */
    fun log(message: String)

    /** The signed-in user's opaque backend id, or null after sign-out. */
    fun setUserId(userId: String?)

    object None : CrashReporter {
        override fun log(message: String) = Unit
        override fun setUserId(userId: String?) = Unit
    }
}
