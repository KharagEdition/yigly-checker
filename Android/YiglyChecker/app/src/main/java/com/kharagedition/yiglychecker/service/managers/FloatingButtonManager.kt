package com.kharagedition.yiglychecker.service.managers

import android.content.Context
import android.content.SharedPreferences
import android.graphics.PixelFormat
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import androidx.compose.ui.platform.ComposeView
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.kharagedition.yiglychecker.presentation.assistant.FloatingAssistantButton
import com.kharagedition.yiglychecker.service.utils.ButtonDefaults
import com.kharagedition.yiglychecker.service.utils.PreferenceKeys
import com.kharagedition.yiglychecker.service.utils.ServiceConstants
import com.kharagedition.yiglychecker.ui.theme.YiglyCheckerTheme
import com.kharagedition.yiglychecker.utils.withAppLocale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Manages the floating assistant button overlay
 */
class FloatingButtonManager(
    private val context: Context,
    private val windowManager: WindowManager,
    private val lifecycleOwner: LifecycleOwner,
    private val prefs: SharedPreferences,
    private val onButtonClicked: () -> Unit
) {

    private var floatingButtonView: View? = null
    private var buttonParams: WindowManager.LayoutParams? = null
    private val scope = CoroutineScope(Dispatchers.Main + Job())

    // Drag state
    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f
    private var isDragging = false

    /**
     * Show the floating button
     */
    fun show() {
        if (floatingButtonView != null) {
            Log.d(ServiceConstants.TAG, "🎈 Button already visible")
            return
        }

        try {
            val metrics = context.resources.displayMetrics
            val screenWidth = metrics.widthPixels
            val screenHeight = metrics.heightPixels

            // Calculate default Y position above keyboard
            val keyboardHeightPx =
                (ButtonDefaults.DEFAULT_KEYBOARD_HEIGHT_DP * metrics.density).toInt()
            val paddingPx = (ButtonDefaults.PADDING_FROM_KEYBOARD_DP * metrics.density).toInt()
            val buttonSizePx = ButtonDefaults.WIDTH_PX // Already in pixels!

            // Default position: just above keyboard with padding
            val defaultY = screenHeight - keyboardHeightPx - buttonSizePx - paddingPx

            Log.d(
                ServiceConstants.TAG,
                "📐 Screen: ${screenWidth}x${screenHeight}, Keyboard: ${keyboardHeightPx}px, Default Y: $defaultY"
            )

            // Load saved position (or use calculated default)
            val savedY = prefs.getInt(
                PreferenceKeys.BUTTON_Y,
                defaultY
            )
            val savedSide = prefs.getString(
                PreferenceKeys.BUTTON_SIDE,
                ButtonDefaults.SIDE_RIGHT
            ) ?: ButtonDefaults.SIDE_RIGHT

            Log.d(ServiceConstants.TAG, "💾 Saved position: Y=$savedY, Side=$savedSide")

            // Calculate X position based on saved side
            val xPos = if (savedSide == ButtonDefaults.SIDE_LEFT) {
                ButtonDefaults.MARGIN_PX
            } else {
                screenWidth - buttonSizePx - ButtonDefaults.MARGIN_PX
            }

            // Create layout params
            buttonParams = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = xPos
                y = savedY
            }

            initialX = buttonParams!!.x
            initialY = buttonParams!!.y

            // Get context with the app's selected locale
            val localizedContext = context.withAppLocale()

            // Create ComposeView
            floatingButtonView = ComposeView(localizedContext).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is androidx.lifecycle.ViewModelStoreOwner) {
                    setViewTreeViewModelStoreOwner(lifecycleOwner)
                }
                if (lifecycleOwner is androidx.savedstate.SavedStateRegistryOwner) {
                    setViewTreeSavedStateRegistryOwner(lifecycleOwner)
                }

                setContent {
                    YiglyCheckerTheme {
                        FloatingAssistantButton()
                    }
                }

                setOnTouchListener { _, event -> handleTouchEvent(event) }
            }

            windowManager.addView(floatingButtonView, buttonParams)
            Log.d(
                ServiceConstants.TAG,
                "🎈  Floating button shown at position: x=$xPos, y=$savedY, side=$savedSide"
            )
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error showing floating button", e)
        }
    }

    /**
     * Hide the floating button
     */
    fun hide() {
        floatingButtonView?.let {
            try {
                windowManager.removeView(it)
                floatingButtonView = null
                Log.d(ServiceConstants.TAG, "🎈 ❌ Floating button hidden")
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "❌ Error hiding button", e)
            }
        }
    }

    /**
     * Handle touch events for drag and click
     */
    private fun handleTouchEvent(event: MotionEvent): Boolean {
        return when (event.action) {
            MotionEvent.ACTION_DOWN -> {
                initialX = buttonParams!!.x
                initialY = buttonParams!!.y
                initialTouchX = event.rawX
                initialTouchY = event.rawY
                isDragging = false
                true
            }

            MotionEvent.ACTION_MOVE -> {
                val deltaX = event.rawX - initialTouchX
                val deltaY = event.rawY - initialTouchY

                if (Math.abs(deltaX) > ServiceConstants.DRAG_THRESHOLD ||
                    Math.abs(deltaY) > ServiceConstants.DRAG_THRESHOLD
                ) {
                    isDragging = true
                    buttonParams?.let { params ->
                        params.x = (initialX + deltaX).toInt()
                        params.y = (initialY + deltaY).toInt()
                        windowManager.updateViewLayout(floatingButtonView, params)
                    }
                }
                true
            }

            MotionEvent.ACTION_UP -> {
                if (isDragging) {
                    snapToNearestSide()
                } else {
                    Log.d(ServiceConstants.TAG, "🔘 Button clicked - Opening bottom sheet")
                    onButtonClicked()
                }
                isDragging = false
                true
            }

            else -> false
        }
    }

    private val Int.dpToPx: Int
        get() = (this * context.resources.displayMetrics.density).toInt()

    /**
     * Animate button to nearest screen edge
     */
    private fun snapToNearestSide() {
        try {
            val metrics = context.resources.displayMetrics
            val screenWidth = metrics.widthPixels
            val screenHeight = metrics.heightPixels

            buttonParams?.let { params ->
                val buttonCenterX = params.x + 30.dpToPx
                val isLeftCloser = buttonCenterX < screenWidth / 2
                val targetX = if (isLeftCloser) {
                    ButtonDefaults.MARGIN_PX
                } else {
                    screenWidth - ButtonDefaults.WIDTH_PX
                }
                val targetY = params.y.coerceIn(0, screenHeight - ButtonDefaults.WIDTH_PX)

                scope.launch {
                    animateToPosition(params, targetX, targetY)
                    savePosition(
                        targetY, if (isLeftCloser) {
                            ButtonDefaults.SIDE_LEFT
                        } else {
                            ButtonDefaults.SIDE_RIGHT
                        }
                    )
                }
            }
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error snapping to side", e)
        }
    }

    /**
     * Animate button from current position to target
     */
    private suspend fun animateToPosition(
        params: WindowManager.LayoutParams,
        targetX: Int,
        targetY: Int
    ) {
        val startX = params.x
        val startY = params.y
        val steps = ServiceConstants.SNAP_ANIMATION_STEPS

        for (i in 1..steps) {
            val progress = i.toFloat() / steps
            val currentX = startX + ((targetX - startX) * progress).toInt()
            val currentY = startY + ((targetY - startY) * progress).toInt()

            params.x = currentX
            params.y = currentY
            windowManager.updateViewLayout(floatingButtonView, params)
            delay(ServiceConstants.SNAP_ANIMATION_DELAY)
        }

        params.x = targetX
        params.y = targetY
        windowManager.updateViewLayout(floatingButtonView, params)
    }

    /**
     * Save button position to preferences
     */
    private fun savePosition(y: Int, side: String) {
        prefs.edit().apply {
            putInt(PreferenceKeys.BUTTON_Y, y)
            putString(PreferenceKeys.BUTTON_SIDE, side)
            apply()
        }
        Log.d(ServiceConstants.TAG, "📍 Button snapped to $side side at Y=$y")
    }
}