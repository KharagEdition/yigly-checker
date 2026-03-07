package com.kharagedition.yiglychecker.service.managers

import android.content.Context
import android.graphics.PixelFormat
import android.util.Log
import android.view.WindowManager
import androidx.compose.ui.platform.ComposeView
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
import com.kharagedition.yiglychecker.presentation.assistant.AssistantBottomSheet
import com.kharagedition.yiglychecker.service.utils.ServiceConstants
import com.kharagedition.yiglychecker.ui.theme.YiglyCheckerTheme
import com.kharagedition.yiglychecker.utils.withAppLocale

/**
 * Manages the assistant bottom sheet overlay
 */
class BottomSheetManager(
    private val context: Context,
    private val windowManager: WindowManager,
    private val lifecycleOwner: LifecycleOwner,
    private val repository: AssistantRepositoryImpl
) {

    private var bottomSheetView: ComposeView? = null
    private var windowParams: WindowManager.LayoutParams? = null
    private var keepOpenOnKeyboardHide = false // Flag to prevent auto-close on keyboard hide
    private var isWindowFocusable = false // Track if window is currently focusable

    /**
     * Check if bottom sheet is currently visible
     */
    fun isVisible(): Boolean = bottomSheetView != null

    /**
     * Request that the sheet stays open even when keyboard is hidden
     * Call this when user is actively using the sheet (e.g., viewing results)
     */
    fun setKeepOpenOnKeyboardHide(keep: Boolean) {
        keepOpenOnKeyboardHide = keep
        Log.d(ServiceConstants.TAG, "📋 Keep open on keyboard hide: $keep")
    }

    /**
     * Check if sheet should stay open on keyboard hide
     */
    fun shouldKeepOpenOnKeyboardHide(): Boolean = keepOpenOnKeyboardHide

    /**
     * Show the bottom sheet with the given text
     */
    fun show(
        text: String,
        onClose: () -> Unit,
        onTextReplaced: (String) -> Unit,
        onSetKeepOpen: (Boolean) -> Unit = {}
    ) {
        if (bottomSheetView != null) {
            Log.d(ServiceConstants.TAG, "📋 Bottom sheet already visible")
            return
        }

        try {
            Log.d(ServiceConstants.TAG, "📋 Opening bottom sheet with text: '$text'")

            // Get context with the app's selected locale
            val localizedContext = context.withAppLocale()

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                // Start as NOT_FOCUSABLE - we'll enable focus when user types
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            ).apply {
                // Allow touches to pass through initially
                flags = flags or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
            }

            windowParams = params

            bottomSheetView = ComposeView(localizedContext).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is androidx.lifecycle.ViewModelStoreOwner) {
                    setViewTreeViewModelStoreOwner(lifecycleOwner)
                }
                if (lifecycleOwner is androidx.savedstate.SavedStateRegistryOwner) {
                    setViewTreeSavedStateRegistryOwner(lifecycleOwner)
                }

                setContent {
                    YiglyCheckerTheme {
                        AssistantBottomSheet(
                            inputText = text,
                            repository = repository,
                            onClose = {
                                hide()
                                onClose()
                            },
                            onTextReplaced = onTextReplaced,
                            onRequestFocus = { makeFocusable() },
                            onReleaseFocus = { makeNonFocusable() },
                            onSetKeepOpen = { keep -> setKeepOpenOnKeyboardHide(keep) }
                        )
                    }
                }
            }

            windowManager.addView(bottomSheetView, params)
            Log.d(ServiceConstants.TAG, "📋  Bottom sheet shown successfully")
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error showing bottom sheet", e)
        }
    }

    /**
     * Make the window focusable to allow keyboard input
     * Called when TextField is focused
     */
    fun makeFocusable() {
        bottomSheetView?.let { view ->
            try {
                windowParams?.let { params ->
                    // Remove FLAG_NOT_FOCUSABLE to allow keyboard input
                    params.flags = params.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE.inv()
                    if (view.isAttachedToWindow) {
                        windowManager.updateViewLayout(view, params)
                        isWindowFocusable = true
                        Log.d(ServiceConstants.TAG, "📋 Made window focusable for keyboard")
                    }
                }
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "❌ Error making window focusable: ${e.message}", e)
            }
        }
    }

    /**
     * Make the window non-focusable again
     * Called when done with keyboard input (Generate clicked, Back pressed, etc)
     */
    fun makeNonFocusable() {
        bottomSheetView?.let { view ->
            try {
                windowParams?.let { params ->
                    // Add FLAG_NOT_FOCUSABLE back
                    params.flags = params.flags or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    if (view.isAttachedToWindow) {
                        windowManager.updateViewLayout(view, params)
                        isWindowFocusable = false
                        Log.d(ServiceConstants.TAG, "📋 Made window non-focusable")
                    }
                }
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "❌ Error making window non-focusable: ${e.message}", e)
            }
        }
    }

    /**
     * Hide the bottom sheet
     * @param force If true, hide even if keepOpenOnKeyboardHide is set
     */
    fun hide(force: Boolean = false) {
        // If window was focusable when keyboard hid, user was typing - keep sheet open
        if (isWindowFocusable && !force) {
            Log.d(ServiceConstants.TAG, "📋 Window was focusable, keeping sheet open")
            isWindowFocusable = false // Reset for next time
            return
        }

        // Check the keepOpen flag (for content generation, etc.)
        if (keepOpenOnKeyboardHide && !force) {
            Log.d(ServiceConstants.TAG, "📋 Keeping sheet open (keyboard hidden)")
            keepOpenOnKeyboardHide = false // Reset flag after checking
            return
        }

        bottomSheetView?.let {
            try {
                windowManager.removeView(it)
                bottomSheetView = null
                windowParams = null
                keepOpenOnKeyboardHide = false
                isWindowFocusable = false
                Log.d(ServiceConstants.TAG, "📋 ❌ Bottom sheet hidden")
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "❌ Error hiding bottom sheet", e)
            }
        }
    }
}
