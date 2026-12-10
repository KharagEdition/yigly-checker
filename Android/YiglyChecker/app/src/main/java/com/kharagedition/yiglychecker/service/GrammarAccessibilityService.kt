package com.kharagedition.yiglychecker.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.util.Log
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Toast
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import com.google.gson.Gson
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.assistant.rules.DeviceRules
import com.kharagedition.yiglychecker.MainActivity
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.assistant.PillState
import com.kharagedition.yiglychecker.data.local.AccountData
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.KeyboardField
import com.kharagedition.yiglychecker.data.repository.DemoAssistantRepository
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import com.kharagedition.yiglychecker.data.repository.QuotaRefresh
import com.kharagedition.yiglychecker.service.managers.BottomSheetManager
import com.kharagedition.yiglychecker.service.managers.FloatingButtonManager
import com.kharagedition.yiglychecker.service.managers.KeyboardDetector
import com.kharagedition.yiglychecker.service.managers.NodeTextHandler
import com.kharagedition.yiglychecker.service.utils.RepositoryFactory
import com.kharagedition.yiglychecker.service.utils.RulesUploads
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import com.kharagedition.yiglychecker.utils.withAppLocale

/**
 * Runs while the accessibility service is on. Watches the text field you are typing in, keeps a
 * [CheckSession] for it, and shows the floating pill and the assistant sheet over the other app.
 *
 * Yigly stays off in: password fields, apps you blocked, bank and payment apps, any screen that
 * shows a password or PIN field, and (in release builds) its own screens ([FieldPolicy],
 * [ScreenPolicy]).
 *
 * What it asks Android for is listed in `res/xml/accessibility_service_config.xml`. It never taps,
 * swipes or presses keys in another app: the only actions are "set text" and "set cursor" on the
 * field the user asked it to fix ([NodeTextHandler]).
 */
class GrammarAccessibilityService : AccessibilityService(),
    LifecycleOwner,
    ViewModelStoreOwner,
    SavedStateRegistryOwner {

    private val lifecycleRegistry = LifecycleRegistry(this)
    private val store = ViewModelStore()
    private val savedStateRegistryController = SavedStateRegistryController.create(this)

    override val lifecycle: Lifecycle get() = lifecycleRegistry
    override val viewModelStore: ViewModelStore get() = store
    override val savedStateRegistry: SavedStateRegistry get() = savedStateRegistryController.savedStateRegistry

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private lateinit var windowManager: WindowManager
    private lateinit var prefs: SharedPreferences
    private lateinit var overlayPrefs: OverlayPreferences
    private lateinit var appPrefs: AppPreferences
    private lateinit var keyboardDetector: KeyboardDetector
    private lateinit var floatingButtonManager: FloatingButtonManager
    private lateinit var bottomSheetManager: BottomSheetManager
    private lateinit var nodeTextHandler: NodeTextHandler
    private lateinit var session: CheckSession
    private lateinit var controller: AssistantController
    private lateinit var pillState: PillState
    private lateinit var quotaRefresh: QuotaRefresh

    private val settings = MutableStateFlow(OverlaySettings())
    private val settingsFlow: StateFlow<OverlaySettings> get() = settings.asStateFlow()

    /** Package of the app whose text field has focus (not the keyboard app). */
    private var currentPackage: String? = null

    /** False in password fields and in apps Yigly must not read (see [FieldPolicy]). */
    private var fieldAllowed = true

    /** False while the screen in front is one Yigly stays off on (see [ScreenPolicy]). */
    private var screenAllowed = true

    /** The pill was dropped on the X: stay hidden until the keyboard closes. */
    private var hiddenForSession = false

    companion object {
        private const val TAG = "GrammarService"
        private const val PREFS_NAME = "yigly_checker_prefs"

        /** Extra on the intent that opens the app, naming the screen to show. */
        const val EXTRA_DESTINATION = "destination"
        const val DESTINATION_ACCOUNT = "account"

        var isRunning = false
            private set
    }

    override fun onCreate() {
        super.onCreate()
        savedStateRegistryController.performRestore(null)
        lifecycleRegistry.currentState = Lifecycle.State.CREATED
        initializeComponents()
    }

    private fun initializeComponents() {
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        overlayPrefs = OverlayPreferences(prefs)
        appPrefs = AppPreferences(applicationContext, Gson())
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        nodeTextHandler = NodeTextHandler(mayRead = ::mayRead)

        // Debug builds can answer with canned results, so the assistant can be tried without signing in.
        val repository: AssistantRepository =
            if (BuildConfig.DEBUG && overlayPrefs.useDemoBackend) DemoAssistantRepository()
            else PlanLimitedAssistantRepository(
                RepositoryFactory.create(this),
                onExtrasUsedUp = { refusal -> appPrefs.cachedQuota?.let { appPrefs.cachedQuota = it.withExtrasUsedUp(refusal) } }
            ) { appPrefs.cachedQuota }

        settings.value = overlayPrefs.read()
        session = CheckSession(
            repository, serviceScope, events = Analytics, instant = DeviceRules.forSession(this, repository),
            // Only fields FieldPolicy lets the service read reach the session (never a password field).
            dictionary = PersonalDictionary.shared(this),
            // The rules' final reading of a field, when signed in and online. Not with the demo backend.
            rulesUpload = if (BuildConfig.DEBUG && overlayPrefs.useDemoBackend) null else RulesUploads.shared(this)
        ).also {
            it.autoCheck = settings.value.checkWhileTyping
            it.instantRules = settings.value.checkWhileTyping
        }
        controller = AssistantController(
            repository = repository,
            session = session,
            scope = serviceScope,
            isPaid = { appPrefs.cachedQuota?.isPremium() == true },
            extrasLocked = { appPrefs.cachedQuota?.extrasLimit() },
            startMode = { RewriteMode.fromStyle(appPrefs.cachedProfile?.preferences?.rewriteStyle) },
            translateTo = { appPrefs.cachedProfile?.preferences?.translateTo },
            voiceSample = { appPrefs.cachedProfile?.preferences?.voiceSample },
            events = Analytics,
            screen = AssistantController.SCREEN_ASSISTANT,
            feedback = Analytics.feedbackSession(serviceScope)
        )
        pillState = PillState(session, serviceScope, undoEnabled = { settings.value.showUndo })
        quotaRefresh = QuotaRefresh(
            serviceScope,
            fetch = { RepositoryFactory.fetchQuota(applicationContext) },
            save = { appPrefs.cachedQuota = it }
        )

        keyboardDetector = KeyboardDetector(
            service = this,
            onKeyboardShown = ::handleKeyboardShown,
            onKeyboardHidden = ::handleKeyboardHidden,
            // Also after every window change: the app in front may be another one now.
            onChecked = {
                if (::floatingButtonManager.isInitialized) {
                    floatingButtonManager.fitAboveKeyboard()
                    refreshPill()
                }
            }
        )

        floatingButtonManager = FloatingButtonManager(
            context = this,
            windowManager = windowManager,
            lifecycleOwner = this,
            prefs = prefs,
            pillContent = pillState.content,
            hasText = session.state
                .map { it.text.isNotBlank() }
                .stateIn(serviceScope, SharingStarted.Eagerly, false),
            settings = settingsFlow,
            themeMode = { appPrefs.themeMode },
            onClicked = ::handlePillClicked,
            onDroppedOnX = ::handleDroppedOnX,
            undoOffer = pillState.undo,
            onUndo = { session.undo()?.let(::writeToField) },
            onRedo = { session.redo()?.let(::writeToField) },
            keyboardTop = { keyboardDetector.keyboardTop }
        )

        bottomSheetManager = BottomSheetManager(
            context = this,
            windowManager = windowManager,
            lifecycleOwner = this,
            controller = controller,
            themeMode = { appPrefs.themeMode }
        )

        // Signing out in the app closes the sheet and forgets the text, results and plan refusals.
        serviceScope.launch {
            AccountData.signOuts.drop(1).collect {
                bottomSheetManager.hide()
                controller.forgetAccount()
                (repository as? PlanLimitedAssistantRepository)?.forgetAccount()
                refreshPill()
            }
        }

        // Settings changed in the app reach the pill straight away.
        serviceScope.launch {
            overlayPrefs.changes.collect {
                settings.value = it
                session.autoCheck = it.checkWhileTyping
                session.instantRules = it.checkWhileTyping
                refreshPill()
            }
        }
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
    }

    // ── Events ───────────────────────────────────────────────────────────

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        // While the feedback sheet is open, focus and typing are in its comment box (our own window),
        // and the other app's keyboard is meant to be gone: none of it is the user's text.
        if (::bottomSheetManager.isInitialized && bottomSheetManager.isFeedbackOpen()) return
        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_FOCUSED -> handleViewFocused(event)
            AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED -> handleTextChanged(event)
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> keyboardDetector.scheduleCheck()
        }
    }

    private fun handleViewFocused(event: AccessibilityEvent) {
        val source = event.source ?: return
        if (isEditableField(source)) {
            currentPackage = source.packageName?.toString()
            fieldAllowed = mayRead(source)
            // Looked at before the field is read: a sign-in screen's other fields are not read either.
            // No answer: the field rules alone decide, as before this rule existed.
            screenAllowed = !fieldAllowed || lookAtScreen(ScreenPolicy.Focus.READABLE) != false
            if (fieldAllowed && screenAllowed) {
                val newField = nodeTextHandler.updateFocusedNode(source)
                val text = nodeTextHandler.currentText()
                if (newField) session.fieldChanged(text) else session.setText(text)
            } else {
                // Never read or send anything typed in a password field, a blocked app or on a
                // screen with a password field.
                forgetField()
            }
            keyboardDetector.scheduleCheck()
            refreshPill(look = false)
        } else {
            keyboardDetector.checkIfShouldHide()
        }
        source.recycle()
    }

    private fun handleTextChanged(event: AccessibilityEvent) {
        val source = event.source ?: return
        if (isEditableField(source)) {
            if (!mayRead(source)) {
                // Also catches a password switched to "show" after focus, and an app blocked meanwhile.
                if (fieldAllowed) {
                    fieldAllowed = false
                    forgetField()
                    refreshPill(look = false)
                }
                source.recycle()
                return
            }
            // A field there was no focus event for: look at the screen before reading it. Not on
            // every key typed on a screen already refused (the next focus or window change looks
            // again), unless the field is in another app.
            val pkg = source.packageName?.toString()
            if (!nodeTextHandler.isCurrent(source) && (screenAllowed || pkg != currentPackage)) {
                currentPackage = pkg
                screenAllowed = lookAtScreen(ScreenPolicy.Focus.READABLE) != false
                if (!screenAllowed) {
                    forgetField()
                    refreshPill(look = false)
                }
            }
            if (!screenAllowed) {
                source.recycle()
                return
            }
            // Placeholder ("Type a message") is not the user's text.
            val text = NodeTextHandler.actualText(source)
            // Text changed in a field of another app without a focus event: blocking (the X) and
            // the pill rules use that app (set above), not the last focused one.
            val newField = nodeTextHandler.follow(source)
            nodeTextHandler.updateCachedText(text)
            // Our own write-backs arrive here too; the session ignores text it already has.
            if (newField) session.fieldChanged(text) else session.setText(text)
            controller.onTextChanged()
        }
        source.recycle()
    }

    private fun mayRead(node: AccessibilityNodeInfo): Boolean {
        val pkg = node.packageName?.toString()
        return FieldPolicy.mayRead(
            packageName = pkg,
            ownPackage = packageName,
            isDebug = BuildConfig.DEBUG,
            blockedPackages = emptySet(),
            isPassword = node.isPassword,
            inputType = node.inputType,
            viewId = node.viewIdResourceName,
            keyboardPrivacy = KeyboardField.privacyFor(pkg),
            blocked = settings.value::isBlocked
        )
    }

    /**
     * Asks [ScreenPolicy] about the app window in front. [knownFocus]: the caller holds the focused
     * field and [FieldPolicy] allowed it; otherwise the focused field is looked up, and when it is
     * a text field [currentPackage] and [fieldAllowed] follow it. In a blocked app nothing beyond
     * the window's package name is asked for.
     *
     * Null when there is no answer: no app window has input focus (the notification shade, Yigly's
     * own sheet) or it cannot be read. The caller then keeps what it knew.
     */
    private fun lookAtScreen(knownFocus: ScreenPolicy.Focus? = null): Boolean? = try {
        // The root is ours to recycle (before API 33 an unrecycled node stays out of the pool).
        @Suppress("DEPRECATION")
        ScreenPolicy.withRoot(appWindowInFront(), Build.VERSION.SDK_INT, release = { it.recycle() }) { root ->
            val foreground = root?.packageName?.toString()
            val blocked = settings.value::isBlocked
            when {
                root == null || foreground == null -> null
                blocked(foreground) -> false
                else -> {
                    val focus = knownFocus ?: liveFocus(root)
                    ScreenPolicy.allows(
                        foreground = foreground,
                        fieldPackage = currentPackage,
                        focus = focus,
                        passwordOnScreen = showsPasswordField(root),
                        blocked = blocked
                    )
                }
            }
        }
    } catch (e: Exception) {
        Log.w(TAG, "Could not look at the screen", e)
        null
    }

    /**
     * Root of the app window that has input focus: never the keyboard's window, the pill, the
     * sheet or a system window, whichever of them the user touched last.
     */
    private fun appWindowInFront(): AccessibilityNodeInfo? =
        windows?.firstOrNull { it.isFocused && it.type == AccessibilityWindowInfo.TYPE_APPLICATION }?.root

    /** The text field with input focus in [root]'s window, judged by [FieldPolicy]. */
    private fun liveFocus(root: AccessibilityNodeInfo): ScreenPolicy.Focus {
        val node = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return ScreenPolicy.Focus.NONE
        if (!isEditableField(node)) {
            node.recycle()
            return ScreenPolicy.Focus.NONE
        }
        val pkg = node.packageName?.toString()
        // A field of another app than the last one read: nothing read there is kept.
        if (pkg != currentPackage) {
            currentPackage = pkg
            forgetField()
        }
        fieldAllowed = mayRead(node)
        node.recycle()
        return if (fieldAllowed) ScreenPolicy.Focus.READABLE else ScreenPolicy.Focus.REFUSED
    }

    /** A password or PIN field the user can see in [root]'s window. Asks each node only for that. */
    private fun showsPasswordField(root: AccessibilityNodeInfo): Boolean = ScreenPolicy.hasPasswordField(
        root = root,
        childCount = { it.childCount },
        child = { node, i -> node.getChild(i) },
        isPassword = { it.isVisibleToUser && (it.isPassword || FieldPrivacy.isPasswordType(it.inputType)) },
        release = { it.recycle() }
    )

    /** Drops whatever was read from the field, so nothing of it can be checked or sent. */
    private fun forgetField() {
        nodeTextHandler.cleanup()
        // Nothing read from it is uploaded either.
        session.reset(upload = null)
        controller.onTextChanged()
    }

    private fun isEditableField(node: AccessibilityNodeInfo): Boolean =
        node.isEditable ||
                node.className?.contains("EditText") == true ||
                node.className?.contains("TextInputEditText") == true

    // ── Keyboard ─────────────────────────────────────────────────────────

    private fun handleKeyboardShown() = refreshPill()

    private fun handleKeyboardHidden() {
        if (bottomSheetManager.isFeedbackOpen()) return
        floatingButtonManager.hide()
        bottomSheetManager.hide()
        nodeTextHandler.cleanup()
        session.reset()
        controller.onTextChanged()
        hiddenForSession = false
        fieldAllowed = true
        screenAllowed = true
    }

    /**
     * Shows or hides the pill according to the settings and where the user is typing. [look]: ask
     * [ScreenPolicy] about the screen in front first (false when the caller just did).
     */
    private fun refreshPill(look: Boolean = true) {
        val s = settings.value
        val wanted = s.assistantEnabled &&
                keyboardDetector.isVisible() &&
                !hiddenForSession &&
                !bottomSheetManager.isVisible()
        if (wanted && look) {
            val was = screenAllowed
            screenAllowed = lookAtScreen() ?: was
            // Nothing read before the screen changed is kept, checked or sent.
            if (was && !screenAllowed) forgetField()
        }
        val pkg = currentPackage
        val allowed = wanted &&
                fieldAllowed &&
                screenAllowed &&
                (pkg == null || ((BuildConfig.DEBUG || pkg != packageName) && !s.isBlocked(pkg)))

        if (allowed) {
            if (!floatingButtonManager.isShowing()) Analytics.track("assistant_pill_shown", screen = AssistantController.SCREEN_ASSISTANT)
            floatingButtonManager.show()
        } else {
            floatingButtonManager.hide()
        }
    }

    // ── Pill and sheet ───────────────────────────────────────────────────

    private fun handlePillClicked() {
        // The screen may have changed since the pill was shown (a password field appeared).
        if (screenAllowed && lookAtScreen() == false) {
            screenAllowed = false
            forgetField()
            refreshPill(look = false)
        }
        if (!fieldAllowed || !screenAllowed) return
        Analytics.track("assistant_pill_opened", screen = AssistantController.SCREEN_ASSISTANT)
        if (!(BuildConfig.DEBUG && overlayPrefs.useDemoBackend)) quotaRefresh.refresh()
        val text = nodeTextHandler.getText(rootInActiveWindow)
        if (nodeTextHandler.takeFieldChange()) session.fieldChanged(text) else session.setText(text)
        floatingButtonManager.hide()
        controller.onSheetOpened(AssistantTab.REVIEW)
        bottomSheetManager.show(
            onWriteText = ::applyEditToField,
            onUpgrade = ::openPlans,
            onClosed = ::refreshPill
        )
    }

    private fun writeToField(text: String) {
        nodeTextHandler.replaceText(text, rootInActiveWindow)
    }

    /**
     * A fix, Accept all or Use from the sheet: written only if the field still holds the text it was
     * made on, and the session marks it done only when the field took it. Accessibility can only set
     * a field's whole text, so the cursor is put back after the changed span.
     */
    private fun applyEditToField(edit: com.kharagedition.yiglychecker.assistant.TextEdit): Boolean =
        nodeTextHandler.replaceText(edit.after, rootInActiveWindow, expected = edit.before, cursor = edit.start + edit.replacement.length)

    private fun handleDroppedOnX() {
        val pkg = currentPackage
        if (pkg != null && pkg != packageName) {
            overlayPrefs.block(pkg)
            // Stop reading this app now, not only when its next field gets focus.
            fieldAllowed = false
            forgetField()
            val label = try {
                packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
            } catch (_: Exception) {
                pkg
            }
            // In the app's language, not the phone's (the service's own context follows the phone).
            val localized = withAppLocale()
            Toast.makeText(this, localized.getString(R.string.a_pill_blocked_toast, label), Toast.LENGTH_LONG).show()
        }
        hiddenForSession = true
        refreshPill()
    }

    private fun openPlans() {
        Analytics.track("paywall_viewed", mapOf("trigger" to "limit"), AssistantController.SCREEN_ASSISTANT)
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(EXTRA_DESTINATION, DESTINATION_ACCOUNT)
        )
    }

    override fun onInterrupt() {
        Log.d(TAG, "Service interrupted")
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        keyboardDetector.cleanup()
        floatingButtonManager.hide()
        bottomSheetManager.hide()
        nodeTextHandler.cleanup()
        pillState.stop()
        serviceScope.cancel()
        lifecycleRegistry.currentState = Lifecycle.State.DESTROYED
    }
}
