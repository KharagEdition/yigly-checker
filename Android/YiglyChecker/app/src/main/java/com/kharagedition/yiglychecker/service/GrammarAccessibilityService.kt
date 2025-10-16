package com.kharagedition.yiglychecker.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.SharedPreferences
import android.graphics.PixelFormat
import android.graphics.Rect
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.compose.ui.platform.ComposeView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
import com.kharagedition.yiglychecker.presentation.assistant.AssistantBottomSheet
import com.kharagedition.yiglychecker.presentation.assistant.FloatingAssistantButton
import com.kharagedition.yiglychecker.ui.theme.YiglyCheckerTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

class GrammarAccessibilityService : AccessibilityService(),
    LifecycleOwner,
    ViewModelStoreOwner,
    SavedStateRegistryOwner {

    private var windowManager: WindowManager? = null
    private var floatingButtonView: View? = null
    private var bottomSheetView: ComposeView? = null
    private var buttonParams: WindowManager.LayoutParams? = null
    private var prefs: SharedPreferences? = null

    // Lifecycle
    private val lifecycleRegistry = LifecycleRegistry(this)
    private val store = ViewModelStore()
    private val savedStateRegistryController = SavedStateRegistryController.create(this)

    override val lifecycle: Lifecycle get() = lifecycleRegistry
    override val viewModelStore: ViewModelStore get() = store
    override val savedStateRegistry: SavedStateRegistry get() = savedStateRegistryController.savedStateRegistry

    // Repository - manually created since Hilt doesn't work well with AccessibilityService
    private lateinit var repository: AssistantRepositoryImpl

    // Keyboard detection state
    private var isKeyboardVisible = false
    private var currentFocusedNode: AccessibilityNodeInfo? = null
    private var keyboardCheckJob: Job? = null
    private val serviceScope = CoroutineScope(Dispatchers.Main + Job())

    // Drag state
    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f
    private var isDragging = false
    private  var capturedText: String = ""

    companion object {
        private const val TAG = "GrammarService"
        private const val PREFS_NAME = "yigly_checker_prefs"
        private const val KEY_SHOW_FLOATING_ASSISTANT = "show_floating_assistant"
        private const val KEY_BUTTON_X = "button_x_position"
        private const val KEY_BUTTON_Y = "button_y_position"
        private const val KEY_BUTTON_SIDE = "button_side"
        private const val KEYBOARD_CHECK_DELAY = 150L

        var isRunning = false
            private set
    }

    override fun onCreate() {
        super.onCreate()
        savedStateRegistryController.performRestore(null)
        lifecycleRegistry.currentState = Lifecycle.State.CREATED
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        // Initialize repository manually
        initializeRepository()

        Log.d(TAG, "✅ Service created")
    }

    private fun initializeRepository() {
        val loggingInterceptor = HttpLoggingInterceptor().apply {
            level = HttpLoggingInterceptor.Level.BODY
        }

        val okHttpClient = OkHttpClient.Builder()
            .addInterceptor(loggingInterceptor)
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        val retrofit = Retrofit.Builder()
            .baseUrl(YiglyCheckerApi.BASE_URL)
            .client(okHttpClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()

        val api = retrofit.create(YiglyCheckerApi::class.java)
        repository = AssistantRepositoryImpl(api)
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isRunning = true
        lifecycleRegistry.currentState = Lifecycle.State.STARTED

        val info = AccessibilityServiceInfo().apply {
            eventTypes = AccessibilityEvent.TYPE_VIEW_FOCUSED or
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
                    AccessibilityEvent.TYPE_WINDOWS_CHANGED

            feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
            flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                    AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
            notificationTimeout = 100
        }
        this.serviceInfo = info

        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        lifecycleRegistry.currentState = Lifecycle.State.RESUMED
        Log.d(TAG, "✅ Service connected - Ready to detect keyboard")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return

        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_FOCUSED -> {
                handleViewFocused(event)
            }
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                handleWindowStateChanged(event)
            }
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> {
                handleWindowsChanged()
            }
        }
    }

    private fun handleViewFocused(event: AccessibilityEvent) {
        val source = event.source
        if (source != null) {
            if (isEditableField(source)) {
                Log.d(TAG, "📝 Editable field focused: ${source.className}")
                currentFocusedNode?.recycle()
                currentFocusedNode = AccessibilityNodeInfo.obtain(source)

                capturedText = source.text?.toString() ?: ""
                Log.d(TAG, "📝 Captured text: '$capturedText'")

                scheduleKeyboardCheck()
            } else {
                Log.d(TAG, "🔍 Non-editable field focused")
                checkIfKeyboardShouldHide()
            }
            source.recycle()
        }
    }

    private fun handleWindowStateChanged(event: AccessibilityEvent) {
        Log.d(TAG, "🪟 Window state changed: ${event.packageName}")
        scheduleKeyboardCheck()
    }

    private fun handleWindowsChanged() {
        Log.d(TAG, "🪟 Windows changed event")
        scheduleKeyboardCheck()
    }

    private fun scheduleKeyboardCheck() {
        keyboardCheckJob?.cancel()
        keyboardCheckJob = serviceScope.launch {
            delay(KEYBOARD_CHECK_DELAY)
            checkKeyboardVisibility()
            delay(500)
            checkKeyboardVisibility()
            delay(500)
            checkKeyboardVisibility()
        }
    }

    private fun checkKeyboardVisibility() {
        try {
            val wasKeyboardVisible = isKeyboardVisible
            isKeyboardVisible = isKeyboardCurrentlyVisible()

            Log.d(TAG, "⌨️ Keyboard visibility: $isKeyboardVisible (was: $wasKeyboardVisible)")

            if (isKeyboardVisible && !wasKeyboardVisible) {
                onKeyboardShown()
            } else if (!isKeyboardVisible && wasKeyboardVisible) {
                onKeyboardHidden()
            }
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error checking keyboard visibility", e)
        }
    }

    private fun isKeyboardCurrentlyVisible(): Boolean {
        try {
            val windows = windows
            if (windows != null) {
                for (window in windows) {
                    if (window.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD) {
                        val bounds = Rect()
                        window.getBoundsInScreen(bounds)
                        val heightDp = bounds.height() / resources.displayMetrics.density
                        val isVisible = heightDp > 150
                        Log.d(TAG, "⌨️ IME window height: ${heightDp}dp, visible: $isVisible")
                        return isVisible
                    }
                }
            }
            Log.d(TAG, "⌨️ No IME window found - keyboard hidden")
            return false
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error in isKeyboardCurrentlyVisible", e)
        }
        return false
    }

    private fun onKeyboardShown() {
        Log.d(TAG, "⌨️ ✅ Keyboard SHOWN - Showing floating button")
        val showFloating = prefs?.getBoolean(KEY_SHOW_FLOATING_ASSISTANT, true) ?: true
        if (showFloating && bottomSheetView == null) {
            showFloatingButton()
        }
    }

    private fun onKeyboardHidden() {
        Log.d(TAG, "⌨️ ❌ Keyboard HIDDEN - Hiding floating button and bottom sheet")
        hideFloatingButton()
        hideBottomSheet()
        currentFocusedNode?.recycle()
        currentFocusedNode = null
        capturedText = "" // Clear cached text
    }

    private fun checkIfKeyboardShouldHide() {
        serviceScope.launch {
            delay(200)
            if (!isKeyboardCurrentlyVisible() && isKeyboardVisible) {
                isKeyboardVisible = false
                onKeyboardHidden()
            }
        }
    }

    private fun isEditableField(node: AccessibilityNodeInfo): Boolean {
        return node.isEditable ||
                node.className?.contains("EditText") == true ||
                node.className?.contains("TextInputEditText") == true
    }

    override fun onInterrupt() {
        Log.d(TAG, "⚠️ Service interrupted")
    }

    private fun showFloatingButton() {
        if (floatingButtonView != null) {
            Log.d(TAG, "🎈 Button already visible")
            return
        }

        try {
            val metrics = resources.displayMetrics
            val screenWidth = metrics.widthPixels
            val screenHeight = metrics.heightPixels

            val savedY = prefs?.getInt(KEY_BUTTON_Y, (screenHeight * 0.6f).toInt())
                ?: (screenHeight * 0.6f).toInt()
            val savedSide = prefs?.getString(KEY_BUTTON_SIDE, "right") ?: "right"

            val xPos = if (savedSide == "left") {
                20
            } else {
                screenWidth - 200
            }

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

            floatingButtonView = ComposeView(this).apply {
                setViewTreeLifecycleOwner(this@GrammarAccessibilityService)
                setViewTreeViewModelStoreOwner(this@GrammarAccessibilityService)
                setViewTreeSavedStateRegistryOwner(this@GrammarAccessibilityService)

                setContent {
                    YiglyCheckerTheme {
                        FloatingAssistantButton()
                    }
                }

                setOnTouchListener { _, event ->
                    when (event.action) {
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

                            if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
                                isDragging = true
                                buttonParams?.let { params ->
                                    params.x = (initialX + deltaX).toInt()
                                    params.y = (initialY + deltaY).toInt()
                                    windowManager?.updateViewLayout(this, params)
                                }
                            }
                            true
                        }
                        MotionEvent.ACTION_UP -> {
                            if (isDragging) {
                                snapToNearestSide()
                            } else {
                                Log.d(TAG, "🔘 Button clicked - Opening bottom sheet")
                                hideFloatingButton()
                                showBottomSheet()
                            }
                            isDragging = false
                            true
                        }
                        else -> false
                    }
                }
            }

            windowManager?.addView(floatingButtonView, buttonParams)
            Log.d(TAG, "🎈 ✅ Floating button shown at position: x=$xPos, y=$savedY, side=$savedSide")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error showing floating button", e)
        }
    }

    private fun snapToNearestSide() {
        try {
            val metrics = resources.displayMetrics
            val screenWidth = metrics.widthPixels
            val screenHeight = metrics.heightPixels

            buttonParams?.let { params ->
                val buttonCenterX = params.x + 30.dpToPx
                val isLeftCloser = buttonCenterX < screenWidth / 2
                val targetX = if (isLeftCloser) 20 else screenWidth - 200
                val targetY = params.y.coerceIn(0, screenHeight - 200)

                serviceScope.launch {
                    val startX = params.x
                    val startY = params.y
                    val steps = 20

                    for (i in 1..steps) {
                        val progress = i.toFloat() / steps
                        val currentX = startX + ((targetX - startX) * progress).toInt()
                        val currentY = startY + ((targetY - startY) * progress).toInt()

                        params.x = currentX
                        params.y = currentY
                        windowManager?.updateViewLayout(floatingButtonView, params)
                        delay(10)
                    }

                    params.x = targetX
                    params.y = targetY
                    windowManager?.updateViewLayout(floatingButtonView, params)

                    val side = if (isLeftCloser) "left" else "right"
                    prefs?.edit()?.apply {
                        putInt(KEY_BUTTON_Y, targetY)
                        putString(KEY_BUTTON_SIDE, side)
                        apply()
                    }

                    Log.d(TAG, "📍 Button snapped to $side side at Y=$targetY")
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error snapping to side", e)
        }
    }

    private val Int.dpToPx: Int
        get() = (this * resources.displayMetrics.density).toInt()

    private fun hideFloatingButton() {
        floatingButtonView?.let {
            try {
                windowManager?.removeView(it)
                floatingButtonView = null
                Log.d(TAG, "🎈 ❌ Floating button hidden")
            } catch (e: Exception) {
                Log.e(TAG, "❌ Error hiding button", e)
            }
        }
    }

    private fun showBottomSheet() {
        if (bottomSheetView != null) {
            Log.d(TAG, "📋 Bottom sheet already visible")
            return
        }

        try {

            val textToPass = getTextFromFocusedNode()
            Log.d(TAG, "📋 Opening bottom sheet with text: '$textToPass'")

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            )

            bottomSheetView = ComposeView(this).apply {
                setViewTreeLifecycleOwner(this@GrammarAccessibilityService)
                setViewTreeViewModelStoreOwner(this@GrammarAccessibilityService)
                setViewTreeSavedStateRegistryOwner(this@GrammarAccessibilityService)

                setContent {
                    YiglyCheckerTheme {
                        AssistantBottomSheet(
                            inputText = textToPass,
                            repository = repository,
                            onClose = {
                                hideBottomSheet()
                                if (isKeyboardVisible) {
                                    showFloatingButton()
                                }
                            },
                            onTextReplaced = { newText ->
                                replaceTextInFocusedNode(newText)
                            }
                        )
                    }
                }
            }

            windowManager?.addView(bottomSheetView, params)
            Log.d(TAG, "📋 ✅ Bottom sheet shown successfully")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error showing bottom sheet", e)
        }
    }

    private fun getTextFromFocusedNode(): String {
        return try {
            // Try to get fresh text from current node
            val freshText = currentFocusedNode?.text?.toString()

            if (!freshText.isNullOrEmpty()) {
                capturedText = freshText
                Log.d(TAG, "✅ Got fresh text from node: '$freshText'")
                return freshText
            }

            // Fallback to cached text
            if (capturedText.isNotEmpty()) {
                Log.d(TAG, "⚠️ Using cached text: '$capturedText'")
                return capturedText
            }

            // Last resort: try to find focused node in window
            val rootNode = rootInActiveWindow
            if (rootNode != null) {
                val focusedNode = rootNode.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                if (focusedNode != null) {
                    val text = focusedNode.text?.toString() ?: ""
                    focusedNode.recycle()
                    rootNode.recycle()
                    Log.d(TAG, "✅ Got text from root search: '$text'")
                    return text
                }
                rootNode.recycle()
            }

            Log.w(TAG, "⚠️ No text found - returning empty string")
            ""
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error getting text from focused node", e)
            capturedText
        }
    }

    private fun replaceTextInFocusedNode(newText: String) {
        try {
            var success = false

            // Try with cached node first
            currentFocusedNode?.let { node ->
                val arguments = android.os.Bundle().apply {
                    putCharSequence(
                        AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                        newText
                    )
                }
                success = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
                if (success) {
                    Log.d(TAG, "✅ Text replaced successfully via cached node")
                    capturedText = newText // Update cache
                    return
                }
            }

            // Fallback: Find focused node again
            if (!success) {
                val rootNode = rootInActiveWindow
                if (rootNode != null) {
                    val focusedNode = rootNode.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                    if (focusedNode != null) {
                        val arguments = android.os.Bundle().apply {
                            putCharSequence(
                                AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                                newText
                            )
                        }
                        success = focusedNode.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
                        focusedNode.recycle()

                        if (success) {
                            Log.d(TAG, "✅ Text replaced successfully via root search")
                            capturedText = newText // Update cache
                        } else {
                            Log.w(TAG, "⚠️ Text replacement returned false")
                        }
                    }
                    rootNode.recycle()
                }
            }

            if (!success) {
                Log.w(TAG, "⚠️ Failed to replace text")
            }
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error replacing text in focused node", e)
        }
    }

    private fun hideBottomSheet() {
        bottomSheetView?.let {
            try {
                windowManager?.removeView(it)
                bottomSheetView = null
                Log.d(TAG, "📋 ❌ Bottom sheet hidden")
            } catch (e: Exception) {
                Log.e(TAG, "❌ Error hiding bottom sheet", e)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        keyboardCheckJob?.cancel()
        hideFloatingButton()
        hideBottomSheet()
        currentFocusedNode?.recycle()
        lifecycleRegistry.currentState = Lifecycle.State.DESTROYED
        Log.d(TAG, "❌ Service destroyed")
    }
}