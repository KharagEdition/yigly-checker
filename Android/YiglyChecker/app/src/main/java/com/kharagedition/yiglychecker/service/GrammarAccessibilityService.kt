package com.kharagedition.yiglychecker.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import com.kharagedition.yiglychecker.service.managers.BottomSheetManager
import com.kharagedition.yiglychecker.service.managers.FloatingButtonManager
import com.kharagedition.yiglychecker.service.managers.KeyboardDetector
import com.kharagedition.yiglychecker.service.managers.NodeTextHandler
import com.kharagedition.yiglychecker.service.utils.RepositoryFactory

class GrammarAccessibilityService : AccessibilityService(),
    LifecycleOwner,
    ViewModelStoreOwner,
    SavedStateRegistryOwner {

    // Lifecycle components
    private val lifecycleRegistry = LifecycleRegistry(this)
    private val store = ViewModelStore()
    private val savedStateRegistryController = SavedStateRegistryController.create(this)

    override val lifecycle: Lifecycle get() = lifecycleRegistry
    override val viewModelStore: ViewModelStore get() = store
    override val savedStateRegistry: SavedStateRegistry get() = savedStateRegistryController.savedStateRegistry

    // Managers
    private lateinit var windowManager: WindowManager
    private lateinit var prefs: SharedPreferences
    private lateinit var repository: com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
    private lateinit var keyboardDetector: KeyboardDetector
    private lateinit var floatingButtonManager: FloatingButtonManager
    private lateinit var bottomSheetManager: BottomSheetManager
    private lateinit var nodeTextHandler: NodeTextHandler

    companion object {
        private const val TAG = "GrammarService"
        private const val PREFS_NAME = "yigly_checker_prefs"
        const val KEY_SHOW_FLOATING_ASSISTANT = "show_floating_assistant"

        var isRunning = false
            private set
    }

    override fun onCreate() {
        super.onCreate()
        savedStateRegistryController.performRestore(null)
        lifecycleRegistry.currentState = Lifecycle.State.CREATED

        initializeComponents()
        Log.d(TAG, " Service created")
    }

    private fun initializeComponents() {
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        repository = RepositoryFactory.create(this)
        nodeTextHandler = NodeTextHandler()

        keyboardDetector = KeyboardDetector(
            service = this,
            onKeyboardShown = ::handleKeyboardShown,
            onKeyboardHidden = ::handleKeyboardHidden
        )

        floatingButtonManager = FloatingButtonManager(
            context = this,
            windowManager = windowManager,
            lifecycleOwner = this,
            prefs = prefs,
            onButtonClicked = ::handleButtonClicked
        )

        bottomSheetManager = BottomSheetManager(
            context = this,
            windowManager = windowManager,
            lifecycleOwner = this,
            repository = repository
        )
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isRunning = true
        lifecycleRegistry.currentState = Lifecycle.State.STARTED

        serviceInfo = AccessibilityServiceInfo().apply {
            eventTypes = AccessibilityEvent.TYPE_VIEW_FOCUSED or
                    AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED or
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
                    AccessibilityEvent.TYPE_WINDOWS_CHANGED
            feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
            flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                    AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
            notificationTimeout = 100
        }

        lifecycleRegistry.currentState = Lifecycle.State.RESUMED
        Log.d(TAG, " Service connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return

        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_FOCUSED -> handleViewFocused(event)
            AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED -> handleTextChanged(event)
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> keyboardDetector.scheduleCheck()
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> keyboardDetector.scheduleCheck()
        }
    }

    private fun handleViewFocused(event: AccessibilityEvent) {
        val source = event.source ?: return

        if (isEditableField(source)) {
            Log.d(TAG, "📝 Editable field focused")
            nodeTextHandler.updateFocusedNode(source)
            keyboardDetector.scheduleCheck()
        } else {
            Log.d(TAG, "🔍 Non-editable field focused")
            keyboardDetector.checkIfShouldHide()
        }

        source.recycle()
    }

    private fun handleTextChanged(event: AccessibilityEvent) {
        val source = event.source ?: return

        if (isEditableField(source)) {
            // Update cached text whenever user types in an editable field
            nodeTextHandler.updateCachedText(source.text?.toString() ?: "")
            Log.d(TAG, "✍️ Text changed, updated cache")
        }

        source.recycle()
    }

    private fun isEditableField(node: AccessibilityNodeInfo): Boolean {
        return node.isEditable ||
                node.className?.contains("EditText") == true ||
                node.className?.contains("TextInputEditText") == true
    }

    private fun handleKeyboardShown() {
        Log.d(TAG, "⌨️  Keyboard SHOWN")
        val showFloating = prefs.getBoolean(KEY_SHOW_FLOATING_ASSISTANT, true)
        if (showFloating && !bottomSheetManager.isVisible()) {
            floatingButtonManager.show()
        }
    }

    private fun handleKeyboardHidden() {
        Log.d(TAG, "⌨️ ❌ Keyboard HIDDEN")
        floatingButtonManager.hide()
        bottomSheetManager.hide()
        nodeTextHandler.cleanup()
        // Reset dismiss preference so FAB reappears next keyboard session
        prefs.edit().putBoolean(KEY_SHOW_FLOATING_ASSISTANT, true).apply()
    }

    private fun handleButtonClicked() {
        Log.d(TAG, "🔘 Button clicked")
        floatingButtonManager.hide()

        val text = nodeTextHandler.getText(rootInActiveWindow)
        bottomSheetManager.show(
            text = text,
            onClose = {
                if (keyboardDetector.isVisible()) {
                    floatingButtonManager.show()
                }
            },
            onTextReplaced = { newText ->
                nodeTextHandler.replaceText(newText, rootInActiveWindow)
            },
            onSetKeepOpen = { keep ->
                // Callback from UI to control sheet behavior on keyboard hide
            }
        )
    }

    override fun onInterrupt() {
        Log.d(TAG, "⚠️ Service interrupted")
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        keyboardDetector.cleanup()
        floatingButtonManager.hide()
        bottomSheetManager.hide()
        nodeTextHandler.cleanup()
        lifecycleRegistry.currentState = Lifecycle.State.DESTROYED
        Log.d(TAG, "❌ Service destroyed")
    }
}