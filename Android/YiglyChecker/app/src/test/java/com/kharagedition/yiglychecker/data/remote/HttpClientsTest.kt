package com.kharagedition.yiglychecker.data.remote

import com.google.common.truth.Truth.assertThat
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.ConnectionPool
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.junit.After
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/**
 * Regression tests for "Couldn't rewrite your text — Yigly took too long to answer" (2026-12-08): the
 * request went into a pooled HTTP/2 connection the network had silently dropped, and OkHttp waited
 * the whole read timeout. The shared client settings ping the connection, so a dead one fails fast
 * and the next call opens a fresh one.
 */
class HttpClientsTest {

    private lateinit var server: MockWebServer
    private lateinit var proxy: DroppingProxy

    @Before
    fun setUp() {
        server = MockWebServer()
        server.protocols = listOf(Protocol.H2_PRIOR_KNOWLEDGE)
        server.start()
        proxy = DroppingProxy(server.port)
    }

    @After
    fun tearDown() {
        proxy.close()
        server.close()
    }

    @Test
    fun `shared defaults ping HTTP2 connections and use the shared short keep-alive pool`() {
        val client = OkHttpClient.Builder().yiglyDefaults().build()

        assertThat(client.pingIntervalMillis).isEqualTo(10_000)
        assertThat(client.connectionPool).isSameInstanceAs(HttpClients.connectionPool)
        assertThat(HttpClients.KEEP_ALIVE_SECONDS).isLessThan(5 * 60L) // OkHttp's default is 5 min
        assertThat(client.connectTimeoutMillis).isEqualTo(30_000)
        assertThat(client.readTimeoutMillis).isEqualTo(30_000)
        assertThat(client.writeTimeoutMillis).isEqualTo(30_000)
    }

    @Test
    fun `timeouts can be changed or left at OkHttp defaults while pings stay on`() {
        val analytics = OkHttpClient.Builder().yiglyDefaults(timeoutSeconds = 15).build()
        assertThat(analytics.readTimeoutMillis).isEqualTo(15_000)
        assertThat(analytics.pingIntervalMillis).isEqualTo(10_000)

        val refresh = OkHttpClient.Builder().yiglyDefaults(timeoutSeconds = null).build()
        assertThat(refresh.readTimeoutMillis).isEqualTo(OkHttpClient().readTimeoutMillis)
        assertThat(refresh.pingIntervalMillis).isEqualTo(10_000)
        assertThat(refresh.connectionPool).isSameInstanceAs(HttpClients.connectionPool)
    }

    @Test
    fun `without pings a request on a silently dropped connection waits for the read timeout`() {
        // The bug as it was: no ping, so only the read timeout notices (shortened here to 1 s).
        val client = h2Client(pingMillis = 0, readTimeoutSeconds = 1)
        server.enqueue(MockResponse.Builder().body("first").build())
        assertThat(post(client)).isEqualTo("first")

        proxy.dropExistingConnections()

        try {
            post(client)
            fail("expected the call to time out")
        } catch (e: SocketTimeoutException) {
            // Used to read "Yigly took too long to answer"; now AiCallRetry repeats it once (AiCallRetryTest).
        }
    }

    @Test
    fun `with pings a silently dropped connection fails fast and the next call uses a fresh one`() {
        // The real read timeout (30 s): the dead connection must be found by the ping, not by this.
        val client = h2Client(pingMillis = 200, readTimeoutSeconds = 30)
        server.enqueue(MockResponse.Builder().body("first").build())
        assertThat(post(client)).isEqualTo("first")
        assertThat(proxy.accepted.get()).isEqualTo(1)

        proxy.dropExistingConnections()
        server.enqueue(MockResponse.Builder().body("second").build())
        server.enqueue(MockResponse.Builder().body("third").build())

        val started = System.nanoTime()
        val second = try {
            post(client)
        } catch (e: IOException) {
            assertThat(e).isNotInstanceOf(SocketTimeoutException::class.java)
            null
        }
        val elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
        assertThat(elapsedMs).isLessThan(5_000L)

        // OkHttp 5.4's own connection-failure recovery (on by default, not added here) sends the
        // second call again on a fresh connection, so it succeeds; the dropped bytes never reached
        // the server. If a later OkHttp fails the call instead, it must still fail fast (above), and
        // the next call must work on a fresh connection.
        val third = post(client)
        if (second != null) assertThat(second).isEqualTo("second")
        assertThat(third).isEqualTo(if (second != null) "third" else "second")
        assertThat(proxy.accepted.get()).isEqualTo(2)
    }

    @Test
    fun `network change evicts only when the default network really changes or is lost`() {
        val evictions = AtomicInteger()
        val evictor = NetworkChangeEvictor { evictions.incrementAndGet() }

        evictor.onAvailable("wifi") // reported right after registering
        assertThat(evictions.get()).isEqualTo(0)
        evictor.onAvailable("wifi")
        assertThat(evictions.get()).isEqualTo(0)
        evictor.onAvailable("mobile")
        assertThat(evictions.get()).isEqualTo(1)
        evictor.onLost()
        assertThat(evictions.get()).isEqualTo(2)
        evictor.onAvailable("wifi") // after a loss: nothing left to drop
        assertThat(evictions.get()).isEqualTo(2)
    }

    private fun h2Client(pingMillis: Long, readTimeoutSeconds: Long): OkHttpClient =
        OkHttpClient.Builder()
            .yiglyDefaults(timeoutSeconds = 30, pingIntervalMillis = pingMillis, pool = ConnectionPool())
            .readTimeout(readTimeoutSeconds, TimeUnit.SECONDS)
            .protocols(listOf(Protocol.H2_PRIOR_KNOWLEDGE))
            .build()

    private fun post(client: OkHttpClient): String {
        val request = Request.Builder()
            .url("http://127.0.0.1:${proxy.port}/v1/tone/adjust")
            .post("""{"text":"hi"}""".toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(request).execute().use { return it.body.string() }
    }

    /**
     * A TCP proxy in front of the test server that can "drop" its open connections the way a NAT or
     * a network switch does: the sockets stay open but bytes no longer get through either way.
     * Connections opened afterwards work normally.
     */
    private class DroppingProxy(private val targetPort: Int) : AutoCloseable {
        private val serverSocket = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
        private val pipes = CopyOnWriteArrayList<Pipe>()
        private val sockets = CopyOnWriteArrayList<Socket>()
        val accepted = AtomicInteger()
        val port: Int get() = serverSocket.localPort

        init {
            thread(isDaemon = true, name = "proxy-accept") {
                while (!serverSocket.isClosed) {
                    val client = try {
                        serverSocket.accept()
                    } catch (_: IOException) {
                        break
                    }
                    accepted.incrementAndGet()
                    val upstream = Socket(InetAddress.getLoopbackAddress(), targetPort)
                    sockets += client
                    sockets += upstream
                    val pipe = Pipe()
                    pipes += pipe
                    pump(client.getInputStream(), upstream.getOutputStream(), pipe)
                    pump(upstream.getInputStream(), client.getOutputStream(), pipe)
                }
            }
        }

        fun dropExistingConnections() = pipes.forEach { it.dropped = true }

        private fun pump(input: InputStream, output: OutputStream, pipe: Pipe) {
            thread(isDaemon = true, name = "proxy-pump") {
                val buffer = ByteArray(8192)
                try {
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        if (!pipe.dropped) {
                            output.write(buffer, 0, n)
                            output.flush()
                        }
                    }
                } catch (_: IOException) {
                    // socket closed
                }
            }
        }

        override fun close() {
            serverSocket.close()
            sockets.forEach { runCatching { it.close() } }
        }

        private class Pipe {
            @Volatile var dropped = false
        }
    }
}
