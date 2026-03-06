package com.kharagedition.yiglychecker.service.managers

import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.kharagedition.yiglychecker.service.utils.ServiceConstants

/**
 * Handles text extraction and replacement in accessibility nodes
 */
class NodeTextHandler {

    private var cachedText: String = ""
    private var currentFocusedNode: AccessibilityNodeInfo? = null

    /**
     * Update the currently focused node and cache its text
     */
    fun updateFocusedNode(node: AccessibilityNodeInfo) {
        currentFocusedNode?.recycle()
        currentFocusedNode = AccessibilityNodeInfo.obtain(node)

        cachedText = node.text?.toString() ?: ""
        Log.d(ServiceConstants.TAG, "📝 Captured text: '$cachedText'")
    }

    /**
     * Update only the cached text without changing the node reference
     * Called when text changes within the already-focused field
     */
    fun updateCachedText(text: String) {
        cachedText = text
        Log.d(ServiceConstants.TAG, "📝 Cached text updated: '$text'")
    }

    /**
     * Get text from the focused node
     * Tries multiple strategies prioritizing fresh root search over stale cache
     */
    fun getText(rootInActiveWindow: AccessibilityNodeInfo?): String {
        return try {
            // Strategy 1: Always try fresh root search first (most reliable)
            if (rootInActiveWindow != null) {
                val focusedNode = rootInActiveWindow.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                if (focusedNode != null) {
                    val text = focusedNode.text?.toString() ?: ""
                    focusedNode.recycle()
                    if (text.isNotEmpty()) {
                        cachedText = text
                        Log.d(ServiceConstants.TAG, "✓ Fresh text from root: '$text'")
                        return text
                    }
                }
            }

            // Strategy 2: Try current focused node
            val freshText = currentFocusedNode?.text?.toString()
            if (!freshText.isNullOrEmpty()) {
                cachedText = freshText
                Log.d(ServiceConstants.TAG, "✓ Fresh text from node: '$freshText'")
                return freshText
            }

            // Strategy 3: Use cached text as last resort
            if (cachedText.isNotEmpty()) {
                Log.d(ServiceConstants.TAG, "✓ Using cached text: '$cachedText'")
                return cachedText
            }

            Log.w(ServiceConstants.TAG, "⚠️ No text found")
            ""
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error getting text", e)
            cachedText
        }
    }

    /**
     * Replace text in the focused node
     * Returns true if successful
     */
    fun replaceText(newText: String, rootInActiveWindow: AccessibilityNodeInfo?): Boolean {
        return try {
            var success = false

            // Strategy 1: Try with cached node first
            currentFocusedNode?.let { node ->
                success = performTextReplacement(node, newText)
                if (success) {
                    Log.d(ServiceConstants.TAG, " Text replaced successfully via cached node")
                    cachedText = newText
                    return true
                }
            }

            // Strategy 2: Find focused node from root
            if (!success && rootInActiveWindow != null) {
                val focusedNode = rootInActiveWindow.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                if (focusedNode != null) {
                    success = performTextReplacement(focusedNode, newText)
                    focusedNode.recycle()

                    if (success) {
                        Log.d(ServiceConstants.TAG, " Text replaced successfully via root search")
                        cachedText = newText
                    } else {
                        Log.w(ServiceConstants.TAG, "⚠️ Text replacement returned false")
                    }
                }
            }

            if (!success) {
                Log.w(ServiceConstants.TAG, "⚠️ Failed to replace text")
            }

            success
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error replacing text in focused node", e)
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
        Log.d(ServiceConstants.TAG, "🧹 NodeTextHandler cleaned up")
    }
}