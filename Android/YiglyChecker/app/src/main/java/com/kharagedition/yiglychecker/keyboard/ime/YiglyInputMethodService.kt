package com.kharagedition.yiglychecker.keyboard.ime

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.inputmethodservice.InputMethodService
import android.os.Build
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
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
import com.google.gson.Gson
import com.kharagedition.yiglychecker.MainActivity
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.local.AccountData
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.KeyboardField
import com.kharagedition.yiglychecker.keyboard.core.KeySoundKind
import com.kharagedition.yiglychecker.keyboard.core.KeySoundStyle
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardColorTheme
import com.kharagedition.yiglychecker.keyboard.core.KeyboardLookSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPhoto
import com.kharagedition.yiglychecker.keyboard.core.KeyVibration
import com.kharagedition.yiglychecker.keyboard.core.KeyboardTheme
import com.kharagedition.yiglychecker.keyboard.core.NumberPad
import com.kharagedition.yiglychecker.keyboard.core.ReturnKey
import com.kharagedition.yiglychecker.keyboard.core.Throttle
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.core.VoiceInput
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService
import com.kharagedition.yiglychecker.assistant.UploadTrigger
import com.kharagedition.yiglychecker.utils.LocaleContextWrapper
import com.kharagedition.yiglychecker.utils.withAppLocale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

/**
 * The Yigly keyboard (the Android counterpart of iOS `KeyboardViewController`): hosts the Compose
 * keyboard and bridges the input connection to [TypingEngine] through [InputConnectionDocument].
 * Same APK, same sign-in and settings as the app; the floating pill keeps working alongside it.
 */
class YiglyInputMethodService : InputMethodService(), LifecycleOwner, ViewModelStoreOwner, SavedStateRegistryOwner, KeyboardHost {

    private val lifecycleRegistry = LifecycleRegistry(this)
    private val store = ViewModelStore()
    private val savedStateRegistryController = SavedStateRegistryController.create(this)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    override val lifecycle: Lifecycle get() = lifecycleRegistry
    override val viewModelStore: ViewModelStore get() = store
    override val savedStateRegistry: SavedStateRegistry get() = savedStateRegistryController.savedStateRegistry

    private lateinit var document: InputConnectionDocument
    private lateinit var engine: TypingEngine
    private lateinit var model: KeyboardModel
    private lateinit var assistant: KeyboardAssistant
    private lateinit var appPrefs: AppPreferences
    private var dark by mutableStateOf(false)
    private var colorTheme by mutableStateOf(KeyboardColorTheme.DEFAULT)
    private var photo by mutableStateOf<ImageBitmap?>(null)
    private var photoDim by mutableStateOf(KeyboardPhoto.DEFAULT_DIM)
    /** Last-modified time of the photo copy in [photo], so it is decoded again only when it changed. */
    private var photoStamp = 0L
    /** Bumped on every [applyPhoto], so a slow decode from an earlier opening is dropped. */
    private var photoRequest = 0
    private var feedback = KeyFeedback(sound = false, style = KeySoundStyle.DEFAULT, vibration = KeyVibration.DEFAULT)
    /** The key sounds, made the first time the keys open with "Key sound" on; released in [onDestroy]. */
    private var keySounds: KeySoundPlayer? = null
    private val vibrator by lazy { KeyVibrator(this) }

    /** The app language the keyboard view was built with (null until it is built). */
    private var builtForLanguage: String? = null
    private lateinit var clipboardHistory: ClipboardHistory
    private val clipboardManager by lazy { getSystemService(ClipboardManager::class.java) }
    /**
     * Copies are recorded only while the keys are on screen (as on iOS, where a keyboard cannot
     * listen in the background); a copy made meanwhile is picked up when the keyboard opens.
     */
    private val clipListener = ClipboardManager.OnPrimaryClipChangedListener { recordClip(seenAsItHappened = true) }
    private var listeningToClipboard = false

    /** `keyboard_opened` at most once per [OPENED_EVENT_INTERVAL_MS]. */
    private val openedEvent = Throttle(OPENED_EVENT_INTERVAL_MS)

    private class KeyFeedback(val sound: Boolean, val style: KeySoundStyle, /** null = off. */ val vibration: KeyVibration?)

    override fun onCreate() {
        super.onCreate()
        savedStateRegistryController.performRestore(null)
        lifecycleRegistry.currentState = Lifecycle.State.CREATED
        appPrefs = AppPreferences(applicationContext, Gson())
        document = InputConnectionDocument({ currentInputConnection }, { currentInputEditorInfo })
        engine = TypingEngine(
            english = KeyboardEngines.english(this) ?: NoSuggestions,
            tibetan = KeyboardEngines.tibetan(this),
            settings = KeyboardEngines.store(this)
        )
        engine.document = document
        model = KeyboardModel(engine, KeyboardEngines.settings(this))
        model.host = this
        clipboardHistory = ClipboardHistory(KeyboardEngines.store(this))
        assistant = KeyboardAssistant(this, document, scope)
        // Signing out in the app closes the ✨ panel and forgets what it held.
        scope.launch {
            AccountData.signOuts.drop(1).collect {
                model.showingAssistant = false
                assistant.forgetAccount()
            }
        }
    }

    override fun onCreateInputView(): View {
        // Compose finds its lifecycle through the window's root view, so the IME window's decor needs the owners too.
        window?.window?.decorView?.let { decor ->
            decor.setViewTreeLifecycleOwner(this)
            decor.setViewTreeViewModelStoreOwner(this)
            decor.setViewTreeSavedStateRegistryOwner(this)
        }
        builtForLanguage = LocaleContextWrapper.getSavedLanguage(this)
        val view = ComposeView(withAppLocale()).apply {
            setViewTreeLifecycleOwner(this@YiglyInputMethodService)
            setViewTreeViewModelStoreOwner(this@YiglyInputMethodService)
            setViewTreeSavedStateRegistryOwner(this@YiglyInputMethodService)
            setContent {
                KeyboardScreen(model, assistant, dark, onUpgrade = ::openAccountInApp, theme = colorTheme, photo = photo, photoDim = photoDim)
            }
        }
        lifecycleRegistry.currentState = Lifecycle.State.STARTED
        return view
    }

    /**
     * Every new field, before its keys show: password, incognito and no-suggestion fields turn off
     * learning, and the first two the ✨ panel's server features (see [FieldPrivacy]).
     */
    override fun onStartInput(attribute: EditorInfo?, restarting: Boolean) {
        super.onStartInput(attribute, restarting)
        if (!::engine.isInitialized) return
        // A new field (not the same one restarting): the last field's rules reading is final, under
        // the last field's privacy, and the new field gets a new upload id.
        if (!restarting) assistant.fieldLeft()
        // Chrome and WebViews restart (not start) input when focus moves to another field.
        assistant.clearUndo()
        val privacy = if (attribute == null) FieldPrivacy.NORMAL else FieldPrivacy.of(attribute.inputType, attribute.imeOptions)
        engine.privacy = privacy
        assistant.privacy = privacy
        model.fieldPrivacy = privacy
        // Number, PIN, phone and date fields get the number pad instead of the letters.
        model.fieldStarted(attribute?.let { NumberPad.of(it.inputType) }, restarting)
        KeyboardField.started(attribute?.packageName, privacy)
        model.showsVoiceKey = VoiceInput.showsKey(voiceTarget, privacy)
        if (!privacy.maySendOnTap && model.showingAssistant) {
            model.showingAssistant = false
            assistant.panelClosed(UploadTrigger.BLUR)
        }
    }

    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        // The app language changed since the keys were built (the system builds them once per
        // keyboard process): build them again so the panel and notices follow it.
        if (builtForLanguage != null && builtForLanguage != LocaleContextWrapper.getSavedLanguage(this)) {
            setInputView(onCreateInputView())
        }
        lifecycleRegistry.currentState = Lifecycle.State.RESUMED
        // The switches may have changed in the app while the keyboard was hidden.
        val settings = KeyboardEngines.settings(this)
        feedback = KeyFeedback(settings.keySound, settings.keySoundStyle, settings.hapticStrength.takeIf { settings.haptics })
        // The chosen sound is loaded before the first key, and the ringer (silent, vibrate) read.
        if (feedback.sound) (keySounds ?: KeySoundPlayer(this).also { keySounds = it }).prepare(listOf(feedback.style))
        applyTheme()
        model.showingAssistant = false
        model.showingEmoji = false
        model.showingClipboard = false
        model.clipboard = if (settings.clipboardHistory) clipboardHistory else null
        if (!settings.clipboardHistory) model.clearPasteChip()
        // A copy made while the keyboard was hidden only shows up here.
        recordClip(seenAsItHappened = false)
        clipboardHistory.pruneExpired()
        if (settings.clipboardHistory && !listeningToClipboard) {
            clipboardManager?.addPrimaryClipChangedListener(clipListener)
            listeningToClipboard = true
        }
        // A voice keyboard may have been installed or turned off since.
        voiceTarget = findVoiceInput()
        model.showsVoiceKey = VoiceInput.showsKey(voiceTarget, engine.privacy)
        model.applySettings()
        // Always the letters, never the numbers or symbols it was left on. The same field starting
        // again while the keys are up (a chat box after Send) keeps its page.
        if (!restarting) model.reopen()
        model.refresh()
        if (openedEvent.tryFire()) Analytics.track("keyboard_opened", emptyMap(), "keyboard")
    }

    override fun onFinishInput() {
        super.onFinishInput()
        KeyboardField.finished()
    }

    override fun onFinishInputView(finishingInput: Boolean) {
        super.onFinishInputView(finishingInput)
        model.stopRepeating()
        model.reopen()
        stopClipboardListener()
        if (model.showingAssistant) {
            model.showingAssistant = false
            assistant.panelClosed(UploadTrigger.BLUR)
        } else {
            // No idle timer left behind for a field the user has left.
            assistant.fieldLeft()
        }
        lifecycleRegistry.currentState = Lifecycle.State.STARTED
    }

    override fun onUpdateSelection(oldSelStart: Int, oldSelEnd: Int, newSelStart: Int, newSelEnd: Int, candidatesStart: Int, candidatesEnd: Int) {
        super.onUpdateSelection(oldSelStart, oldSelEnd, newSelStart, newSelEnd, candidatesStart, candidatesEnd)
        if (::model.isInitialized && !model.showingAssistant) model.refresh()
        if (::assistant.isInitialized) assistant.refreshUndo()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyTheme()
    }

    /** Never the extracted-text fullscreen mode: the keyboard is a fixed-height panel like on iOS. */
    override fun onEvaluateFullscreenMode(): Boolean = false

    private companion object {
        /** `ClipDescription.EXTRA_IS_SENSITIVE` (Android 13), which apps set on earlier versions too. */
        const val EXTRA_IS_SENSITIVE = "android.content.extra.IS_SENSITIVE"

        /** Ten minutes: switching fields or apps does not count as opening the keyboard again. */
        const val OPENED_EVENT_INTERVAL_MS = 10 * 60 * 1000L
    }

    /** Show the keys even when a hardware keyboard is attached (emulators report one), as the stock keyboard does. */
    override fun onEvaluateInputViewShown(): Boolean {
        super.onEvaluateInputViewShown()
        return true
    }

    private fun stopClipboardListener() {
        if (!listeningToClipboard) return
        clipboardManager?.removePrimaryClipChangedListener(clipListener)
        listeningToClipboard = false
    }

    override fun onDestroy() {
        stopClipboardListener()
        keySounds?.release()
        keySounds = null
        lifecycleRegistry.currentState = Lifecycle.State.DESTROYED
        store.clear()
        scope.cancel()
        super.onDestroy()
    }

    /**
     * Keeps the current clip for the 📋 page, unless clipboard history is off or the copying app
     * marked it sensitive (passwords, one-time codes), and offers it once as the bar's paste chip
     * ([PasteOffer], same two rules, and never in a private field). [seenAsItHappened]: the
     * listener fired while the keys were showing; otherwise the clip's own copy time decides
     * whether it is recent enough for the chip.
     */
    private fun recordClip(seenAsItHappened: Boolean) {
        if (!KeyboardEngines.settings(this).clipboardHistory) return
        // Nothing is taken into the history while a password or PIN is being typed.
        if (!engine.privacy.mayRecordClipboard) return
        val clip = try { clipboardManager?.primaryClip } catch (_: SecurityException) { null } ?: return
        val sensitive = clip.description?.extras?.getBoolean(EXTRA_IS_SENSITIVE) == true
        if (sensitive) { model.copied("", sensitive = true, copiedAt = null, seenAsItHappened = seenAsItHappened); return }
        if (clip.itemCount == 0) return
        val text = clip.getItemAt(0).coerceToText(this)?.toString() ?: return
        clipboardHistory.add(text)
        if (model.showingClipboard) model.refreshClipboard()
        val copiedAt = if (seenAsItHappened) null else clip.description?.timestamp?.takeIf { it > 0 }
        model.copied(text.take(ClipboardHistory.MAX_LENGTH), sensitive = false, copiedAt = copiedAt, seenAsItHappened = seenAsItHappened)
    }

    /** Dark or light keys: the app's theme setting first (System follows the device), as the pill does. */
    private fun applyTheme() {
        val systemDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        val host = when (appPrefs.themeMode) {
            ThemeMode.LIGHT -> KeyboardTheme.HostRequest.LIGHT
            ThemeMode.DARK -> KeyboardTheme.HostRequest.DARK
            ThemeMode.SYSTEM -> KeyboardTheme.HostRequest.DEFAULT
        }
        dark = KeyboardTheme.resolve(host, systemDark) == KeyboardTheme.DARK
        // The colour theme chosen in the app (Settings › Keyboard › Theme); its light or dark set follows the above.
        val look = KeyboardLookSettings(KeyboardEngines.store(this))
        colorTheme = look.theme
        applyPhoto(look)
    }

    /**
     * "Use my photo": only for Premium (the plan the app last saw), with the switch on and a copy
     * saved by the app. Decoded off the main thread, and again only when the app saved a new copy.
     */
    private fun applyPhoto(look: KeyboardLookSettings) {
        val file = KeyboardPhotoStore.file(this)
        val premium = appPrefs.cachedQuota?.isPremium() == true
        val request = ++photoRequest
        if (!KeyboardPhoto.shows(look.photo, premium, file.isFile)) {
            photo = null
            photoStamp = 0L
            return
        }
        photoDim = look.photoDim
        val stamp = file.lastModified()
        if (photo != null && stamp == photoStamp) return
        scope.launch {
            val bitmap = KeyboardPhotoStore.load(this@YiglyInputMethodService)
            if (request != photoRequest) return@launch
            photo = bitmap?.asImageBitmap()
            photoStamp = if (bitmap != null) stamp else 0L
        }
    }

    /** The ⚙ in the bar: the app's keyboard settings screen. */
    override fun openSettings() {
        val intent = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(GrammarAccessibilityService.EXTRA_DESTINATION, MainActivity.DESTINATION_KEYBOARD)
        startActivity(intent)
        requestHideSelf(0)
    }

    private fun openAccountInApp() {
        val intent = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(GrammarAccessibilityService.EXTRA_DESTINATION, GrammarAccessibilityService.DESTINATION_ACCOUNT)
        startActivity(intent)
        requestHideSelf(0)
    }

    // MARK: - KeyboardHost

    // No 🌐 key on Android: the system's navigation bar has its own switch-keyboard button, and
    // holding space opens the picker.
    override val needsInputModeSwitchKey: Boolean get() = false

    /** Same rule as the action the key performs ([InputConnectionDocument.insertText]): [ReturnKey]. */
    override val returnKeyLabel: String
        get() = ReturnKey.label(currentInputEditorInfo?.imeOptions ?: 0)

    override fun advanceToNextInputMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (!switchToNextInputMethod(false)) showPicker()
        } else showPicker()
    }

    override fun showKeyboardPicker() = showPicker()

    /** The phone's voice keyboard, looked up each time the keys open; null when it has none. */
    private var voiceTarget: VoiceInput.Target? = null

    private fun findVoiceInput(): VoiceInput.Target? {
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        val enabled = imm.enabledInputMethodList.map { info ->
            val subtypes = imm.getEnabledInputMethodSubtypeList(info, true)
            VoiceInput.Ime(info.id, info.packageName, subtypes.map { it.mode ?: "" })
        }
        return VoiceInput.pick(enabled, packageName)
    }

    /** The 🎤 key: the voice keyboard takes over; the system's switch button brings Yigly back. */
    override fun switchToVoiceInput() {
        val target = voiceTarget ?: return
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        val info = imm.enabledInputMethodList.firstOrNull { it.id == target.id } ?: return
        val subtype = imm.getEnabledInputMethodSubtypeList(info, true).getOrNull(target.subtypeIndex)
        Analytics.track("keyboard_action", mapOf("action" to "voice_keyboard"), "keyboard")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            switchInputMethod(target.id, subtype)
        } else {
            val token = window?.window?.attributes?.token ?: return
            @Suppress("DEPRECATION")
            imm.setInputMethodAndSubtype(token, target.id, subtype)
        }
    }

    private fun showPicker() {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showInputMethodPicker()
    }

    /**
     * The keyboard's own samples ([KeySoundPlayer]), not the system's key click effect: that one
     * is silent whenever the phone's "Touch sounds" setting is off, whatever our switch says.
     */
    override fun playKeyFeedback(kind: KeySoundKind) {
        if (feedback.sound) keySounds?.play(feedback.style, kind)
        playHaptic()
    }

    override fun playHaptic() {
        feedback.vibration?.let(vibrator::vibrate)
    }

    /** Stand-in when the English dictionary could not be loaded: typing works, the bar stays empty. */
    private object NoSuggestions : com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine {
        override fun suggestions(context: com.kharagedition.yiglychecker.keyboard.core.TypingContext) = emptyList<com.kharagedition.yiglychecker.keyboard.core.Suggestion>()
        override fun autocorrection(word: String, context: com.kharagedition.yiglychecker.keyboard.core.TypingContext): String? = null
        override fun learn(word: String) {}
    }
}

/** True when Yigly is among the enabled keyboards; [isYiglyKeyboardSelected] when it is the current one. */
fun isYiglyKeyboardEnabled(context: Context): Boolean {
    val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
    return imm.enabledInputMethodList.any { it.packageName == context.packageName }
}

fun isYiglyKeyboardSelected(context: Context): Boolean {
    val current = android.provider.Settings.Secure.getString(context.contentResolver, android.provider.Settings.Secure.DEFAULT_INPUT_METHOD)
    return current?.startsWith(context.packageName + "/") == true
}

/** Unused on the service; kept so the setup screen's keys are the same the keyboard reads. */
@Suppress("unused")
private val settingsKeys = KeyboardSettings.Key
