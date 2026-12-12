package com.kharagedition.yiglychecker.data.remote

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.util.Log
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/**
 * Connection settings every Yigly API client shares (the app screens, the keyboard and floating
 * assistant, analytics and the token refresh).
 *
 * Why: the backend answers over HTTP/2, so OkHttp sends every request down one pooled connection. When
 * the phone changes network, a NAT forgets the connection or Doze cuts it while idle, that connection
 * is dead but nothing tells OkHttp. Without pings the next request is written into it and the user
 * waits the whole read timeout (30 s; the app then said "Yigly took too long to answer"). With pings OkHttp notices a
 * missing pong within about two intervals, fails that connection and the next call opens a fresh one.
 */
object HttpClients {
    /** How often OkHttp pings an HTTP/2 connection; no pong by the next ping fails the connection. */
    const val PING_INTERVAL_SECONDS = 10L

    /** Idle connections are closed after this long: well below the router's own idle close. */
    const val KEEP_ALIVE_SECONDS = 60L

    const val MAX_IDLE_CONNECTIONS = 5

    /** Connect, read and write timeout of the API clients (unchanged from before). */
    const val API_TIMEOUT_SECONDS = 30L

    /**
     * One pool for every client in the process, so a network change can drop every idle connection
     * at once. Clients with different interceptors or timeouts can share it: those are per call.
     */
    val connectionPool: ConnectionPool = ConnectionPool(MAX_IDLE_CONNECTIONS, KEEP_ALIVE_SECONDS, TimeUnit.SECONDS)

    private const val TAG = "HttpClients"

    @Volatile
    private var watching = false

    /**
     * Drops idle pooled connections whenever the device's default network changes (Wi-Fi to mobile
     * data and back), so the next request does not try a connection that belonged to the old network.
     * Call once from the main process; later calls do nothing.
     */
    fun watchNetworkChanges(context: Context) {
        if (watching) return
        synchronized(this) {
            if (watching) return
            val cm = context.applicationContext.getSystemService(ConnectivityManager::class.java) ?: return
            val evictor = NetworkChangeEvictor { connectionPool.evictAll() }
            try {
                cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) = evictor.onAvailable(network)
                    override fun onLost(network: Network) = evictor.onLost()
                })
                watching = true
            } catch (e: RuntimeException) {
                // SecurityException or too many callbacks: pings still catch dead connections.
                Log.w(TAG, "Network watch not registered", e)
            }
        }
    }
}

/**
 * Decides when a default-network event should drop the idle connections: when the default network
 * is lost, or a different network becomes the default. The first network seen (the callback reports
 * the current default right after registering) and repeats of the same network change nothing.
 */
internal class NetworkChangeEvictor(private val evict: () -> Unit) {
    private var current: Any? = null

    @Synchronized
    fun onAvailable(network: Any) {
        val previous = current
        current = network
        if (previous != null && previous != network) evict()
    }

    @Synchronized
    fun onLost() {
        current = null
        evict()
    }
}

/**
 * The shared settings for a Yigly API client: timeouts, HTTP/2 pings and the shared connection pool.
 * Interceptors and the authenticator stay with the caller.
 *
 * @param timeoutSeconds connect, read and write timeout; null keeps OkHttp's defaults.
 * @param pingIntervalMillis HTTP/2 ping interval (tests pass a short one).
 * @param pool the connection pool (tests pass their own).
 */
fun OkHttpClient.Builder.yiglyDefaults(
    timeoutSeconds: Long? = HttpClients.API_TIMEOUT_SECONDS,
    pingIntervalMillis: Long = TimeUnit.SECONDS.toMillis(HttpClients.PING_INTERVAL_SECONDS),
    pool: ConnectionPool = HttpClients.connectionPool,
): OkHttpClient.Builder = apply {
    if (timeoutSeconds != null) {
        connectTimeout(timeoutSeconds, TimeUnit.SECONDS)
        readTimeout(timeoutSeconds, TimeUnit.SECONDS)
        writeTimeout(timeoutSeconds, TimeUnit.SECONDS)
    }
    pingInterval(pingIntervalMillis, TimeUnit.MILLISECONDS)
    connectionPool(pool)
}
