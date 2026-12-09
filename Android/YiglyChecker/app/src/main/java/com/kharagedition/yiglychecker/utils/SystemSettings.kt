package com.kharagedition.yiglychecker.utils

import android.content.Context
import android.content.Intent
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
