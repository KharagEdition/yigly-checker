package com.kharagedition.yiglychecker.data.remote.interceptor

import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.Response
import java.util.UUID

/**
 * Gives every AI call its own `X-Request-ID` (a UUID v4). The server uses it as the request's id and
 * records which model answered, so feedback sent later with that id joins up with the right model
 * (docs/design/FEEDBACK-AND-TRACKING.md, 1.5). The repository reads it back from the sent request.
 */
class RequestIdInterceptor(private val newId: () -> String = { UUID.randomUUID().toString() }) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (!isAiCall(request) || request.header(HEADER) != null) return chain.proceed(request)
        return chain.proceed(request.newBuilder().header(HEADER, newId()).build())
    }

    companion object {
        const val HEADER = "X-Request-ID"

        /** Paths of the AI endpoints, relative to `/v1/`. */
        private val AI_PATHS = listOf("grammar/", "tone/", "humanize", "translation/", "content/")

        fun isAiCall(request: Request): Boolean {
            val path = request.url.encodedPath.substringAfter("/v1/", missingDelimiterValue = request.url.encodedPath.trimStart('/'))
            return AI_PATHS.any { path.startsWith(it) }
        }
    }
}
