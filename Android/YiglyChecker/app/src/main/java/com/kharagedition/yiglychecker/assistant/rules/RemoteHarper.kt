package com.kharagedition.yiglychecker.assistant.rules

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Harper in its own process ([HarperService]), seen from the app, the keyboard and the floating
 * assistant. Binds on first use and unbinds after [idleMillis] without a check, or on [release]
 * (low memory), which ends that process and frees Harper's memory.
 *
 * A failed bind, a dead process or a failed lint gives null (the caller falls back) and lets go of
 * the binding, so the next check starts a fresh process. After [FailureBackoff.MAX_FAILURES] failures
 * in a row Harper is skipped for a cooldown ([backoff]) and then tried again: on a phone short of
 * memory the system may end Harper's process several times, and the English rules must come back
 * once it has the memory, without the app or the floating assistant being restarted.
 */
class RemoteHarper internal constructor(
    private val connector: Connector,
    private val idleMillis: Long,
    private val bindTimeoutMillis: Long,
    /** When to try again after failures (used under [mutex]). */
    private val backoff: FailureBackoff
) : EnglishLinter {

    constructor(context: Context, idleMillis: Long = IDLE_MILLIS) :
        this(ServiceConnector(context.applicationContext), idleMillis, BIND_TIMEOUT_MILLIS, FailureBackoff())

    /** How [HarperService] is reached: the app's [Context]; a fake in the unit tests. */
    internal interface Connector {
        fun bind(connection: ServiceConnection): Boolean
        fun unbind(connection: ServiceConnection)
        fun rules(binder: IBinder): IEnglishRules
    }

    private class ServiceConnector(private val app: Context) : Connector {
        override fun bind(connection: ServiceConnection): Boolean =
            app.bindService(Intent(app, HarperService::class.java), connection, Context.BIND_AUTO_CREATE)

        override fun unbind(connection: ServiceConnection) = app.unbindService(connection)

        override fun rules(binder: IBinder): IEnglishRules = IEnglishRules.Stub.asInterface(binder)
    }

    /**
     * One bind of [HarperService]. While it is bound the system starts the process again if it dies,
     * and calls [onServiceConnected] again on this same binding: it is kept and waited on, never
     * replaced by a second bind (which would keep the first one, and the process, alive for good).
     */
    private inner class Binding : ServiceConnection {
        val remote = MutableStateFlow<IEnglishRules?>(null)

        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            remote.value = binder?.let { connector.rules(it) }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            // The process died (killed for memory); a new one has no word list yet.
            remote.value = null
            sentHimalayan = false
        }
    }

    private val mutex = Mutex()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var binding: Binding? = null

    @Volatile
    private var sentHimalayan = false
    private var idleJob: Job? = null

    override suspend fun lint(inputs: List<String>, words: suspend () -> WordLists): List<String?>? = mutex.withLock {
        if (!backoff.canTry()) return@withLock null
        val remote = remoteLocked() ?: return@withLock failedLocked()
        val lists = words()
        val answer = withContext(Dispatchers.IO) {
            runCatching {
                remote.lint(inputs.toTypedArray(), if (sentHimalayan) null else lists.himalayan.toTypedArray(), lists.user.toTypedArray())
            }.getOrNull()
        }
        if (answer == null || answer.size != inputs.size) return@withLock failedLocked()
        sentHimalayan = true
        backoff.succeeded()
        scheduleIdleRelease()
        answer.toList()
    }

    override suspend fun release() = mutex.withLock { unbindLocked() }

    /**
     * Harper failed, did not start in time, or its process died: let go of the binding (which ends a
     * process that is still there, and Harper's own load failures with it), so the next try starts fresh.
     */
    private fun failedLocked(): List<String?>? {
        unbindLocked()
        backoff.failed()
        return null
    }

    /** The connected service, binding first if needed; null if the bind failed or timed out. */
    private suspend fun remoteLocked(): IEnglishRules? {
        val current = binding ?: bindLocked() ?: return null
        current.remote.value?.let { return it }
        return try {
            withTimeoutOrNull(bindTimeoutMillis) { current.remote.filterNotNull().first() }
        } catch (e: CancellationException) {
            // The check was cancelled (the user typed on) while the process starts: the binding stays
            // for the next check, so it is neither leaked nor started again on every keystroke, and
            // is let go after [idleMillis] if no check comes.
            scheduleIdleRelease()
            throw e
        }
    }

    private fun bindLocked(): Binding? {
        val next = Binding()
        val bound = runCatching { connector.bind(next) }.getOrDefault(false)
        if (!bound) {
            runCatching { connector.unbind(next) }
            return null
        }
        binding = next
        sentHimalayan = false
        return next
    }

    private fun unbindLocked() {
        idleJob?.cancel()
        binding?.let { runCatching { connector.unbind(it) } }
        binding = null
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
    }
}
