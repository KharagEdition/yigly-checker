package com.kharagedition.yiglychecker.utils

import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService

/** True when Yigly is switched on in the phone's Accessibility settings. */
fun isAccessibilityServiceEnabled(context: Context): Boolean {
    val service = "${context.packageName}/${GrammarAccessibilityService::class.java.canonicalName}"
    val enabled = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    )
    return enabled?.contains(service) == true
}

/** Opens the phone's Accessibility settings, where the user turns Yigly on. */
fun openAccessibilitySettings(context: Context) {
    context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

/**
 * A screen of the phone's Accessibility settings: [action] is the settings action, [component]
 * the service whose own page it opens (`package/class`), or null for the list of all services.
 */
data class AccessibilityScreen(val action: String, val component: String?) {
    companion object {
        /** The list of every accessibility service; on every Android version. */
        val LIST = AccessibilityScreen(Settings.ACTION_ACCESSIBILITY_SETTINGS, null)

        /** First Android version whose settings open one service's page from another app (13). */
        const val DETAILS_FROM_SDK = 33

        /**
         * The settings action for one service's page. The phone's Settings app answers it, but the
         * Android SDK does not list it (`Settings.ACTION_ACCESSIBILITY_DETAILS_SETTINGS` is hidden),
         * so a phone may not have it: [open] falls back to [LIST].
         */
        const val ACTION_DETAILS = "android.settings.ACCESSIBILITY_DETAILS_SETTINGS"

        /**
         * Yigly's own page (the on/off switch, one tap away) where the phone has it, else [LIST].
         * Plain Kotlin so the choice is unit-tested.
         */
        fun forYigly(sdk: Int, packageName: String, serviceClass: String): AccessibilityScreen =
            if (sdk >= DETAILS_FROM_SDK) {
                AccessibilityScreen(ACTION_DETAILS, "$packageName/$serviceClass")
            } else {
                LIST
            }

        /**
         * Opens [wanted] with [start]; when the phone has no such screen (some makers' settings
         * apps leave the one-service page out) opens [LIST] instead. Returns the screen opened.
         */
        fun open(wanted: AccessibilityScreen, start: (AccessibilityScreen) -> Unit): AccessibilityScreen =
            try {
                start(wanted)
                wanted
            } catch (e: RuntimeException) {
                // ActivityNotFoundException, or SecurityException where the page is not exported.
                if (wanted == LIST) throw e
                start(LIST)
                LIST
            }
    }
}

/**
 * Opens the page where the Yigly pop-up is turned on or off: Yigly's own Accessibility page on
 * Android 13 and later, the list of services before that or where the phone has no such page.
 */
fun openYiglyAccessibilitySettings(context: Context) {
    val wanted = AccessibilityScreen.forYigly(
        sdk = Build.VERSION.SDK_INT,
        packageName = context.packageName,
        serviceClass = GrammarAccessibilityService::class.java.name
    )
    AccessibilityScreen.open(wanted) { screen ->
        val intent = Intent(screen.action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        screen.component?.let { intent.putExtra(Intent.EXTRA_COMPONENT_NAME, it) }
        context.startActivity(intent)
    }
}
