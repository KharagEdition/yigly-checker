package com.kharagedition.yiglychecker.assistant

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import com.kharagedition.yiglychecker.R

/**
 * The app's own assistant error messages. The repositories keep returning English text (logs and
 * tests read it); the assistant screens show the resource in the app's language instead.
 */
object AssistantErrors {
    /**
     * No answer from Yigly at all (no connection, dropped connection, the app's time limit), after
     * the one silent repeat ([com.kharagedition.yiglychecker.data.remote.AiCallRetry]) failed too.
     */
    const val NETWORK = "Couldn't reach Yigly. Check your connection and try again."
    /** The phone is online, so the problem is on our side: don't tell the user to check their internet. */
    const val SERVER_UNREACHABLE = "Can't reach Yigly right now. Try again in a moment."
    /** The server answered 502/503/504 or an AI_* error, twice: the AI was slow or failing. */
    const val AI_SLOW = "The AI was slow to answer. Please try again."
    const val SIGN_IN = "Sign in to Yigly Checker to use this."
    const val GENERIC = "Something went wrong. Try again."

    /** Older generic texts that may still come out of a repository. */
    private val generic = setOf(GENERIC, "Empty response data", "Empty response body", "Unknown error occurred", "API error occurred")

    /** The resource for one of the app's own messages; null for text the server wrote. */
    @StringRes
    fun resourceFor(message: String?): Int? = when {
        message.isNullOrBlank() -> R.string.a_err_generic
        message == NETWORK -> R.string.a_err_network
        message == SERVER_UNREACHABLE -> R.string.a_err_server
        message == AI_SLOW -> R.string.a_err_ai_slow
        message == SIGN_IN -> R.string.a_err_sign_in
        message in generic -> R.string.a_err_generic
        else -> null
    }

    /** The honorific register the server reports (honorific, standard, casual, mixed) as a resource; null hides it. */
    @StringRes
    fun registerLabel(register: String?): Int? = when (register?.lowercase()) {
        "honorific" -> R.string.a_register_honorific
        "standard" -> R.string.a_register_standard
        "casual" -> R.string.a_register_casual
        "mixed" -> R.string.a_register_mixed
        else -> null
    }
}

/**
 * An assistant error in the app's language. The server's own message is English, so it is shown
 * only when the app is in English; otherwise the generic message in the app's language.
 */
@Composable
fun assistantErrorText(message: String?): String {
    AssistantErrors.resourceFor(message)?.let { return stringResource(it) }
    val english = LocalConfiguration.current.locales[0].language == "en"
    return if (english) message.orEmpty() else stringResource(R.string.a_err_generic)
}
