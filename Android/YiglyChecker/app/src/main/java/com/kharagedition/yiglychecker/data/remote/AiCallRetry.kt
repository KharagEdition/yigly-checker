package com.kharagedition.yiglychecker.data.remote

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import retrofit2.Response
import java.io.IOException
import java.io.InterruptedIOException
import java.util.UUID

/**
 * Sends one AI action (grammar check, rewrite/tone, humanize, translate, reply, assist, custom tone,
 * my assistants, write) and repeats it once, silently, when it failed for a reason a repeat can fix.
 *
 * Why: users saw "Yigly took too long to answer" when a request went into a dead connection or
 * reached a sleeping server and never got an answer. One quiet repeat after about a second fixes
 * most of these; the user just waits a little longer and sees no second spinner.
 *
 * - One `Idempotency-Key` (random UUID v4, never derived from the text) per user action. The repeat
 *   sends the same key and the same body, so the server charges the action once. A new user action,
 *   including the user tapping Try again, calls [send] again and gets a new key.
 * - Each attempt has a whole-attempt time limit of [SHORT_TEXT_LIMIT_MILLIS] when the text is short
 *   ([SHORT_TEXT_CHARS] characters or fewer). Longer text keeps the client's own connect/read/write
 *   limits. The limit is a coroutine timeout: when it fires the OkHttp call is cancelled, which is
 *   what OkHttp's `callTimeout` would do; `callTimeout` itself is fixed per client, not per request.
 * - Repeats on: no HTTP answer at all (no connection, connection dropped, a client time limit; any
 *   [IOException]) and on HTTP 502/503/504 or a 5xx with one of the [AI_SLOW_CODES]. Never on any
 *   4xx (sign-in, quota, validation, too long), never on cancel, never more than once.
 *
 * Returns the last attempt's response or throws its exception; the caller words the failure
 * (see [isAiSlow] for "the AI was slow", everything thrown as [IOException] is the network kind).
 */
class AiCallRetry(
    private val retryDelayMillis: Long = RETRY_DELAY_MILLIS,
    private val newKey: () -> String = { UUID.randomUUID().toString() },
) {

    suspend fun <R> send(textLength: Int, call: suspend (idempotencyKey: String) -> Response<R>): Response<R> {
        val key = newKey()
        val limit = attemptLimitMillis(textLength)
        val first = attempt(limit) { call(key) }
        if (!shouldRepeat(first)) return first.getOrThrow()
        first.getOrNull()?.errorBody()?.close()
        delay(retryDelayMillis)
        return attempt(limit) { call(key) }.getOrThrow()
    }

    private suspend fun <R> attempt(limitMillis: Long?, call: suspend () -> Response<R>): Result<Response<R>> =
        try {
            val response = if (limitMillis == null) call() else withTimeoutOrNull(limitMillis) { call() }
            if (response == null) Result.failure(AttemptTimedOut(limitMillis ?: 0)) else Result.success(response)
        } catch (e: CancellationException) {
            throw e // the user or the screen cancelled: no repeat, no error
        } catch (e: Exception) {
            Result.failure(e)
        }

    private fun shouldRepeat(result: Result<Response<*>>): Boolean =
        result.fold(onSuccess = { isAiSlow(it) }, onFailure = { isNetworkFailure(it) })

    /** The whole-attempt limit was reached before an answer came. A network-kind failure. */
    class AttemptTimedOut(limitMillis: Long) : InterruptedIOException("No answer within $limitMillis ms")

    companion object {
        const val HEADER = "Idempotency-Key"

        /** Text of this many characters or fewer counts as short and gets the shorter limit. */
        const val SHORT_TEXT_CHARS = 500
        const val SHORT_TEXT_LIMIT_MILLIS = 20_000L
        const val RETRY_DELAY_MILLIS = 1_000L

        /** Server error codes that mean the AI was slow or failing (backend utils/ai.error.ts). */
        val AI_SLOW_CODES = setOf("AI_TIMEOUT", "AI_UNAVAILABLE", "AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE")

        private val gatewayStatuses = setOf(502, 503, 504)
        private val errorCode = Regex("\"code\"\\s*:\\s*\"([A-Z_]+)\"")
        private const val PEEK_BYTES = 8_192L

        /** 20 s for short text; null keeps the client's own limits for longer text. */
        fun attemptLimitMillis(textLength: Int): Long? =
            if (textLength <= SHORT_TEXT_CHARS) SHORT_TEXT_LIMIT_MILLIS else null

        /** No HTTP answer: no connection, dropped connection, a client time limit. */
        fun isNetworkFailure(e: Throwable): Boolean = e is IOException

        /**
         * The server (or Heroku's router) says the AI was slow or failing: 502/503/504, or another
         * 5xx carrying one of [AI_SLOW_CODES]. Reads the error body without consuming it.
         */
        fun isAiSlow(response: Response<*>): Boolean {
            if (response.isSuccessful) return false
            val status = response.code()
            if (status in gatewayStatuses) return true
            if (status < 500) return false
            return errorCodeOf(response) in AI_SLOW_CODES
        }

        private fun errorCodeOf(response: Response<*>): String? = try {
            val source = response.errorBody()?.source() ?: return null
            val peek = source.peek()
            peek.request(PEEK_BYTES)
            val text = peek.buffer.readUtf8(minOf(PEEK_BYTES, peek.buffer.size))
            errorCode.find(text)?.groupValues?.get(1)
        } catch (_: IOException) {
            null
        }
    }
}
