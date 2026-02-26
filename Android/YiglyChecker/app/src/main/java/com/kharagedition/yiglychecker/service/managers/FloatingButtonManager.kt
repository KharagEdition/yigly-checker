package com.kharagedition.yiglychecker.service.managers

import android.content.Context
import android.content.SharedPreferences
import android.graphics.PixelFormat
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.unit.dp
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
 * Manages the floating assistant button overlay with drag-to-dismiss support.
 */
class FloatingButtonManager(
    private val context: Context,
    private val windowManager: WindowManager,
    private val lifecycleOwner: LifecycleOwner,
    private val prefs: SharedPreferences,
    private val onButtonClicked: () -> Unit
) {

    private var floatingButtonView: View? = null
    private var dismissZoneView: View? = null
    private var buttonParams: WindowManager.LayoutParams? = null
    private val scope = CoroutineScope(Dispatchers.Main + Job())

    // Drag state
    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f
    private var isDragging = false

    // Dismiss zone state (Compose-observable)
    private val isDismissZoneVisible = mutableStateOf(false)
    private val isOverDismissZone = mutableStateOf(false)

    // Side state (Compose-observable) — drives the animated corner flip
    private val isOnLeftSide = mutableStateOf(false)

    // Dismiss zone geometry
    private val dismissZoneRadiusPx by lazy {
        (DISMISS_ZONE_RADIUS_DP * context.resources.displayMetrics.density).toInt()
    }

    companion object {
        private const val DISMISS_ZONE_RADIUS_DP = 36
        private const val DISMISS_ZONE_BOTTOM_OFFSET_DP = 80
    }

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
            val buttonSizePx = ButtonDefaults.WIDTH_PX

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

            // Initialize side state for the composable
            isOnLeftSide.value = (savedSide == ButtonDefaults.SIDE_LEFT)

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
                        FloatingAssistantButton(isOnLeftSide = isOnLeftSide.value)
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
        hideDismissZone()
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

    // ── Dismiss Zone ────────────────────────────────────────────────────

    /**
     * Show the dismiss zone overlay at bottom-center of the screen.
     * A translucent full-screen overlay with an "X" target circle.
     */
    private fun showDismissZone() {
        if (dismissZoneView != null) return

        try {
            val localizedContext = context.withAppLocale()

            dismissZoneView = ComposeView(localizedContext).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is androidx.lifecycle.ViewModelStoreOwner) {
                    setViewTreeViewModelStoreOwner(lifecycleOwner)
                }
                if (lifecycleOwner is androidx.savedstate.SavedStateRegistryOwner) {
                    setViewTreeSavedStateRegistryOwner(lifecycleOwner)
                }

                setContent {
                    // Full-screen transparent container; only the bottom-center "X" target is visible
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.BottomCenter
                    ) {
                        AnimatedVisibility(
                            visible = isDismissZoneVisible.value,
                            enter = fadeIn(tween(200)) + scaleIn(tween(250)),
                            exit = fadeOut(tween(150)) + scaleOut(tween(150))
                        ) {
                            val hovering = isOverDismissZone.value
                            val targetSize = animateDpAsState(
                                targetValue = if (hovering) 64.dp else 52.dp,
                                animationSpec = tween(200),
                                label = "dismissSize"
                            )

                            Box(
                                modifier = Modifier
                                    .offset(y = (-DISMISS_ZONE_BOTTOM_OFFSET_DP).dp)
                                    .size(targetSize.value)
                                    .shadow(
                                        if (hovering) 12.dp else 6.dp,
                                        CircleShape
                                    )
                                    .background(
                                        color = if (hovering)
                                            Color(0xFFFF1744)
                                        else
                                            Color(0xFF424242).copy(alpha = 0.85f),
                                        shape = CircleShape
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Close,
                                    contentDescription = "Dismiss",
                                    tint = Color.White,
                                    modifier = Modifier.size(if (hovering) 28.dp else 22.dp)
                                )
                            }
                        }
                    }
                }
            }

            val dismissParams = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
            )

            windowManager.addView(dismissZoneView, dismissParams)
            isDismissZoneVisible.value = true

            Log.d(ServiceConstants.TAG, "🗑️ Dismiss zone shown")
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error showing dismiss zone", e)
        }
    }

    private fun hideDismissZone() {
        isDismissZoneVisible.value = false
        isOverDismissZone.value = false
        dismissZoneView?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Exception) {
            }
            dismissZoneView = null
        }
    }

    /**
     * Check if the current button position is over the dismiss zone.
     */
    private fun isInDismissZone(rawX: Float, rawY: Float): Boolean {
        val metrics = context.resources.displayMetrics
        val screenWidth = metrics.widthPixels
        val screenHeight = metrics.heightPixels
        val bottomOffsetPx = (DISMISS_ZONE_BOTTOM_OFFSET_DP * metrics.density).toInt()

        val zoneCenterX = screenWidth / 2f
        val zoneCenterY = screenHeight - bottomOffsetPx.toFloat()
        val radius = dismissZoneRadiusPx * 1.8f // generous hit area

        val dx = rawX - zoneCenterX
        val dy = rawY - zoneCenterY
        return (dx * dx + dy * dy) <= (radius * radius)
    }

    // ── Touch Handling ──────────────────────────────────────────────────

    /**
     * Handle touch events for drag, click, and dismiss-on-drop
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
                    if (!isDragging) {
                        isDragging = true
                        showDismissZone()
                    }
                    buttonParams?.let { params ->
                        params.x = (initialX + deltaX).toInt()
                        params.y = (initialY + deltaY).toInt()
                        windowManager.updateViewLayout(floatingButtonView, params)
                    }
                    // Update hover state
                    isOverDismissZone.value = isInDismissZone(event.rawX, event.rawY)
                }
                true
            }

            MotionEvent.ACTION_UP -> {
                if (isDragging) {
                    if (isInDismissZone(event.rawX, event.rawY)) {
                        // Dropped on dismiss zone — hide the FAB
                        Log.d(ServiceConstants.TAG, "🗑️ Button dismissed via drag-to-remove")
                        hideDismissZone()
                        hide()
                        // Save preference so it stays hidden until keyboard re-triggers
                        prefs.edit().putBoolean(PreferenceKeys.SHOW_FLOATING_ASSISTANT, false)
                            .apply()
                    } else {
                        hideDismissZone()
                        snapToNearestSide()
                    }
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
                    // Update side state → triggers animated corner flip in Compose
                    isOnLeftSide.value = isLeftCloser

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