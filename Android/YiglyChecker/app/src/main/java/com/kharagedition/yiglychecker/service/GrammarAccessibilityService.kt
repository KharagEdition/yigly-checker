package com.kharagedition.yiglychecker.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.graphics.PixelFormat
import android.util.Log
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.ComposeView
import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.presentation.components.AssistiveTouchOverlay
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class GrammarAccessibilityService : AccessibilityService() {

    private var windowManager: WindowManager? = null
    private var overlayView: ComposeView? = null
    private val serviceScope = CoroutineScope(Dispatchers.Main + Job())
    private var currentText = ""
    private val suggestions = mutableStateOf<List<Suggestion>>(emptyList())

    companion object {
        private const val TAG = "GrammarAccessibility"
        var isRunning = false
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isRunning = true
        
        val info = AccessibilityServiceInfo().apply {
            eventTypes = AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED or
                    AccessibilityEvent.TYPE_VIEW_FOCUSED or
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
                    AccessibilityEvent.TYPE_VIEW_CLICKED

            feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
            flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                    AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
            notificationTimeout = 100
        }
        serviceInfo = info

        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        Log.d(TAG, "Grammar Accessibility Service Connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event?.let {
            when (it.eventType) {
                AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED -> {
                    handleTextChanged(it)
                }
                AccessibilityEvent.TYPE_VIEW_FOCUSED -> {
                    handleViewFocused(it)
                }
            }
        }
    }

    private fun handleTextChanged(event: AccessibilityEvent) {
        val text = event.text.toString()
        if (text.isNotEmpty() && text != currentText) {
            currentText = text
            Log.d(TAG, "Text changed: $text")
            
            // Debounce grammar check
            serviceScope.launch {
                delay(500) // Wait for user to stop typing
                if (text == currentText) {
                    checkGrammar(text)
                }
            }
        }
    }

    private fun handleViewFocused(event: AccessibilityEvent) {
        val node = event.source ?: return
        
        if (isEditableField(node)) {
            Log.d(TAG, "Editable field focused")
            showOverlay()
        } else {
            hideOverlay()
        }
        
        node.recycle()
    }

    private fun isEditableField(node: AccessibilityNodeInfo): Boolean {
        return node.isEditable || 
               node.className == "android.widget.EditText" ||
               node.className?.contains("EditText") == true
    }

    private fun checkGrammar(text: String) {
        serviceScope.launch {
            try {
                // Simulate API call - replace with actual API call
                delay(800)
                val dummySuggestions = listOf(
                    Suggestion(
                        id = "1",
                        type = "error",
                        category = "Grammar",
                        message = "Subject-verb agreement",
                        original = "are",
                        replacement = "is",
                        position = 10,
                        length = 3
                    ),
                    Suggestion(
                        id = "2",
                        type = "warning",
                        category = "Style",
                        message = "Consider active voice",
                        original = "was done",
                        replacement = "did",
                        position = 20,
                        length = 8
                    )
                )
                suggestions.value = dummySuggestions
                Log.d(TAG, "Found ${dummySuggestions.size} suggestions")
            } catch (e: Exception) {
                Log.e(TAG, "Error checking grammar", e)
            }
        }
    }

    private fun showOverlay() {
        if (overlayView != null) return

        try {
            overlayView = ComposeView(this).apply {
                setContent {
                    AssistiveTouchOverlay(
                        suggestions = suggestions.value,
                        onApplySuggestion = { suggestion ->
                            applySuggestion(suggestion)
                        },
                        onDismiss = {
                            hideOverlay()
                        }
                    )
                }
            }

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
            )

            windowManager?.addView(overlayView, params)
            Log.d(TAG, "Overlay shown")
        } catch (e: Exception) {
            Log.e(TAG, "Error showing overlay", e)
        }
    }

    private fun hideOverlay() {
        overlayView?.let {
            try {
                windowManager?.removeView(it)
                overlayView = null
                Log.d(TAG, "Overlay hidden")
            } catch (e: Exception) {
                Log.e(TAG, "Error hiding overlay", e)
            }
        }
    }

    private fun applySuggestion(suggestion: Suggestion) {
        // Apply the suggestion to the focused text field
        val focusedNode = rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        focusedNode?.let { node ->
            val currentText = node.text?.toString() ?: ""
            val newText = currentText.replaceFirst(suggestion.original, suggestion.replacement)
            
            node.performAction(
                AccessibilityNodeInfo.ACTION_SET_TEXT,
                android.os.Bundle().apply {
                    putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, newText)
                }
            )
            
            // Remove applied suggestion
            suggestions.value = suggestions.value.filter { it.id != suggestion.id }
            
            node.recycle()
            Log.d(TAG, "Applied suggestion: ${suggestion.original} -> ${suggestion.replacement}")
        }
    }

    override fun onInterrupt() {
        Log.d(TAG, "Service interrupted")
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        hideOverlay()
        Log.d(TAG, "Service destroyed")
    }
}