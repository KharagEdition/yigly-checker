package com.kharagedition.yiglychecker.service.managers

import android.os.Build
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.kharagedition.yiglychecker.service.utils.ServiceConstants

/**
 * Handles text extraction and replacement in accessibility nodes.
 * Filters out placeholder text by checking cursor position (selection).
 *
 * @param mayRead the service's [com.kharagedition.yiglychecker.service.FieldPolicy] check: a node
 * that fails it is never read or written, and the cached text is dropped.
 */
class NodeTextHandler(private val mayRead: (AccessibilityNodeInfo) -> Boolean = { true }) {

    private var cachedText: String = ""
    private var currentFocusedNode: AccessibilityNodeInfo? = null

    /**
     * Update the currently focused node and cache its text
     */
    fun updateFocusedNode(node: AccessibilityNodeInfo) {
        currentFocusedNode?.recycle()
        currentFocusedNode = AccessibilityNodeInfo.obtain(node)
        cachedText = extractActualText(node)
        Log.d(ServiceConstants.TAG, "📝 Captured text (${cachedText.length} chars)")
    }

    /** The text last read from the focused field (placeholder text already removed). */
    fun currentText(): String = cachedText

    /**
     * Update only the cached text without changing the node reference
     */
    fun updateCachedText(text: String) {
        cachedText = text
    }

    /**
     * Extract actual text from node, filtering out placeholder text.
     * Uses technical indicators: if selection is -1,-1, field has no focus = placeholder.
     */
    private fun extractActualText(node: AccessibilityNodeInfo): String {
        val text = node.text?.toString() ?: return ""

        // Check if text matches contentDescription (some apps use this for hints)
        val contentDesc = node.contentDescription?.toString()
        if (!contentDesc.isNullOrEmpty() && text == contentDesc) {
            return ""
        }

        // Key check: if selection is -1,-1, field has no focus (not being typed in)
        if (node.textSelectionStart == -1 && node.textSelectionEnd == -1) {
            return ""
        }

        // Also check hintText (Android 8+) for exact match
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val hintText = node.hintText?.toString()
            if (!hintText.isNullOrEmpty() && text == hintText) {
                return ""
            }
        }

        return text
    }

    /**
     * Get text from the focused node.
     * Tries multiple strategies: fresh root search > current node > cache
     */
    fun getText(rootInActiveWindow: AccessibilityNodeInfo?): String {
        return try {
            // Strategy 1: Fresh root search (most reliable)
            if (rootInActiveWindow != null) {
                val focusedNode = rootInActiveWindow.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                if (focusedNode != null) {
                    if (!mayRead(focusedNode)) {
                        // Focus moved to a password field or a blocked app: read nothing, keep nothing.
                        focusedNode.recycle()
                        cleanup()
                        return ""
                    }
                    val text = extractActualText(focusedNode)
                    focusedNode.recycle()
                    if (text.isNotEmpty()) {
                        cachedText = text
                        return text
                    }
                }
            }

            // Strategy 2: Current focused node
            if (currentFocusedNode?.let(mayRead) == false) {
                cleanup()
                return ""
            }
            currentFocusedNode?.let {
                val freshText = extractActualText(it)
                if (freshText.isNotEmpty()) {
                    cachedText = freshText
                    return freshText
                }
            }

            // Strategy 3: Cached text
            if (cachedText.isNotEmpty()) return cachedText

            ""
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error getting text", e)
            cachedText
        }
    }

    /**
     * Replace text in the focused node.
     */
    fun replaceText(newText: String, rootInActiveWindow: AccessibilityNodeInfo?): Boolean {
        return try {
            var success = false

            // Try with cached node first
            currentFocusedNode?.takeIf(mayRead)?.let {
                success = performTextReplacement(it, newText)
                if (success) {
                    cachedText = newText
                    return true
                }
            }

            // Find focused node from root
            if (!success && rootInActiveWindow != null) {
                val focusedNode = rootInActiveWindow.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                if (focusedNode != null) {
                    success = mayRead(focusedNode) && performTextReplacement(focusedNode, newText)
                    focusedNode.recycle()
                    if (success) cachedText = newText
                }
            }

            success
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error replacing text", e)
            false
        }
    }

    /**
     * Perform the actual text replacement action
     */
    private fun performTextReplacement(node: AccessibilityNodeInfo, newText: String): Boolean {
        val arguments = android.os.Bundle().apply {
            putCharSequence(
                AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                newText
            )
        }
        return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
    }

    /**
     * Clean up resources
     */
    fun cleanup() {
        currentFocusedNode?.recycle()
        currentFocusedNode = null
        cachedText = ""
    }
}