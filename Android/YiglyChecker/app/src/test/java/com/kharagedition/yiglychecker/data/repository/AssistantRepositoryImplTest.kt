package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.kharagedition.yiglychecker.assistant.AssistantErrors
import com.kharagedition.yiglychecker.data.remote.AiCallRetry
import com.kharagedition.yiglychecker.data.remote.NetworkStatus
import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.domain.model.ApiResult
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * A failed connect used to always say "Check your internet connection", even on a phone that was
 * online (a debug build pointed at the emulator-only 10.0.2.2 on a real device said exactly that).
 * The wording must follow whether the device is really online. Fakes only: no network, no server.
 */
class AssistantRepositoryImplTest {

    private val api: YiglyCheckerApi = mockk()
    private var online = true
    private val repo = AssistantRepositoryImpl(api, Gson(), NetworkStatus { online }, AiCallRetry(retryDelayMillis = 0))

    private val offlineMessage = AssistantErrors.NETWORK
    private val serverMessage = AssistantErrors.SERVER_UNREACHABLE
    private val timeoutMessage = AssistantErrors.NETWORK

    private suspend fun checkError(): String {
        val result = repo.checkGrammar("hello") as ApiResult.Error
        return result.message
    }

    @Test
    fun `connect failure on an online phone does not blame the internet connection`() = runTest {
        online = true
        coEvery { api.checkGrammar(any(), any()) } throws ConnectException("Network is unreachable")

        val message = checkError()

        assertEquals(serverMessage, message)
        assertFalse(message.contains("internet connection", ignoreCase = true))
    }

    @Test
    fun `connect failure on an offline phone says the phone is offline`() = runTest {
        online = false
        coEvery { api.checkGrammar(any(), any()) } throws ConnectException("Network is unreachable")

        assertEquals(offlineMessage, checkError())
    }

    @Test
    fun `unknown host follows the same rule as a refused connect`() = runTest {
        coEvery { api.checkGrammar(any(), any()) } throws UnknownHostException("no such host")

        online = true
        assertEquals(serverMessage, checkError())

        online = false
        assertEquals(offlineMessage, checkError())
    }

    @Test
    fun `a timeout is the network kind whether or not the phone is online`() = runTest {
        coEvery { api.checkGrammar(any(), any()) } throws SocketTimeoutException("timeout")

        online = true
        assertEquals(timeoutMessage, checkError())

        online = false
        assertEquals(timeoutMessage, checkError())
    }

    @Test
    fun `the streaming Write path words a connect failure the same way`() = runTest {
        coEvery { api.generateContent(any(), any()) } throws ConnectException("Network is unreachable")

        online = true
        assertEquals(
            listOf<SseEvent>(SseEvent.Error(serverMessage)),
            repo.generateContent("write a note", null, 100).toList()
        )

        online = false
        assertEquals(
            listOf<SseEvent>(SseEvent.Error(offlineMessage)),
            repo.generateContent("write a note", null, 100).toList()
        )
    }
}
