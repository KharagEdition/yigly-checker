package com.kharagedition.yiglychecker.data.analytics

import android.content.Context
import android.os.Build
import android.util.Log
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import com.amplitude.android.Amplitude
import com.amplitude.android.Configuration
import com.amplitude.android.TrackingOptions
import com.google.gson.Gson
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.crashlytics.FirebaseCrashlytics
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.analytics.crash.CrashReporter
import com.kharagedition.yiglychecker.data.analytics.crash.FirebaseCrashReporter
import com.kharagedition.yiglychecker.assistant.FeedbackSession
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.interceptor.AuthInterceptor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.Locale
import java.util.UUID
import java.util.concurrent.TimeUnit

private val Context.analyticsStore: DataStore<Preferences> by preferencesDataStore(name = "analytics")

/**
 * The app's one event tracker (docs/design/FEEDBACK-AND-TRACKING.md, Part 2) and the sender for
 * feedback. Shared by the app and the floating assistant (same process). Started from the
 * Application; until then [track] drops events.
 *
 * Every event fans out to the [AnalyticsDestination]s built in [init]: our backend (`POST /v1/events`
 * with the Bearer token when signed in), Firebase Analytics and Amplitude. Crashes go to Crashlytics.
 * The anonId is a UUID kept in DataStore for good (across sign-in and sign-out); the session changes
 * after 30 idle minutes.
 */
object Analytics : EventSink {

    private const val TAG = "Analytics"
    private val ANON_ID = stringPreferencesKey("anon_id")

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Volatile
    private var sink: CompositeEventSink? = null

    @Volatile
    private var backendTracker: EventTracker? = null

    @Volatile
    private var crashReporter: CrashReporter = CrashReporter.None

    /**
     * The user's analytics consent (`consent.analytics`, off by default). Third parties (Firebase,
     * Amplitude) get events and the user id only while it is on; Crashlytics gets the user id only
     * while it is on. Our backend gets every event and applies consent itself.
     */
    @Volatile
    private var analyticsConsent = false

    @Volatile
    private var userId: String? = null

    private var gated: List<ConsentGatedDestination> = emptyList()
    private var firebase: FirebaseAnalytics? = null
    private var amplitude: Amplitude? = null

    @Volatile
    private var api: YiglyCheckerApi? = null

    private lateinit var appContext: Context

    private val anonMutex = Mutex()

    @Volatile
    private var cachedAnonId: String? = null

    /** The screen in front, sent with events that don't name their own. */
    @Volatile
    var currentScreen: String? = null

    /** Debug builds already end in "-dev", so the dashboard can leave them out. */
    val appVersion: String get() = BuildConfig.VERSION_NAME

    fun init(context: Context) {
        if (sink != null) return
        appContext = context.applicationContext
        analyticsConsent = try {
            AppPreferences(appContext, Gson()).cachedProfile?.consent?.analytics == true
        } catch (e: Exception) {
            false
        }
        val tracker = EventTracker(
            scope = scope,
            device = DeviceInfo(
                appVersion = appVersion,
                osVersion = "Android ${Build.VERSION.RELEASE}",
                deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}".take(60),
                locale = { Locale.getDefault().toLanguageTag().take(15) }
            ),
            anonId = ::anonId,
            send = { batch ->
                val response = api().sendEvents(batch)
                response.body()?.close()
                response.errorBody()?.close()
                response.isSuccessful
            }
        )
        tracker.start()
        backendTracker = tracker
        crashReporter = createCrashReporter()
        sink = CompositeEventSink(createDestinations(tracker)).also { composite ->
            scope.launch { anonId()?.let(composite::setAnonymousId) }
        }

        // cold_start is true for the first foreground of this process.
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            private var started = false
            override fun onStart(owner: LifecycleOwner) {
                track("app_opened", mapOf("cold_start" to !started))
                started = true
            }

            override fun onStop(owner: LifecycleOwner) = flush()
        })
    }

    override fun track(event: String, props: Map<String, Any?>, screen: String?) {
        sink?.track(event, props, screen ?: currentScreen)
    }

    /** Ties events and crashes to the signed-in user's backend id; null after sign-out. */
    fun setUser(userId: String?) {
        this.userId = userId
        sink?.setUserId(userId)
        crashReporter.setUserId(if (analyticsConsent) userId else null)
    }

    /**
     * The user's analytics consent changed (profile loaded, switch flipped, signed out = off). Turns
     * the third-party SDKs on or off and gives them the user id or takes it away.
     */
    fun setAnalyticsConsent(enabled: Boolean) {
        if (enabled == analyticsConsent) return
        analyticsConsent = enabled
        firebase?.setAnalyticsCollectionEnabled(enabled && !BuildConfig.DEBUG)
        amplitude?.configuration?.optOut = !enabled
        gated.forEach { it.consentChanged() }
        crashReporter.setUserId(if (enabled) userId else null)
    }

    /** `screen_viewed` for [screen], coming [from] the previous one. */
    fun screen(screen: String, from: String? = currentScreen) {
        if (screen == currentScreen) return
        currentScreen = screen
        track("screen_viewed", mapOf("from" to from), screen)
    }

    /** `error_shown`: an error message the user saw. [code] is the API's code, the HTTP status, or a name. */
    fun error(code: String?, screen: String? = currentScreen) {
        track("error_shown", mapOf("code" to (code ?: "unknown"), "screen" to screen), screen)
        crashReporter.log("error_shown code=${code ?: "unknown"} screen=$screen")
    }

    fun flush() {
        backendTracker?.flush()
    }

    /**
     * Debug builds send nothing to Firebase (Analytics and Crashlytics), so test runs don't skew the
     * data. Firebase and Amplitude sit behind [ConsentGatedDestination]; neither collects the
     * advertising id, and Amplitude keeps no IP address, city, location or carrier
     * (docs/design/FEEDBACK-AND-TRACKING.md: only the install id and the opaque user id).
     */
    private fun createDestinations(tracker: EventTracker): List<AnalyticsDestination> {
        val consent = { analyticsConsent }
        val thirdParty = buildList {
            val fb = FirebaseAnalytics.getInstance(appContext).apply {
                setAnalyticsCollectionEnabled(analyticsConsent && !BuildConfig.DEBUG)
            }
            firebase = fb
            add(ConsentGatedDestination(FirebaseDestination(fb), consent))
            if (BuildConfig.AMPLITUDE_API_KEY.isNotBlank()) {
                val amp = Amplitude(
                    Configuration(
                        apiKey = BuildConfig.AMPLITUDE_API_KEY,
                        context = appContext,
                        optOut = !analyticsConsent,
                        trackingOptions = TrackingOptions()
                            .disableAdid()
                            .disableAppSetId()
                            .disableIpAddress()
                            .disableCity()
                            .disableLatLng()
                            .disableCarrier()
                    )
                )
                amplitude = amp
                add(ConsentGatedDestination(AmplitudeDestination(amp), consent))
            }
        }
        gated = thirdParty
        return listOf(BackendDestination(tracker)) + thirdParty
    }

    private fun createCrashReporter(): CrashReporter =
        FirebaseCrashReporter(FirebaseCrashlytics.getInstance().apply {
            setCrashlyticsCollectionEnabled(!BuildConfig.DEBUG)
        })

    /** The install's random id, created on first use and kept for good. */
    suspend fun anonId(): String? {
        cachedAnonId?.let { return it }
        if (!::appContext.isInitialized) return null
        return anonMutex.withLock {
            cachedAnonId ?: withContext(Dispatchers.IO) {
                val store = appContext.analyticsStore
                val existing = store.data.first()[ANON_ID]
                existing ?: UUID.randomUUID().toString().also { id -> store.edit { it[ANON_ID] = id } }
            }.also { cachedAnonId = it }
        }
    }

    /** Posts feedback. True when the server stored it (201). Never throws. */
    suspend fun sendFeedback(request: FeedbackRequest): Boolean = withContext(Dispatchers.IO) {
        try {
            val response = api().sendFeedback(request)
            response.body()?.close()
            response.errorBody()?.close()
            if (!response.isSuccessful) Log.w(TAG, "Feedback refused: HTTP ${response.code()}")
            response.isSuccessful
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w(TAG, "Feedback not sent", e)
            false
        }
    }

    /** A small client of its own: no body logging (feedback carries user text), no token refresh. */
    private fun api(): YiglyCheckerApi = api ?: synchronized(this) {
        api ?: Retrofit.Builder()
            .baseUrl(YiglyCheckerApi.BASE_URL)
            .client(
                OkHttpClient.Builder()
                    .addInterceptor(AuthInterceptor(TokenManager(appContext)))
                    .connectTimeout(15, TimeUnit.SECONDS)
                    .readTimeout(15, TimeUnit.SECONDS)
                    .writeTimeout(15, TimeUnit.SECONDS)
                    .build()
            )
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(YiglyCheckerApi::class.java)
            .also { api = it }
    }

    /** Thumbs and the feedback sheet for one screen, sending through this client. */
    fun feedbackSession(scope: CoroutineScope): FeedbackSession =
        FeedbackSession(scope = scope, send = ::sendFeedback, events = this, anonId = ::anonId, appVersion = appVersion)
}
