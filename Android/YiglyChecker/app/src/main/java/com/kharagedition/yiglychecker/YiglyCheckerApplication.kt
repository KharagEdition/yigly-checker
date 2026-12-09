package com.kharagedition.yiglychecker

import android.app.Application
import android.content.ComponentCallbacks2
import android.content.Context
import com.kharagedition.yiglychecker.assistant.rules.DeviceRules
import com.kharagedition.yiglychecker.assistant.rules.HarperService
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.data.local.LegacyFirestoreCache
import com.kharagedition.yiglychecker.data.remote.HttpClients
import com.kharagedition.yiglychecker.util.LocaleHelper
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Custom Application class that handles app-wide initialization.
 *
 * Applies user's selected locale at application level to ensure
 * language changes work throughout the app, including in release builds.
 */
@HiltAndroidApp
class YiglyCheckerApplication : Application() {

    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(LocaleHelper.applyLocaleContext(base))
    }

    override fun onCreate() {
        super.onCreate()
        // The English rules' own process (HarperService) needs none of the app's start-up work.
        if (HarperService.isHarperProcess(this)) return
        // Drop pooled API connections when the phone switches network (data/remote/HttpClients.kt).
        HttpClients.watchNetworkChanges(this)
        // Product events for the app and the floating assistant (docs/design/FEEDBACK-AND-TRACKING.md).
        Analytics.init(this)
        // Versions before the backend move kept a Firestore cache on the device; the SDK is gone now.
        LegacyFirestoreCache.delete(this)
        // The personal dictionary: send edits made offline and read the account's list (signed in only).
        PersonalDictionary.shared(this).syncInBackground()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        // The app went to the background, or the system is running low while it is in front (the
        // keyboard and the floating pill live in this process too): free the on-device rules' JS
        // context (about 1.5 MB) and Harper (the English rules, see DeviceRules); the next check loads them again.
        if (shouldFreeRules(level)) releaseRules()
    }

    override fun onLowMemory() {
        super.onLowMemory()
        releaseRules()
    }

    private fun releaseRules() {
        CoroutineScope(Dispatchers.Default).launch {
            TibetanRules.releaseShared()
            DeviceRules.releaseShared()
        }
    }
}

/**
 * [Application.onTrimMemory] levels that free the rules' JS context: background, or low / critical
 * while running. The RUNNING_* levels are deprecated from API 34 (no longer sent there) but still
 * arrive on older phones.
 */
@Suppress("DEPRECATION")
internal fun shouldFreeRules(level: Int): Boolean =
    level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND ||
        level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
        level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL
