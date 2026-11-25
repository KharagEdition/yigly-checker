package com.kharagedition.yiglychecker

import android.app.Application
import android.content.ComponentCallbacks2
import android.content.Context
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.local.LegacyFirestoreCache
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
        // Product events for the app and the floating assistant (docs/design/FEEDBACK-AND-TRACKING.md).
        Analytics.init(this)
        // Versions before the backend move kept a Firestore cache on the device; the SDK is gone now.
        LegacyFirestoreCache.delete(this)
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        // The app went to the background: free the on-device rules' JS context (about 1 MB);
        // the next check loads it again.
        if (level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
            CoroutineScope(Dispatchers.Default).launch { TibetanRules.releaseShared() }
        }
    }
}