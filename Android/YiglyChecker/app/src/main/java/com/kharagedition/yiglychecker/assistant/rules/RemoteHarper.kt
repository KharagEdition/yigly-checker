package com.kharagedition.yiglychecker.assistant.rules

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Harper in its own process ([HarperService]), seen from the app, the keyboard and the floating
 * assistant. Binds on first use and unbinds after [idleMillis] without a check, or on [release]
 * (low memory), which ends that process and frees Harper's memory. A failed bind or a dead process
 * gives null (the caller falls back), and the next check binds again, at most [MAX_FAILURES] times
 * in a row.
 */
class RemoteHarper(
    context: Context,
    private val idleMillis: Long = IDLE_MILLIS
) : EnglishLinter {
    private val app = context.applicationContext
    private val mutex = Mutex()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var service: IEnglishRules? = null
    private var connection: ServiceConnection? = null
    private var sentHimalayan = false
    private var failures = 0
    private var idleJob: Job? = null

    override suspend fun lint(inputs: List<String>, words: suspend () -> WordLists): List<String?>? = mutex.withLock {
        if (failures >= MAX_FAILURES) return@withLock null
        val remote = service ?: bindLocked() ?: return@withLock failed()
        val lists = words()
        val answer = withContext(Dispatchers.IO) {
            runCatching {
                remote.lint(inputs.toTypedArray(), if (sentHimalayan) null else lists.himalayan.toTypedArray(), lists.user.toTypedArray())
            }.getOrNull()
        }
        if (answer == null || answer.size != inputs.size) {
            // Harper failed, or the process lost the word list (it was restarted): send it again next time.
            sentHimalayan = false
            return@withLock failed()
        }
        sentHimalayan = true
        failures = 0
        scheduleIdleRelease()
        answer.toList()
    }

    override suspend fun release() = mutex.withLock { unbindLocked() }

    private fun failed(): List<String?>? {
        failures++
        return null
    }

    private suspend fun bindLocked(): IEnglishRules? {
        val connected = CompletableDeferred<IEnglishRules>()
        val conn = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
                binder?.let { connected.complete(IEnglishRules.Stub.asInterface(it)) }
            }

            override fun onServiceDisconnected(name: ComponentName?) {
                // The process died (killed for memory): forget it; the next check binds again.
                service = null
                sentHimalayan = false
            }
        }
        val bound = runCatching { app.bindService(Intent(app, HarperService::class.java), conn, Context.BIND_AUTO_CREATE) }.getOrDefault(false)
        if (!bound) {
            runCatching { app.unbindService(conn) }
            return null
        }
        val remote = withTimeoutOrNull(BIND_TIMEOUT_MILLIS) { connected.await() }
        if (remote == null) {
            runCatching { app.unbindService(conn) }
            return null
        }
        connection = conn
        service = remote
        sentHimalayan = false
        return remote
    }

    private fun unbindLocked() {
        idleJob?.cancel()
        connection?.let { runCatching { app.unbindService(it) } }
        connection = null
        service = null
        sentHimalayan = false
    }

    private fun scheduleIdleRelease() {
        idleJob?.cancel()
        idleJob = scope.launch {
            delay(idleMillis)
            mutex.withLock { unbindLocked() }
        }
    }

    companion object {
        /** No check for this long: Harper's process is ended (it costs about 1-3 s to start again). */
        const val IDLE_MILLIS = 3 * 60_000L
        const val BIND_TIMEOUT_MILLIS = 10_000L
        const val MAX_FAILURES = 3
    }
}
