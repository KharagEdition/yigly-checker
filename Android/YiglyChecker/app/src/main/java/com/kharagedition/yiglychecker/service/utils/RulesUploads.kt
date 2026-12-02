package com.kharagedition.yiglychecker.service.utils

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.assistant.RulesUpload
import com.kharagedition.yiglychecker.assistant.RulesUploader
import com.kharagedition.yiglychecker.data.local.TokenManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * The process's one [RulesUploader]: the in-app editor, the floating pill and the keyboard share it
 * (each field under its own random id). It posts with the same signed-in API client as the grammar
 * checks ([RepositoryFactory.api]: bearer token, refresh on 401). Signed out or offline at the moment
 * of sending, the text is dropped; nothing is queued, retried or scheduled with WorkManager.
 */
object RulesUploads {

    @Volatile
    private var shared: RulesUploader? = null

    private val JSON = "application/json; charset=utf-8".toMediaType()

    fun shared(context: Context): RulesUploader {
        shared?.let { return it }
        val app = context.applicationContext
        return synchronized(this) {
            shared ?: create(app).also { shared = it }
        }
    }

    private fun create(app: Context): RulesUploader {
        val tokens = TokenManager(app)
        return RulesUploader(
            // Outlives any one screen or field: the idle timer of a closed editor still fires.
            scope = CoroutineScope(SupervisorJob() + Dispatchers.IO),
            send = { batch ->
                val body = RulesUpload.toJson(batch).toString().toRequestBody(JSON)
                val response = RepositoryFactory.api(app).sendRulesResults(body)
                // The answer is not needed; a refusal is dropped like a network error (no retry).
                response.body()?.close()
                response.errorBody()?.close()
            },
            isOnline = { isOnline(app) },
            isSignedIn = { runCatching { tokens.hasValidToken() }.getOrDefault(false) },
            appVersion = BuildConfig.VERSION_NAME
        )
    }

    /** A network that reaches the internet right now (validated by the system). */
    fun isOnline(context: Context): Boolean = try {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val caps = cm?.activeNetwork?.let { cm.getNetworkCapabilities(it) }
        caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } catch (_: SecurityException) {
        false
    }
}
