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
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.unit.dp
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.kharagedition.yiglychecker.assistant.PillContent
import com.kharagedition.yiglychecker.assistant.UndoOffer
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.presentation.assistant.AssistantPill
import com.kharagedition.yiglychecker.presentation.assistant.UndoChip
import com.kharagedition.yiglychecker.service.utils.ButtonDefaults
import com.kharagedition.yiglychecker.service.utils.PreferenceKeys
import com.kharagedition.yiglychecker.service.utils.ServiceConstants
import com.kharagedition.yiglychecker.ui.theme.YiglyTheme
import com.kharagedition.yiglychecker.ui.theme.isDarkFor
import com.kharagedition.yiglychecker.utils.LocaleContextWrapper
import com.kharagedition.yiglychecker.utils.withAppLocale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/**
 * Shows the floating pill as an overlay window. The pill rests flush against the left or right screen
 * edge and keeps that edge as it grows (a count and a fix are wider than the plain "Y").
 *
 * Drag it anywhere; it snaps to the nearest edge. Drop it on the X at the bottom to turn Yigly off in
 * the app you are in ([onDroppedOnX]).
 *
 * After Yigly changed the text, a small Undo / Redo chip ([undoOffer]) sits just above the pill (below
 * it when the pill is at the top of the screen) in its own window, so the pill stays tappable.
 */
class FloatingButtonManager(
    private val context: Context,
    private val windowManager: WindowManager,
    private val lifecycleOwner: LifecycleOwner,
    private val prefs: SharedPreferences,
    private val pillContent: StateFlow<PillContent>,
    /** Whether the focused field has text (the pill rests smaller when it doesn't). */
    private val hasText: StateFlow<Boolean>,
    private val settings: StateFlow<OverlaySettings>,
    private val themeMode: () -> ThemeMode,
    private val onClicked: () -> Unit,
    private val onDroppedOnX: () -> Unit,
    private val undoOffer: StateFlow<UndoOffer?>,
    private val onUndo: () -> Unit,
    private val onRedo: () -> Unit,
    /** Top of the keyboard on screen, when one is shown: the pill stays above it. */
    private val keyboardTop: () -> Int? = { null }
) {

    private var view: View? = null
    private var chipView: View? = null
    private var chipParams: WindowManager.LayoutParams? = null
    private var chipJob: Job? = null
    private var dismissZoneView: View? = null
    private var params: WindowManager.LayoutParams? = null
    private val scope = CoroutineScope(Dispatchers.Main + Job())

    // Drag state
    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f
    private var isDragging = false

    // Compose-observable state
    private val isDismissZoneVisible = mutableStateOf(false)
    private val isOverDismissZone = mutableStateOf(false)
    private val isOnLeftSide = mutableStateOf(false)

    private val density get() = context.resources.displayMetrics.density
    private val screenWidth get() = context.resources.displayMetrics.widthPixels
    private val screenHeight get() = context.resources.displayMetrics.heightPixels

    private companion object {
        const val DISMISS_ZONE_RADIUS_DP = 36
        const val DISMISS_ZONE_BOTTOM_OFFSET_DP = 80

        /** Space between the pill and the Undo / Redo chip. */
        const val CHIP_GAP_DP = 6
    }

    fun isShowing(): Boolean = view != null

    /** The app language the pill's strings were built with. */
    private var builtForLanguage: String? = null

    fun show() {
        val language = LocaleContextWrapper.getSavedLanguage(context)
        if (view != null) {
            if (language == builtForLanguage) return
            // The app language changed while the pill was up: build it again with the new strings.
            hide()
        }
        builtForLanguage = language
        try {
            val savedSide = prefs.getString(PreferenceKeys.BUTTON_SIDE, ButtonDefaults.SIDE_RIGHT)
            isOnLeftSide.value = savedSide == ButtonDefaults.SIDE_LEFT

            val keyboardHeightPx = (ButtonDefaults.DEFAULT_KEYBOARD_HEIGHT_DP * density).toInt()
            val paddingPx = (ButtonDefaults.PADDING_FROM_KEYBOARD_DP * density).toInt()
            val defaultY = screenHeight - keyboardHeightPx - (56 * density).toInt() - paddingPx
            val savedY = prefs.getInt(PreferenceKeys.BUTTON_Y, defaultY)
                .coerceIn(0, (screenHeight - 56 * density).toInt())

            params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                // Until measured, park it just off the edge; the layout listener below snaps it flush.
                x = if (isOnLeftSide.value) 0 else screenWidth
                y = savedY
            }

            view = ComposeView(context.withAppLocale()).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is ViewModelStoreOwner) setViewTreeViewModelStoreOwner(lifecycleOwner)
                if (lifecycleOwner is SavedStateRegistryOwner) setViewTreeSavedStateRegistryOwner(lifecycleOwner)

                setContent {
                    YiglyTheme(darkTheme = isDarkFor(themeMode())) {
                        val content by pillContent.collectAsState()
                        val current by settings.collectAsState()
                        val withText by hasText.collectAsState()
                        AssistantPill(
                            content = content,
                            settings = current,
                            flatSideIsRight = !isOnLeftSide.value,
                            hasText = withText
                        )
                    }
                }

                setOnTouchListener { _, event -> handleTouch(event) }

                // The pill changes width as its content changes; keep it flush to its edge.
                addOnLayoutChangeListener { v, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
                    if (!isDragging && (right - left) != (oldRight - oldLeft)) anchorToEdge(v)
                    if ((bottom - top) != (oldBottom - oldTop)) placeChip()
                }
            }

            params?.let { it.y = aboveKeyboard(it.y, (56 * density).toInt()) }
            windowManager.addView(view, params)

            // The Undo / Redo chip comes and goes with the offer while the pill is shown.
            chipJob?.cancel()
            chipJob = scope.launch {
                undoOffer.collect { offer -> if (offer != null) showChip() else hideChip() }
            }
        } catch (e: Exception) {
            view = null
            Log.e(ServiceConstants.TAG, "Error showing the pill", e)
        }
    }

    fun hide() {
        chipJob?.cancel()
        chipJob = null
        hideChip()
        hideDismissZone()
        view?.let {
            try {
                windowManager.removeView(it)
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "Error hiding the pill", e)
            }
            view = null
        }
    }

    /**
     * Keeps the pill above the keyboard. Its saved height was picked against an estimated keyboard
     * height, so a taller keyboard (number row, Tall setting, a keyboard with a toolbar) used to cover
     * it or put it over the keyboard's own buttons.
     */
    fun fitAboveKeyboard() {
        val v = view ?: return
        val p = params ?: return
        if (isDragging) return
        val y = aboveKeyboard(p.y, if (v.height > 0) v.height else (56 * density).toInt())
        if (y != p.y) {
            p.y = y
            try {
                windowManager.updateViewLayout(v, p)
            } catch (_: Exception) {
            }
            placeChip()
        }
    }

    private fun aboveKeyboard(y: Int, pillHeight: Int): Int {
        val top = keyboardTop() ?: return y
        val gap = (ButtonDefaults.PADDING_FROM_KEYBOARD_DP * density).toInt()
        val max = top - pillHeight - gap
        return if (y > max) max.coerceAtLeast(0) else y
    }

    /** Puts the pill's flat side against the screen edge it belongs to. */
    private fun anchorToEdge(v: View) {
        val p = params ?: return
        val targetX = if (isOnLeftSide.value) 0 else (screenWidth - v.width).coerceAtLeast(0)
        if (p.x != targetX) {
            p.x = targetX
            try {
                windowManager.updateViewLayout(v, p)
            } catch (_: Exception) {
            }
        }
        placeChip()
    }

    // ── Undo / Redo chip ─────────────────────────────────────────────────

    private fun showChip() {
        if (chipView != null || view == null) return
        try {
            chipParams = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = if (isOnLeftSide.value) 0 else screenWidth
                y = params?.y ?: 0
            }
            chipView = ComposeView(context.withAppLocale()).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is ViewModelStoreOwner) setViewTreeViewModelStoreOwner(lifecycleOwner)
                if (lifecycleOwner is SavedStateRegistryOwner) setViewTreeSavedStateRegistryOwner(lifecycleOwner)
                // Hidden until placed, so it never flashes on top of the pill.
                alpha = 0f
                setContent {
                    YiglyTheme(darkTheme = isDarkFor(themeMode())) {
                        val offer by undoOffer.collectAsState()
                        val current = offer ?: return@YiglyTheme
                        UndoChip(
                            offer = current,
                            flatSideIsRight = !isOnLeftSide.value,
                            onUndo = onUndo,
                            onRedo = onRedo
                        )
                    }
                }
                addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> placeChip() }
            }
            windowManager.addView(chipView, chipParams)
        } catch (e: Exception) {
            chipView = null
            Log.e(ServiceConstants.TAG, "Error showing the undo chip", e)
        }
    }

    private fun hideChip() {
        chipView?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Exception) {
            }
        }
        chipView = null
        chipParams = null
    }

    /**
     * Puts the chip on the pill's edge, just above the pill, or just below it when there is no room
     * above. Hidden while the pill is dragged.
     */
    private fun placeChip() {
        val chip = chipView ?: return
        val cp = chipParams ?: return
        val pill = view ?: return
        val p = params ?: return
        if (chip.width == 0 || chip.height == 0) return
        val gap = (CHIP_GAP_DP * density).toInt()
        val above = p.y - chip.height - gap
        val targetY = if (above >= 0) above else p.y + pill.height + gap
        val targetX = if (isOnLeftSide.value) 0 else (screenWidth - chip.width).coerceAtLeast(0)
        chip.alpha = if (isDragging) 0f else 1f
        if (cp.x != targetX || cp.y != targetY) {
            cp.x = targetX
            cp.y = targetY
            try {
                windowManager.updateViewLayout(chip, cp)
            } catch (_: Exception) {
            }
        }
    }

    // ── Dismiss zone (the X) ─────────────────────────────────────────────

    private fun showDismissZone() {
        if (dismissZoneView != null) return
        try {
            dismissZoneView = ComposeView(context.withAppLocale()).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is ViewModelStoreOwner) setViewTreeViewModelStoreOwner(lifecycleOwner)
                if (lifecycleOwner is SavedStateRegistryOwner) setViewTreeSavedStateRegistryOwner(lifecycleOwner)

                setContent {
                    YiglyTheme(darkTheme = isDarkFor(themeMode())) {
                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
                            AnimatedVisibility(
                                visible = isDismissZoneVisible.value,
                                enter = fadeIn(tween(200)) + scaleIn(tween(250)),
                                exit = fadeOut(tween(150)) + scaleOut(tween(150))
                            ) {
                                val hovering = isOverDismissZone.value
                                val targetSize by animateDpAsState(if (hovering) 64.dp else 52.dp, tween(200), label = "xSize")
                                Box(
                                    modifier = Modifier
                                        .offset(y = (-DISMISS_ZONE_BOTTOM_OFFSET_DP).dp)
                                        .size(targetSize)
                                        .shadow(if (hovering) 12.dp else 6.dp, CircleShape)
                                        .background(
                                            if (hovering) MaterialTheme.colorScheme.error
                                            else Color(0xFF424242).copy(alpha = 0.85f),
                                            CircleShape
                                        ),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        Icons.Filled.Close,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(if (hovering) 28.dp else 22.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            windowManager.addView(
                dismissZoneView,
                WindowManager.LayoutParams(
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                    PixelFormat.TRANSLUCENT
                )
            )
            isDismissZoneVisible.value = true
        } catch (e: Exception) {
            dismissZoneView = null
            Log.e(ServiceConstants.TAG, "Error showing the X", e)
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

    private fun isInDismissZone(rawX: Float, rawY: Float): Boolean {
        val zoneCenterX = screenWidth / 2f
        val zoneCenterY = screenHeight - DISMISS_ZONE_BOTTOM_OFFSET_DP * density
        val radius = DISMISS_ZONE_RADIUS_DP * density * 1.8f // generous hit area
        val dx = rawX - zoneCenterX
        val dy = rawY - zoneCenterY
        return dx * dx + dy * dy <= radius * radius
    }

    // ── Touch ────────────────────────────────────────────────────────────

    private fun handleTouch(event: MotionEvent): Boolean {
        val p = params ?: return false
        return when (event.action) {
            MotionEvent.ACTION_DOWN -> {
                initialX = p.x
                initialY = p.y
                initialTouchX = event.rawX
                initialTouchY = event.rawY
                isDragging = false
                true
            }

            MotionEvent.ACTION_MOVE -> {
                val dx = event.rawX - initialTouchX
                val dy = event.rawY - initialTouchY
                if (Math.abs(dx) > ServiceConstants.DRAG_THRESHOLD || Math.abs(dy) > ServiceConstants.DRAG_THRESHOLD) {
                    if (!isDragging) {
                        isDragging = true
                        chipView?.alpha = 0f
                        showDismissZone()
                    }
                    p.x = (initialX + dx).toInt()
                    p.y = (initialY + dy).toInt()
                    view?.let { windowManager.updateViewLayout(it, p) }
                    isOverDismissZone.value = isInDismissZone(event.rawX, event.rawY)
                }
                true
            }

            MotionEvent.ACTION_UP -> {
                if (isDragging) {
                    if (isInDismissZone(event.rawX, event.rawY)) {
                        hideDismissZone()
                        hide()
                        onDroppedOnX()
                    } else {
                        hideDismissZone()
                        snapToNearestSide()
                    }
                    isDragging = false
                    placeChip()
                } else {
                    onClicked()
                }
                isDragging = false
                true
            }

            else -> false
        }
    }

    private fun snapToNearestSide() {
        val p = params ?: return
        val v = view ?: return
        val centerX = p.x + v.width / 2
        val left = centerX < screenWidth / 2
        val targetX = if (left) 0 else (screenWidth - v.width).coerceAtLeast(0)
        val targetY = p.y.coerceIn(0, (screenHeight - v.height).coerceAtLeast(0))

        scope.launch {
            isOnLeftSide.value = left // flips which corners are round, animated in Compose
            val startX = p.x
            val startY = p.y
            val steps = ServiceConstants.SNAP_ANIMATION_STEPS
            for (i in 1..steps) {
                val t = i.toFloat() / steps
                // Ease out, so it settles softly against the edge.
                val eased = 1f - (1f - t) * (1f - t)
                p.x = startX + ((targetX - startX) * eased).toInt()
                p.y = startY + ((targetY - startY) * eased).toInt()
                view?.let { windowManager.updateViewLayout(it, p) } ?: return@launch
                delay(ServiceConstants.SNAP_ANIMATION_DELAY)
            }
            p.x = targetX
            p.y = targetY
            view?.let { windowManager.updateViewLayout(it, p) }
            placeChip()
            prefs.edit()
                .putInt(PreferenceKeys.BUTTON_Y, targetY)
                .putString(PreferenceKeys.BUTTON_SIDE, if (left) ButtonDefaults.SIDE_LEFT else ButtonDefaults.SIDE_RIGHT)
                .apply()
        }
    }
}
