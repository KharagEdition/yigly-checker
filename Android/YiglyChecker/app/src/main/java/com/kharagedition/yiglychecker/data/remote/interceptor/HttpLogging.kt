package com.kharagedition.yiglychecker.data.remote.interceptor

import okhttp3.logging.HttpLoggingInterceptor

/**
 * Request logging for the app's OkHttp clients. Bodies carry the user's text and the sign-in tokens,
 * so release builds get no logging interceptor at all (not one R8 is trusted to strip), and debug
 * builds never print the bearer token.
 */
object HttpLogging {
    fun interceptor(
        isDebug: Boolean,
        logger: HttpLoggingInterceptor.Logger = HttpLoggingInterceptor.Logger.DEFAULT
    ): HttpLoggingInterceptor? {
        if (!isDebug) return null
        return HttpLoggingInterceptor(logger).apply {
            level = HttpLoggingInterceptor.Level.BODY
            redactHeader("Authorization")
        }
    }
}
