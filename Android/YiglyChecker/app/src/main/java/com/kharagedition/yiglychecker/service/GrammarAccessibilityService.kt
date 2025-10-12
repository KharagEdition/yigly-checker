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
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import com.kharagedition.yiglychecker.ui.theme.YiglyCheckerTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.text.toInt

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

    companion object {
        private const val TAG = "GrammarService"
        private const val PREFS_NAME = "yigly_checker_prefs"
        private const val KEY_SHOW_FLOATING_ASSISTANT = "show_floating_assistant"
        private const val KEY_BUTTON_X = "button_x_position"
        private const val KEY_BUTTON_Y = "button_y_position"
        private const val KEY_BUTTON_SIDE = "button_side" // "left" or "right"
        private const val KEYBOARD_CHECK_DELAY = 150L

        var isRunning = false
            private set
    }

    override fun onCreate() {
        super.onCreate()
        savedStateRegistryController.performRestore(null)
        lifecycleRegistry.currentState = Lifecycle.State.CREATED
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        Log.d(TAG, "✅ Service created")
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isRunning = true
        lifecycleRegistry.currentState = Lifecycle.State.STARTED

        val info = AccessibilityServiceInfo().apply {
            // Listen to key events: focus changes and window changes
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

                // Delay checking for keyboard to allow it to fully appear
                scheduleKeyboardCheck()
            } else {
                Log.d(TAG, "🔍 Non-editable field focused")
                // If we focus on a non-editable field, keyboard might be hiding
                checkIfKeyboardShouldHide()
            }
            source.recycle()
        }
    }

    private fun handleWindowStateChanged(event: AccessibilityEvent) {
        Log.d(TAG, "🪟 Window state changed: ${event.packageName}")

        // Check keyboard visibility after window state changes
        scheduleKeyboardCheck()
    }

    private fun handleWindowsChanged() {
        Log.d(TAG, "🪟 Windows changed event")

        // This is triggered when keyboard appears/disappears
        scheduleKeyboardCheck()
    }

    private fun scheduleKeyboardCheck() {
        // Cancel previous check
        keyboardCheckJob?.cancel()

        // Schedule new check with delay to ensure keyboard is fully rendered
        keyboardCheckJob = serviceScope.launch {
            delay(KEYBOARD_CHECK_DELAY)
            checkKeyboardVisibility()

            // Schedule periodic checks to catch keyboard hiding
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
                // Keyboard just appeared
                onKeyboardShown()
            } else if (!isKeyboardVisible && wasKeyboardVisible) {
                // Keyboard just hidden
                onKeyboardHidden()
            }
        } catch (e: Exception) {
            Log.e(TAG, "❌ Error checking keyboard visibility", e)
        }
    }

    private fun isKeyboardCurrentlyVisible(): Boolean {
        try {
            // Primary method: Check for IME window with proper bounds
            val windows = windows
            if (windows != null) {
                for (window in windows) {
                    if (window.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD) {
                        val bounds = Rect()
                        window.getBoundsInScreen(bounds)

                        // Keyboard is visible if it has a reasonable height (>150dp)
                        val heightDp = bounds.height() / resources.displayMetrics.density
                        val isVisible = heightDp > 150
                        Log.d(TAG, "⌨️ IME window height: ${heightDp}dp, visible: $isVisible")
                        return isVisible
                    }
                }
            }

            // If no IME window found, keyboard is definitely not visible
            Log.d(TAG, "⌨️ No IME window found - keyboard hidden")
            return false

        } catch (e: Exception) {
            Log.e(TAG, "❌ Error in isKeyboardCurrentlyVisible", e)
        }

        return false
    }

    private fun findEditableWithFocus(node: AccessibilityNodeInfo): Boolean {
        if (node.isFocused && isEditableField(node)) {
            return true
        }

        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                val found = findEditableWithFocus(child)
                child.recycle()
                if (found) return true
            }
        }

        return false
    }

    private fun onKeyboardShown() {
        Log.d(TAG, "⌨️ ✅ Keyboard SHOWN - Showing floating button")
        val showFloating = prefs?.getBoolean(KEY_SHOW_FLOATING_ASSISTANT, true) ?: true
        if (showFloating && bottomSheetView == null) { // Only show if sheet is not open
            showFloatingButton()
        }
    }

    private fun onKeyboardHidden() {
        Log.d(TAG, "⌨️ ❌ Keyboard HIDDEN - Hiding floating button and bottom sheet")
        hideFloatingButton()
        hideBottomSheet() // Also hide bottom sheet when keyboard closes
        currentFocusedNode?.recycle()
        currentFocusedNode = null
    }

    private fun checkIfKeyboardShouldHide() {
        serviceScope.launch {
            delay(200) // Give time for focus to settle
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

            // Get saved position or use default
            val savedY = prefs?.getInt(KEY_BUTTON_Y, (screenHeight * 0.6f).toInt())
                ?: (screenHeight * 0.6f).toInt()
            val savedSide = prefs?.getString(KEY_BUTTON_SIDE, "right") ?: "right"

            // Calculate X based on saved side (edge of screen)
            val xPos = if (savedSide == "left") {
                20 // 20px from left edge
            } else {
                screenWidth - 200 // Near right edge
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
                                // Snap to nearest side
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
                // Get current center position of button
                val buttonCenterX = params.x + 30.dpToPx // 30dp is half of 60dp button width

                // Determine which side is closer
                val isLeftCloser = buttonCenterX < screenWidth / 2

                // Snap to the nearest edge with animation effect
                val targetX = if (isLeftCloser) {
                    20 // Left edge
                } else {
                    screenWidth - 200 // Right edge
                }

                // Constrain Y position to screen bounds
                val targetY = params.y.coerceIn(0, screenHeight - 200)

                // Animate to target position
                serviceScope.launch {
                    val startX = params.x
                    val startY = params.y
                    val duration = 200L
                    val steps = 20

                    for (i in 1..steps) {
                        val progress = i.toFloat() / steps
                        val currentX = startX + ((targetX - startX) * progress).toInt()
                        val currentY = startY + ((targetY - startY) * progress).toInt()

                        params.x = currentX
                        params.y = currentY
                        windowManager?.updateViewLayout(floatingButtonView, params)

                        delay(duration / steps)
                    }

                    // Final position
                    params.x = targetX
                    params.y = targetY
                    windowManager?.updateViewLayout(floatingButtonView, params)

                    // Save position to preferences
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
                        DraggableBottomSheet(
                            onClose = {
                                hideBottomSheet()
                                // Show button again after closing sheet if keyboard is still visible
                                if (isKeyboardVisible) {
                                    showFloatingButton()
                                }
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

@Composable
fun FloatingAssistantButton() {
    var isPressed by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .size(40.dp)
            .shadow(if (isPressed) 4.dp else 3.dp, CircleShape)
            .background(
                color = if (isPressed) Color(0xFF00B849) else Color(0xFF00C853),
                shape = CircleShape
            ),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            Icons.Default.Edit,
            contentDescription = "Writing Assistant",
            tint = Color.White,
            modifier = Modifier.size(18.dp)
        )
    }
}

@Composable
fun DraggableBottomSheet(onClose: () -> Unit) {
    var sheetHeight by remember { mutableFloatStateOf(0.5f) }
    var dragOffset by remember { mutableFloatStateOf(0f) }
    var isVisible by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        isVisible = true
    }

    val animatedHeight by animateFloatAsState(
        targetValue = if (isVisible) sheetHeight else 0f,
        animationSpec = tween(durationMillis = 300),
        label = "sheetHeight"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.5f * animatedHeight))
            .pointerInput(Unit) {
                // Detect taps on backdrop to close
                detectVerticalDragGestures(
                    onDragEnd = { },
                    onVerticalDrag = { _, _ -> }
                )
            }
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(animatedHeight)
                .align(Alignment.BottomCenter)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                    .background(Color.White)
                    .pointerInput(Unit) {
                        detectVerticalDragGestures(
                            onDragEnd = {
                                when {
                                    // Swipe up to expand
                                    dragOffset < -200 && sheetHeight < 0.9f -> sheetHeight = 1.0f
                                    // Swipe down to half
                                    dragOffset > 200 && sheetHeight > 0.6f -> sheetHeight = 0.5f
                                    // Swipe down to close
                                    dragOffset > 300 && sheetHeight <= 0.6f -> {
                                        isVisible = false
                                        kotlinx.coroutines.MainScope().launch {
                                            kotlinx.coroutines.delay(300)
                                            onClose()
                                        }
                                    }
                                }
                                dragOffset = 0f
                            },
                            onVerticalDrag = { _, dragAmount ->
                                dragOffset += dragAmount
                                val newHeight = (sheetHeight - dragAmount / 2000f).coerceIn(0.3f, 1.0f)
                                sheetHeight = newHeight
                            }
                        )
                    }
            ) {
                // Drag Handle
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Surface(
                        modifier = Modifier
                            .width(50.dp)
                            .height(5.dp),
                        color = Color.Gray.copy(alpha = 0.3f),
                        shape = RoundedCornerShape(3.dp)
                    ) {}
                }

                // Header
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "Writing Assistant",
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Black
                        )
                        Text(
                            text = if (sheetHeight > 0.9f) "Full Screen Mode" else "Drag up to expand",
                            fontSize = 12.sp,
                            color = Color.Gray
                        )
                    }

                    IconButton(onClick = {
                        isVisible = false
                        kotlinx.coroutines.MainScope().launch {
                            kotlinx.coroutines.delay(300)
                            onClose()
                        }
                    }) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = "Close",
                            tint = Color.Gray
                        )
                    }
                }

                HorizontalDivider(
                    modifier = Modifier.padding(vertical = 12.dp),
                    color = Color.Gray.copy(alpha = 0.2f)
                )

                // Content Area
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .padding(20.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            Icons.Default.Check,
                            contentDescription = null,
                            tint = Color(0xFF00C853),
                            modifier = Modifier.size(64.dp)
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Writing Assistant Ready",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Black
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Grammar suggestions will appear here",
                            fontSize = 14.sp,
                            color = Color.Gray
                        )
                        Spacer(modifier = Modifier.height(24.dp))
                        Text(
                            text = "• Drag the handle to resize\n• Swipe down to close\n• Tap buttons below for quick actions",
                            fontSize = 12.sp,
                            color = Color.Gray.copy(alpha = 0.7f)
                        )
                    }
                }

                // Action Buttons
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(20.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    OutlinedButton(
                        onClick = { sheetHeight = if (sheetHeight > 0.7f) 0.5f else 1.0f },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(
                            if (sheetHeight > 0.7f) Icons.Default.KeyboardArrowDown else Icons.Default.KeyboardArrowUp,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(if (sheetHeight > 0.7f) "Half" else "Full")
                    }
                    Button(
                        onClick = {
                            isVisible = false
                            kotlinx.coroutines.MainScope().launch {
                                kotlinx.coroutines.delay(300)
                                onClose()
                            }
                        },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF00C853)),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text("Close", color = Color.White)
                    }
                }
            }
        }
    }
}