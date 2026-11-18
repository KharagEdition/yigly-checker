package com.kharagedition.yiglychecker.service.managers

import android.content.Context
import android.graphics.PixelFormat
import android.util.Log
import android.view.WindowManager
import androidx.compose.ui.platform.ComposeView
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.presentation.assistant.AssistantSheet
import com.kharagedition.yiglychecker.service.utils.ServiceConstants
import com.kharagedition.yiglychecker.ui.theme.YiglyTheme
import com.kharagedition.yiglychecker.ui.theme.isDarkFor
import com.kharagedition.yiglychecker.utils.withAppLocale

/** Shows the assistant sheet (Review, Rewrite, Translate) as an overlay on top of the current app. */
class BottomSheetManager(
    private val context: Context,
    private val windowManager: WindowManager,
    private val lifecycleOwner: LifecycleOwner,
    private val controller: AssistantController,
    private val themeMode: () -> ThemeMode
) {

    private var sheetView: ComposeView? = null

    /** The feedback sheet is open: its comment box has the keyboard. */
    @Volatile
    private var feedbackOpen = false

    fun isVisible(): Boolean = sheetView != null

    fun isFeedbackOpen(): Boolean = sheetView != null && feedbackOpen

    /**
     * @param onWriteText writes one edit into the field the user is editing; false when it could not.
     * @param onUpgrade opens the app's plan screen.
     * @param onClosed called once the sheet is gone.
     */
    fun show(
        onWriteText: (com.kharagedition.yiglychecker.assistant.TextEdit) -> Boolean,
        onUpgrade: () -> Unit,
        onClosed: () -> Unit
    ) {
        if (sheetView != null) return

        try {
            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                // The sheet has no text fields, so it never takes keyboard focus: the keyboard of the
                // app underneath stays open and the app keeps its text selection. Only the feedback
                // sheet's comment box takes focus, while it is open (setFocusable).
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            )

            sheetView = ComposeView(context.withAppLocale()).apply {
                setViewTreeLifecycleOwner(lifecycleOwner)
                if (lifecycleOwner is ViewModelStoreOwner) setViewTreeViewModelStoreOwner(lifecycleOwner)
                if (lifecycleOwner is SavedStateRegistryOwner) setViewTreeSavedStateRegistryOwner(lifecycleOwner)

                setContent {
                    YiglyTheme(darkTheme = isDarkFor(themeMode())) {
                        AssistantSheet(
                            controller = controller,
                            onWriteText = onWriteText,
                            onUpgrade = {
                                onUpgrade()
                                hide()
                                onClosed()
                            },
                            onClose = {
                                hide()
                                onClosed()
                            },
                            // The plan screen is the Profile, where "My voice" is written too.
                            onOpenProfile = {
                                onUpgrade()
                                hide()
                                onClosed()
                            },
                            onFeedbackOpen = ::setFocusable
                        )
                    }
                }
            }

            windowManager.addView(sheetView, params)
            Log.d(ServiceConstants.TAG, "Sheet shown")
        } catch (e: Exception) {
            sheetView = null
            Log.e(ServiceConstants.TAG, "Error showing the sheet", e)
        }
    }

    /**
     * The feedback sheet's comment box needs the keyboard, so the window takes focus while it is open
     * (the other app's keyboard closes meanwhile) and gives it back after.
     */
    private fun setFocusable(focusable: Boolean) {
        feedbackOpen = focusable
        val view = sheetView ?: return
        val params = view.layoutParams as? WindowManager.LayoutParams ?: return
        val flags = if (focusable) params.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE.inv()
        else params.flags or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
        if (flags == params.flags) return
        params.flags = flags
        try {
            windowManager.updateViewLayout(view, params)
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "Error changing the sheet's focus", e)
        }
    }

    fun hide() {
        sheetView?.let {
            try {
                windowManager.removeView(it)
            } catch (e: Exception) {
                Log.e(ServiceConstants.TAG, "Error hiding the sheet", e)
            }
            sheetView = null
        }
        feedbackOpen = false
    }
}
