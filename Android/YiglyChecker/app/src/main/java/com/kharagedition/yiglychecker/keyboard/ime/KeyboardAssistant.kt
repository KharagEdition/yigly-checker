package com.kharagedition.yiglychecker.keyboard.ime

import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import com.kharagedition.yiglychecker.presentation.assistant.LocalAssistantCompact
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.gson.Gson
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.UploadTrigger
import com.kharagedition.yiglychecker.assistant.rules.DeviceRules
import com.kharagedition.yiglychecker.service.utils.RulesUploads
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.data.repository.DemoAssistantRepository
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import com.kharagedition.yiglychecker.data.repository.QuotaRefresh
import com.kharagedition.yiglychecker.keyboard.core.AiUndo
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.presentation.assistant.HumanizeTab
import com.kharagedition.yiglychecker.presentation.assistant.ReviewTab
import com.kharagedition.yiglychecker.presentation.assistant.RewriteTab
import com.kharagedition.yiglychecker.presentation.assistant.TranslateTab
import com.kharagedition.yiglychecker.service.utils.RepositoryFactory
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.bw
import kotlinx.coroutines.CoroutineScope
import com.kharagedition.yiglychecker.utils.withAppLocale

/**
 * The ✨ panel behind the keys (the iOS `AssistantModel`): Review · Rewrite · Humanize · Translate on
 * the text the keyboard can see (or the selection). It is the same [AssistantController] and
 * [CheckSession] the floating pill and the in-app editor use, so auth, API client, plan limits and
 * events are shared; only the way text goes back into the field differs.
 *
 * Nothing is sent just because the panel opened; Review runs when its tab is opened with text in
 * the field (as the pill's sheet does), the other tabs on a tap.
 */
class KeyboardAssistant(
    private val context: Context,
    private val document: InputConnectionDocument,
    scope: CoroutineScope
) {
    private val appPrefs = AppPreferences(context.applicationContext, Gson())
    private val overlayPrefs = OverlayPreferences(context.getSharedPreferences("yigly_checker_prefs", Context.MODE_PRIVATE))
    private val tokenManager = TokenManager(context.applicationContext)

    private val repository: AssistantRepository =
        if (BuildConfig.DEBUG && overlayPrefs.useDemoBackend) DemoAssistantRepository()
        else PlanLimitedAssistantRepository(
            RepositoryFactory.create(context.applicationContext),
            onExtrasUsedUp = { refusal -> appPrefs.cachedQuota?.let { appPrefs.cachedQuota = it.withExtrasUsedUp(refusal) } }
        ) { appPrefs.cachedQuota }

    /**
     * The grammar rules run on this device too, English and Tibetan (no network): their fixes show
     * while the AI check runs. Device only, never the server's quick check: the keyboard sends text
     * only when its panel asks. English is checked by Harper in its own process (HarperService) on phones
     * with the memory for it; otherwise English simply has no instant fixes here.
     */
    val session = CheckSession(
        repository, scope, events = Analytics, instant = DeviceRules.shared(context),
        // The same personal dictionary as the app (one copy in this process's prefs).
        dictionary = PersonalDictionary.shared(context),
        // The rules' final reading of the field, when signed in and online (never from a private
        // field: see [privacy]). Not with the debug demo backend.
        rulesUpload = if (BuildConfig.DEBUG && overlayPrefs.useDemoBackend) null else RulesUploads.shared(context)
    )

    /** The plan, read fresh each time the panel opens (KBD-8, as iOS). */
    private val quotaRefresh = QuotaRefresh(
        scope,
        fetch = { RepositoryFactory.fetchQuota(context.applicationContext) },
        save = { appPrefs.cachedQuota = it }
    )

    val controller = AssistantController(
        repository = repository,
        session = session,
        scope = scope,
        isPaid = { appPrefs.cachedQuota?.isPremium() == true },
        extrasLocked = { appPrefs.cachedQuota?.extrasLimit() },
        startMode = { RewriteMode.fromStyle(appPrefs.cachedProfile?.preferences?.rewriteStyle) },
        translateTo = { appPrefs.cachedProfile?.preferences?.translateTo },
        voiceSample = { appPrefs.cachedProfile?.preferences?.voiceSample },
        events = Analytics,
        screen = SCREEN,
        // The keyboard can't type into its own comment box: 👍/👎 are sent at once, no sheet (as iOS).
        feedback = com.kharagedition.yiglychecker.assistant.FeedbackSession(
            scope = scope,
            send = Analytics::sendFeedback,
            events = Analytics,
            anonId = Analytics::anonId,
            appVersion = Analytics.appVersion,
            canType = false
        )
    )

    /** The toolbar's undo of the panel's last changes ([AiUndo]). */
    private val undo = AiUndo()

    /** The toolbar shows the undo button: the field still holds exactly what the panel wrote. */
    var canUndo by mutableStateOf(false)
        private set

    /** The text a request was made on, so results are applied only while it is still there. */
    private var source: Source? = null

    private class Source(val text: String, val isSelection: Boolean)

    /** The current field's rules, set by the service for each field. */
    var privacy: FieldPrivacy = FieldPrivacy.NORMAL
        set(value) {
            field = value
            // No "Add to dictionary" and no dismissal counting where nothing may be learned.
            session.dictionaryActions = value.mayLearn
            // Nothing uploaded by itself from a password, incognito, no-suggestion or number field (drops anything pending).
            session.rulesUploadAllowed = value.maySend
        }

    /**
     * Why server features can't run right now, or null if they can: never on a password, incognito
     * or number field (nothing is read from it), and the app must be signed in.
     */
    val blocker: String?
        get() = when {
            // The service's own context follows the phone's language; these follow the app's.
            !privacy.maySendOnTap -> context.withAppLocale().getString(R.string.kb_private_field)
            tokenManager.hasValidToken() || (BuildConfig.DEBUG && overlayPrefs.useDemoBackend) -> null
            else -> context.withAppLocale().getString(R.string.kb_sign_in_first)
        }

    /** Humanize is Premium-only. */
    val humanizeLocked: Boolean get() = !controller.isPaidUser()

    /**
     * The panel became visible: load the field's text and open on [startTab] (Review by default:
     * a check runs if there is text). A bar button ([AiBar]) opens it on its own tab.
     */
    fun panelOpened(startTab: AssistantTab = AssistantTab.REVIEW) {
        Analytics.track("keyboard_action", mapOf("action" to "open_panel"), SCREEN)
        if (blocker != null) return
        if (!(BuildConfig.DEBUG && overlayPrefs.useDemoBackend)) quotaRefresh.refresh()
        val current = currentSource()
        source = current
        // Only with the user's "Check while typing" on, as in the app; the AI check still runs only from this panel.
        session.instantRules = overlayPrefs.read().checkWhileTyping
        session.setText(current?.text ?: "")
        controller.onSheetOpened(startTab)
    }

    /** Signed out in the app: forget the text, results and plan refusals of the last account. */
    fun forgetAccount() {
        clearUndo()
        controller.forgetAccount()
        (repository as? PlanLimitedAssistantRepository)?.forgetAccount()
        source = null
    }

    /**
     * The panel closed ([UploadTrigger.CLOSE], the user's tap) or the keyboard went away
     * ([UploadTrigger.BLUR]): the rules' last reading of the field is final.
     */
    fun panelClosed(trigger: UploadTrigger = UploadTrigger.CLOSE) {
        session.reset(trigger)
        source = null
    }

    /**
     * The keyboard started on another field, or went away with the panel closed: whatever the rules
     * read is final, and the next field gets its own upload id (never one id across apps or fields).
     */
    fun fieldLeft() {
        session.newUploadField(UploadTrigger.BLUR)
        clearUndo()
    }

    /** The field's text or cursor changed: undo stays only while the field is as the panel left it. */
    fun refreshUndo() {
        if (undo.change == null) { if (canUndo) canUndo = false; return }
        val available = privacy.maySendOnTap && currentRevert() != null
        if (!available) undo.clear()
        if (canUndo != available) canUndo = available
    }

    /** The toolbar's undo: puts back what the user had before the panel's changes. */
    fun undoLast() {
        val revert = if (privacy.maySendOnTap) currentRevert() else null
        when (revert) {
            is AiUndo.Revert.Span -> document.replaceSpan(revert.edit)
            is AiUndo.Revert.Tail -> document.replaceBeforeCursor(revert.remove, revert.insert)
            null -> {}
        }
        if (revert != null) Analytics.track("keyboard_action", mapOf("action" to "undo_ai_change"), SCREEN)
        clearUndo()
    }

    private fun currentRevert(): AiUndo.Revert? =
        undo.revert(document.visibleText(), document.textBeforeCursor, document.cursorPosition, hasSelection = document.selectedText != null)

    /** Undo belongs to one field: forgotten on every new or restarted input (browsers restart between fields). */
    fun clearUndo() {
        undo.clear()
        canUndo = false
    }

    fun select(tab: AssistantTab) {
        if (blocker != null) return
        refreshSource()
        controller.openTab(tab)
    }

    /** The field may have changed since the panel opened: re-read it, dropping stale results. */
    private fun refreshSource() {
        val current = currentSource()
        if (current?.text != source?.text) {
            source = current
            session.setText(current?.text ?: "")
            controller.onTextChanged()
        }
    }

    private fun currentSource(): Source? {
        if (!privacy.maySendOnTap) return null
        document.selectedText?.takeIf { it.isNotBlank() }?.let { return Source(it, isSelection = true) }
        val text = document.visibleText()
        return if (text.isBlank()) null else Source(text, isSelection = false)
    }

    /** The text being worked on is a selection: only Accept all is offered (as on iOS). */
    val isSelection: Boolean get() = source?.isSelection == true

    /**
     * Writes [edit] into the field: over the selection when the text was a selection, otherwise
     * only the changed span. Returns false, changing nothing, when the field no longer holds the
     * text the edit was made on; the panel then keeps the fix and says it could not be written.
     */
    fun applyEdit(edit: TextEdit): Boolean {
        val src = source ?: return false
        if (src.text != edit.before) return false
        val ok = if (src.isSelection) document.replaceSelection(src.text, edit.after) else document.replaceSpan(edit)
        if (ok) {
            source = Source(edit.after, src.isSelection)
            undo.record(src.text, edit.after, src.isSelection, cursor = if (src.isSelection) document.cursorPosition else null)
            refreshUndo()
        }
        return ok
    }

    companion object {
        /** `screen` for events: the keyboard's panel. */
        const val SCREEN = "keyboard_panel"
    }
}

/** The panel's body: the current tab's content, in the black-and-white look of docs/design/ASSISTANT.md. */
@Composable
fun KeyboardAssistantPanel(assistant: KeyboardAssistant, compact: Boolean, onUpgrade: () -> Unit, onClose: () -> Unit) {
    BwTheme {
        Box(
            Modifier.fillMaxSize().padding(start = 10.dp, end = 10.dp, top = if (compact) 4.dp else 8.dp, bottom = if (compact) 4.dp else 6.dp)
        ) {
            val blocker = assistant.blocker
            if (blocker != null) {
                Text(blocker, fontSize = 13.sp, color = bw.ink2)
                return@Box
            }
            // Landscape: the panel is capped with the keys at half the screen (KeyboardSizing).
            CompositionLocalProvider(LocalAssistantCompact provides compact) {
                KeyboardAssistantTabs(assistant.controller, assistant::applyEdit, onUpgrade, onClose, acceptAllOnly = assistant.isSelection)
            }
        }
    }
}

/**
 * The current tab's content in the panel's fixed height. No scrolling wrapper here: each tab scrolls
 * its own results (a weighted, scrollable area between its controls and its buttons). Inside a
 * vertically scrolling Column the height is unbounded, Compose measures `weight(1f)` children at
 * zero height, and the results vanished while the headers and buttons still showed.
 */
@Composable
fun KeyboardAssistantTabs(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    acceptAllOnly: Boolean = false
) {
    val tab by controller.tab.collectAsState()
    Column(modifier.fillMaxSize()) {
        when (tab) {
            AssistantTab.REVIEW -> ReviewTab(controller, onWriteText, onUpgrade, onDone = onClose, acceptAllOnly = acceptAllOnly)
            AssistantTab.REWRITE -> RewriteTab(controller, onWriteText, onUpgrade, onDone = onClose)
            AssistantTab.REPLY -> com.kharagedition.yiglychecker.presentation.assistant.ReplyTab(controller, onWriteText, onUpgrade, onDone = onClose, canType = false)
            AssistantTab.HUMANIZE -> HumanizeTab(controller, onWriteText, onUpgrade, onOpenProfile = onUpgrade, onDone = onClose)
            AssistantTab.TRANSLATE -> TranslateTab(controller, onWriteText, onUpgrade, onDone = onClose)
            AssistantTab.MORE -> com.kharagedition.yiglychecker.presentation.assistant.MoreTab(controller, onWriteText, onUpgrade, onDone = onClose)
        }
    }
}
