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

    /**
     * Check if bottom sheet is currently visible
     */
    fun isVisible(): Boolean = bottomSheetView != null

    /**
     * Show the bottom sheet with the given text
     */
    fun show(
        text: String,
        onClose: () -> Unit,
        onTextReplaced: (String) -> Unit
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
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            )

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
                            onTextReplaced = onTextReplaced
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
     * Hide the bottom sheet
     */
    fun hide() {
        bottomSheetView?.let {
            try {
                windowManager.removeView(it)
                bottomSheetView = null
                Log.d(ServiceConstants.TAG, "📋 ❌ Bottom sheet hidden")
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "❌ Error hiding bottom sheet", e)
            }
        }
    }
}
