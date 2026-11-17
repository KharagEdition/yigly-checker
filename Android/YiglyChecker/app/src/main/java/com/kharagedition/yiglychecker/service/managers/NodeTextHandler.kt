package com.kharagedition.yiglychecker.service.managers

import android.os.Build
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.kharagedition.yiglychecker.service.utils.ServiceConstants

/**
 * Handles text extraction and replacement in accessibility nodes.
 * Filters out placeholder text by checking cursor position (selection).
 *
 * Fixes are written back only into the field the text was read from (see [replaceText]).
 *
 * @param mayRead the service's [com.kharagedition.yiglychecker.service.FieldPolicy] check: a node
 * that fails it is never read or written, and the cached text is dropped.
 * @param copy keeps a node after the event that delivered it is recycled; [setText] performs the
 * write. Both are replaceable so the write-back rules are unit-tested.
 */
class NodeTextHandler(
    private val mayRead: (AccessibilityNodeInfo) -> Boolean = { true },
    private val copy: (AccessibilityNodeInfo) -> AccessibilityNodeInfo = AccessibilityNodeInfo::obtain,
    private val setText: (AccessibilityNodeInfo, String) -> Boolean = ::performTextReplacement,
    /** The field's text right now (refreshed), or null when it cannot be read. */
    private val liveText: (AccessibilityNodeInfo) -> String? = ::readLiveText,
    private val setCursor: (AccessibilityNodeInfo, Int) -> Unit = ::performSetCursor
) {

    private var cachedText: String = ""
    private var currentFocusedNode: AccessibilityNodeInfo? = null

    /**
     * Update the currently focused node and cache its text. Returns true when [node] is a different
     * field from the one before (node identity: window and view), so the caller can drop history
     * that belongs to the old field even when both hold the same text.
     */
    fun updateFocusedNode(node: AccessibilityNodeInfo): Boolean {
        val previous = currentFocusedNode
        val changed = previous == null || previous != node
        previous?.recycle()
        currentFocusedNode = copy(node)
        cachedText = extractActualText(node)
        Log.d(ServiceConstants.TAG, "📝 Captured text (${cachedText.length} chars)")
        return changed
    }

    /**
     * Makes [node] the write-back target if it is a different field from the remembered one (text
     * changed in a field that never sent a focus event). Returns true when the field changed.
     */
    fun follow(node: AccessibilityNodeInfo): Boolean {
        if (currentFocusedNode == node) return false
        currentFocusedNode?.recycle()
        currentFocusedNode = copy(node)
        return true
    }

    /** True once after [getText] found input focus in a different field from the remembered one. */
    fun takeFieldChange(): Boolean = fieldChangedOnRead.also { fieldChangedOnRead = false }

    private var fieldChangedOnRead = false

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
                    if (currentFocusedNode != focusedNode) {
                        // Focus is in a field we had no focus event for (or none since the keyboard
                        // closed): read and write that field, never the remembered one's text.
                        currentFocusedNode?.recycle()
                        currentFocusedNode = focusedNode
                        fieldChangedOnRead = true
                        cachedText = text
                        return text
                    }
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
     * Replace the text of the field it was read from. Writes into the remembered node; if that write
     * fails, into the node that has input focus now only when it is the same field. Never into
     * another field (focus moved to a different box or app while a check or the sheet was open), and
     * never into one [mayRead] refuses (a password field, a blocked app).
     */
    /**
     * [expected]: when given, the field must still hold exactly this text, or nothing is written
     * (the user typed meanwhile). [cursor]: where to put the cursor after a successful write.
     */
    fun replaceText(
        newText: String,
        rootInActiveWindow: AccessibilityNodeInfo?,
        expected: String? = null,
        cursor: Int? = null
    ): Boolean {
        return try {
            val target = currentFocusedNode ?: return false
            if (!mayRead(target)) return false
            if (expected != null) {
                val now = liveText(target)
                if (now != null && now != expected) return false
            }

            if (setText(target, newText)) {
                cachedText = newText
                cursor?.let { setCursor(target, it) }
                return true
            }

            // The remembered copy may be stale: retry on a fresh node, if it is the same field.
            val focusedNode = rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
            val success = focusedNode == target && mayRead(focusedNode) &&
                (expected == null || liveText(focusedNode).let { it == null || it == expected }) &&
                setText(focusedNode, newText)
            if (success) cursor?.let { setCursor(focusedNode, it) }
            if (focusedNode !== target) focusedNode.recycle()
            if (success) cachedText = newText
            success
        } catch (e: Exception) {
            Log.e(ServiceConstants.TAG, "❌ Error replacing text", e)
            false
        }
    }

    /**
     * Clean up resources
     */
    fun cleanup() {
        currentFocusedNode?.recycle()
        currentFocusedNode = null
        cachedText = ""
        fieldChangedOnRead = false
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

/** The node's current text after a refresh; null when it cannot be refreshed. */
private fun readLiveText(node: AccessibilityNodeInfo): String? =
    if (node.refresh()) node.text?.toString().orEmpty() else null

/** Puts the cursor at [position] (best effort: some fields ignore it). */
private fun performSetCursor(node: AccessibilityNodeInfo, position: Int) {
    val arguments = android.os.Bundle().apply {
        putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, position)
        putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, position)
    }
    node.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, arguments)
}
