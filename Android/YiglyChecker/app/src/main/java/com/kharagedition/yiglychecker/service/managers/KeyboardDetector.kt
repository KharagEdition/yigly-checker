package com.kharagedition.yiglychecker.service.managers

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.util.Log
import android.view.accessibility.AccessibilityWindowInfo
import com.kharagedition.yiglychecker.service.utils.ServiceConstants
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Detects keyboard visibility changes using accessibility windows
 */
class KeyboardDetector(
    private val service: AccessibilityService,
    private val onKeyboardShown: () -> Unit,
    private val onKeyboardHidden: () -> Unit,
    /** After every check (the keyboard may have changed height). */
    private val onChecked: () -> Unit = {}
) {

    private var isKeyboardVisible = false

    /** Top edge of the keyboard window on screen, from the last check that found it shown. */
    var keyboardTop: Int? = null
        private set
    private var keyboardCheckJob: Job? = null
    private val scope = CoroutineScope(Dispatchers.Main + Job())

    /**
     * Check if keyboard is currently visible
     */
    fun isVisible(): Boolean = isKeyboardVisible

    /**
     * Schedule a keyboard visibility check with delays for reliability
     */
    fun scheduleCheck() {
        keyboardCheckJob?.cancel()
        keyboardCheckJob = scope.launch {
            // Multiple checks for reliability
            delay(ServiceConstants.KEYBOARD_CHECK_DELAY)
            checkKeyboardVisibility()

            delay(ServiceConstants.KEYBOARD_RECHECK_DELAY)
            checkKeyboardVisibility()

            delay(ServiceConstants.KEYBOARD_RECHECK_DELAY)
            checkKeyboardVisibility()
        }
    }

    /**
     * Check if keyboard should be hidden (delayed check)
     */
    fun checkIfShouldHide() {
        scope.launch {
            delay(ServiceConstants.KEYBOARD_HIDE_CHECK_DELAY)
            if (!isCurrentlyVisible() && isKeyboardVisible) {
                isKeyboardVisible = false
                onKeyboardHidden()
            }
        }
    }

    /**
     * Check keyboard visibility and trigger callbacks if state changed
     */
    private fun checkKeyboardVisibility() {
        try {
            val wasKeyboardVisible = isKeyboardVisible
            isKeyboardVisible = isCurrentlyVisible()
            onChecked()

            Log.d(
                ServiceConstants.TAG,
                "⌨️ Keyboard visibility: $isKeyboardVisible (was: $wasKeyboardVisible)"
            )

            when {
                isKeyboardVisible && !wasKeyboardVisible -> onKeyboardShown()
                !isKeyboardVisible && wasKeyboardVisible -> onKeyboardHidden()
            }
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error checking keyboard visibility", e)
        }
    }

    /**
     * Detect if keyboard is currently visible by checking IME window
     */
    fun isCurrentlyVisible(): Boolean {
        return try {
            val windows = service.windows
            if (windows != null) {
                for (window in windows) {
                    if (window.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD) {
                        val bounds = Rect()
                        window.getBoundsInScreen(bounds)
                        val heightDp = bounds.height() / service.resources.displayMetrics.density
                        val isVisible = heightDp > ServiceConstants.KEYBOARD_HEIGHT_THRESHOLD_DP
                        // Only a keyboard docked at the bottom: a floating or one-handed keyboard's
                        // window can cover most of the screen.
                        val screen = service.resources.displayMetrics.heightPixels
                        val docked = bounds.bottom >= screen * 0.9 && bounds.height() < screen * 0.6
                        keyboardTop = if (isVisible && docked) bounds.top else null

                        Log.d(
                            ServiceConstants.TAG,
                            "⌨️ IME window height: ${heightDp}dp, visible: $isVisible"
                        )
                        return isVisible
                    }
                }
            }

            Log.d(ServiceConstants.TAG, "⌨️ No IME window found - keyboard hidden")
            keyboardTop = null
            false
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error in isCurrentlyVisible", e)
            false
        }
    }

    /**
     * Clean up resources
     */
    fun cleanup() {
        keyboardCheckJob?.cancel()
        isKeyboardVisible = false
        Log.d(ServiceConstants.TAG, "🧹 KeyboardDetector cleaned up")
    }
}