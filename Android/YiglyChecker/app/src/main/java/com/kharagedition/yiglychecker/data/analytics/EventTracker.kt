package com.kharagedition.yiglychecker.data.analytics

import com.google.gson.annotations.SerializedName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Instant
import java.util.UUID

/**
 * Where product events go. [track] only queues; it never blocks or throws.
 * Never put user text in [props]: only names, ids, counts, lengths, languages and choices.
 */
interface EventSink {
    fun track(event: String, props: Map<String, Any?> = emptyMap(), screen: String? = null)

    companion object {
        /** Drops everything (tests, the tutorial). */
        val None: EventSink = object : EventSink {
            override fun track(event: String, props: Map<String, Any?>, screen: String?) = Unit
        }
    }
}

/** One event as `POST /v1/events` takes it. */
data class ClientEvent(
    @SerializedName("event") val event: String,
    @SerializedName("ts") val ts: String,
    @SerializedName("eventId") val eventId: String,
    @SerializedName("screen") val screen: String? = null,
    @SerializedName("props") val props: Map<String, Any>? = null
)

/** The body of `POST /v1/events` (docs/design/FEEDBACK-AND-TRACKING.md, 2.1). */
data class EventBatch(
    @SerializedName("platform") val platform: String = PLATFORM,
    @SerializedName("anonId") val anonId: String? = null,
    @SerializedName("sessionId") val sessionId: String? = null,
    @SerializedName("appVersion") val appVersion: String? = null,
    @SerializedName("osVersion") val osVersion: String? = null,
    @SerializedName("deviceModel") val deviceModel: String? = null,
    @SerializedName("locale") val locale: String? = null,
    @SerializedName("events") val events: List<ClientEvent>
) {
    companion object {
        const val PLATFORM = "android"
    }
}

/** What is known about this install, sent with every batch. */
data class DeviceInfo(
    val appVersion: String?,
    val osVersion: String?,
    val deviceModel: String?,
    val locale: () -> String?
)

/**
 * The event queue behind [Analytics]. Pure Kotlin so the batching is unit-tested.
 *
 *  - [track] queues (at most [MAX_QUEUE]; the oldest are dropped first) and flushes once
 *    [FLUSH_AT] events are waiting. [start] also flushes every [FLUSH_EVERY_MS]; the app flushes
 *    when it goes to the background.
 *  - A request carries at most [MAX_BATCH] events of one session. A failed batch is retried once,
 *    then dropped.
 *  - A new session starts after [SESSION_IDLE_MS] without events.
 *
 * [send] posts one batch and says whether the server took it.
 */
class EventTracker(
    private val scope: CoroutineScope,
    private val device: DeviceInfo,
    private val anonId: suspend () -> String?,
    private val send: suspend (EventBatch) -> Boolean,
    private val now: () -> Long = System::currentTimeMillis,
    private val newId: () -> String = { UUID.randomUUID().toString() },
    private val retryDelayMs: Long = 2_000
) : EventSink {

    private data class Queued(val sessionId: String, val event: ClientEvent)

    private val lock = Any()
    private val queue = ArrayDeque<Queued>()
    private var sessionId: String = newId()
    private var lastEventAt: Long = -1
    private val sending = Mutex()
    private var ticker: Job? = null

    /** Events waiting to be sent. */
    val queued: Int get() = synchronized(lock) { queue.size }

    /** The current session id. */
    val currentSessionId: String get() = synchronized(lock) { sessionId }

    override fun track(event: String, props: Map<String, Any?>, screen: String?) {
        val at = now()
        val size = synchronized(lock) {
            if (lastEventAt >= 0 && at - lastEventAt > SESSION_IDLE_MS) sessionId = newId()
            lastEventAt = at
            if (queue.size >= MAX_QUEUE) queue.removeFirst()
            queue.addLast(
                Queued(
                    sessionId,
                    ClientEvent(
                        event = event,
                        ts = Instant.ofEpochMilli(at).toString(),
                        eventId = newId(),
                        screen = screen?.trim()?.take(MAX_SCREEN)?.takeIf { it.isNotEmpty() },
                        props = cleanProps(props)
                    )
                )
            )
            queue.size
        }
        if (size >= FLUSH_AT) flush()
    }

    /** Flushes every [FLUSH_EVERY_MS] until [stop]. */
    fun start() {
        if (ticker?.isActive == true) return
        ticker = scope.launch {
            while (isActive) {
                delay(FLUSH_EVERY_MS)
                flushNow()
            }
        }
    }

    fun stop() {
        ticker?.cancel()
        ticker = null
    }

    /** Sends what is queued, in the background. */
    fun flush() {
        scope.launch { flushNow() }
    }

    /** Sends what is queued, batch by batch. One flush at a time. */
    suspend fun flushNow() {
        sending.withLock {
            while (true) {
                val batch = takeBatch() ?: return
                val body = EventBatch(
                    anonId = runCatching { anonId() }.getOrNull(),
                    sessionId = batch.first,
                    appVersion = device.appVersion,
                    osVersion = device.osVersion,
                    deviceModel = device.deviceModel,
                    locale = device.locale(),
                    events = batch.second
                )
                if (!trySend(body)) {
                    delay(retryDelayMs)
                    trySend(body) // then dropped either way
                }
            }
        }
    }

    private suspend fun trySend(body: EventBatch): Boolean =
        try {
            send(body)
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }

    /** Takes up to [MAX_BATCH] events of the oldest session off the queue. */
    private fun takeBatch(): Pair<String, List<ClientEvent>>? = synchronized(lock) {
        val first = queue.firstOrNull() ?: return null
        val events = mutableListOf<ClientEvent>()
        while (events.size < MAX_BATCH && queue.firstOrNull()?.sessionId == first.sessionId) {
            events += queue.removeFirst().event
        }
        first.sessionId to events
    }

    companion object {
        const val FLUSH_AT = 20
        const val MAX_BATCH = 50
        const val MAX_QUEUE = 500
        const val FLUSH_EVERY_MS = 10_000L
        const val SESSION_IDLE_MS = 30 * 60 * 1000L

        private const val MAX_SCREEN = 60
        private const val MAX_PROPS = 20
        private const val MAX_KEY = 40
        private const val MAX_VALUE = 200

        /** Flat values only, as the server takes them: strings (≤ 200), numbers, booleans. Nulls are left out. */
        fun cleanProps(props: Map<String, Any?>): Map<String, Any>? {
            val out = LinkedHashMap<String, Any>()
            for ((key, value) in props) {
                if (out.size >= MAX_PROPS) break
                val k = key.take(MAX_KEY)
                when (value) {
                    null -> Unit
                    is String -> out[k] = value.take(MAX_VALUE)
                    is Number, is Boolean -> out[k] = value
                    is Enum<*> -> out[k] = value.name.lowercase()
                    else -> out[k] = value.toString().take(MAX_VALUE)
                }
            }
            return out.takeIf { it.isNotEmpty() }
        }
    }
}
