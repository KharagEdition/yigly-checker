package com.kharagedition.yiglychecker.keyboard.ime

import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.keyboard.core.AlternatesHold
import com.kharagedition.yiglychecker.keyboard.core.AlternatesStrip
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.ClipboardKeep
import com.kharagedition.yiglychecker.keyboard.core.EmojiSkinTone
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeySound
import com.kharagedition.yiglychecker.keyboard.core.KeySoundKind
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.core.LongPressAlternates
import com.kharagedition.yiglychecker.keyboard.core.NumberPad
import com.kharagedition.yiglychecker.keyboard.core.PasteOffer
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.layout.EnglishLayout
import com.kharagedition.yiglychecker.keyboard.core.LandscapeLayout
import com.kharagedition.yiglychecker.keyboard.core.SplitGap
import com.kharagedition.yiglychecker.keyboard.layout.NumberPadLayout
import com.kharagedition.yiglychecker.keyboard.layout.SplitKeyboard
import com.kharagedition.yiglychecker.keyboard.layout.SplitLayout
import com.kharagedition.yiglychecker.keyboard.layout.NumberRow
import com.kharagedition.yiglychecker.keyboard.layout.KeyRows
import com.kharagedition.yiglychecker.keyboard.layout.KeySpec
import com.kharagedition.yiglychecker.keyboard.layout.TibetanLayout

// Port of iOS/Keyboard/KeyboardModel.swift and the state half of Views/KeyPopup.swift.

/** What the keyboard model needs from the input method service. */
interface KeyboardHost {
    val needsInputModeSwitchKey: Boolean
    val returnKeyLabel: String
    fun advanceToNextInputMode()
    /** Key sound (the one for [kind]) and light haptic, if the user's switches allow. */
    fun playKeyFeedback(kind: KeySoundKind = KeySoundKind.KEY)
    /** Haptic only (no click), e.g. when the long-press strip opens. */
    fun playHaptic()
    /** Opens the app on the keyboard's settings. */
    fun openSettings()
    /** Opens the system list of keyboards (long press on space). */
    fun showKeyboardPicker()
    /** The 🎤 key: switch to the phone's voice keyboard ([VoiceInput]). */
    fun switchToVoiceInput()
}

/**
 * Compose face of [TypingEngine], which holds all the typing rules and is unit-tested. This class
 * only publishes the engine's state, picks the layout, and handles UI concerns like key repeat.
 */
class KeyboardModel(private val engine: TypingEngine, private val settings: KeyboardSettings? = null) {
    var script by mutableStateOf(engine.script); private set
    var wylie by mutableStateOf(engine.wylie); private set
    var page by mutableStateOf(engine.page); private set
    var shift by mutableStateOf(engine.shift); private set
    var suggestions by mutableStateOf(engine.suggestions); private set
    var wylieBuffer by mutableStateOf(engine.wylieBuffer); private set
    /**
     * The Return key's label for the current field (search, send…), re-read on [refresh]: Compose
     * only redraws the keys for state it watches, so a label read straight from the host stayed the
     * last field's ("search" in a chat box).
     */
    var returnLabel by mutableStateOf("return"); private set
    var showingAssistant by mutableStateOf(false)
    /** The emoji page is showing instead of the keys. */
    var showingEmoji by mutableStateOf(false)
    /** The 🎤 key shows: the phone has a voice keyboard and the field is not a password. Set by the service. */
    var showsVoiceKey by mutableStateOf(false)
    /** The clipboard page (📋 in the bar) is showing instead of the keys. */
    var showingClipboard by mutableStateOf(false)
    var clipboardItems by mutableStateOf<List<ClipboardHistory.Item>>(emptyList()); private set
    /** Set by the service; null in tests and when the user turned clipboard history off. */
    var clipboard: ClipboardHistory? = null
    /** "Paste what you copied": the chip at the start of the bar, if one is on offer here. */
    var pasteChip by mutableStateOf<PasteOffer.Chip?>(null); private set
    private val pasteOffer = PasteOffer()
    private val pasteExpiry = Runnable { updatePasteChip() }

    // Display settings, re-read each time the keyboard opens (applySettings).
    var numberRow by mutableStateOf(false); private set
    var heightScale by mutableStateOf(1f); private set
    var landscapeHeightScale by mutableStateOf(1f); private set
    /** Key label size, 1 = the default. */
    var textScale by mutableStateOf(1f); private set
    var borderlessKeys by mutableStateOf(false); private set
    var keyPreview by mutableStateOf(true); private set
    var recentEmoji by mutableStateOf<List<String>>(emptyList()); private set
    /** The remembered skin tone for hand and person emoji. */
    var skinTone by mutableStateOf(EmojiSkinTone.DEFAULT); private set
    /** The user's AI buttons for the bar ([AiBar]), before the field's rules. */
    var aiButtons by mutableStateOf(AiBar.DEFAULT); private set
    /** The field's rules, for the bar's AI buttons. Set by the service for each field. */
    var fieldPrivacy by mutableStateOf(FieldPrivacy.NORMAL)
    /** How long the 📋 page keeps a clip, for its empty-page text. */
    var clipboardKeep by mutableStateOf(ClipboardKeep.HOUR); private set

    var host: KeyboardHost? = null
        set(value) {
            field = value
            engine.onNextKeyboard = { value?.advanceToNextInputMode() }
        }

    /** The key preview / long-press strip. */
    val press = KeyPressState()

    private val handler = Handler(Looper.getMainLooper())
    private var repeating: Runnable? = null

    /** Reads the display settings the app may have changed while the keyboard was hidden. */
    fun applySettings() {
        val s = settings ?: return
        numberRow = s.numberRow
        heightScale = s.heightScale(landscape = false)
        landscapeHeightScale = s.heightScale(landscape = true)
        textScale = s.keyTextSize / 100f
        borderlessKeys = s.borderlessKeys
        keyPreview = s.keyPreview
        recentEmoji = s.recentEmoji
        skinTone = s.emojiSkinTone
        aiButtons = s.aiButtons
        clipboardKeep = s.clipboardKeep
        landscapeLayout = s.landscapeLayout
        splitGap = s.splitGap
        press.previewVisible = keyPreview
    }

    /**
     * The number pad this field gets instead of the letters ([NumberPad]: number, PIN, phone and
     * date fields), or null. Set by the service for each field with [fieldStarted].
     */
    var numberPad by mutableStateOf<NumberPad?>(null); private set
    /**
     * The pad shows ༡༢༣. Each new field opens on Tibetan digits when the keyboard is Tibetan and the
     * field types them ([NumberPad.opensOnTibetanDigits]), a PIN on 123; the pad's 123 ⇄ ༡༢༣ key changes it for
     * that field only.
     */
    var padTibetanDigits by mutableStateOf(false); private set

    /**
     * A field took the keyboard. [restarting]: the same field again (a rotation, a web page
     * re-focusing it), which keeps the digits the user chose.
     */
    fun fieldStarted(pad: NumberPad?, restarting: Boolean) {
        if (!restarting || pad != numberPad) {
            padTibetanDigits = pad?.opensOnTibetanDigits(engine.script == TypingEngine.Script.TIBETAN) ?: false
        }
        if (pad != numberPad) {
            // The keys under a key preview, and a held ⌫, are being replaced.
            stopRepeating()
            press.cancel()
            // The engine's privacy rule misses this one: an incognito text box and a number field
            // have the same privacy, but a pad means it is another field.
            engine.dropUnfinishedWylie()
            numberPad = pad
        }
        sync()
    }

    /** Setting "Landscape layout": full width, split, or split with a number pad. Only used in landscape. */
    var landscapeLayout by mutableStateOf(LandscapeLayout.DEFAULT); private set

    /** Setting "Space between the halves" of the split keyboard, in percent of the width. */
    var splitGap by mutableStateOf(SplitGap.DEFAULT); private set
    /**
     * The middle number pad's digits, when the user changed them with its 123 ⇄ ༡༢༣ key; null = the
     * keyboard's own (Tibetan digits on a Tibetan keyboard). Forgotten when the script changes.
     */
    private var middlePadChoice by mutableStateOf<Boolean?>(null)

    /**
     * The page in two halves, for landscape with a split layout; null when the keys are not split
     * (the full-width layout, or a numeric field's number pad, which is centred instead).
     */
    val splitRows: SplitKeyboard?
        get() = if (landscapeLayout.isSplit && numberPad == null) SplitLayout.split(rows) else null

    /** The number pad between the halves ("Split with number pad"), or null. */
    val middlePadRows: KeyRows?
        get() {
            if (landscapeLayout != LandscapeLayout.SPLIT_NUMBERS || numberPad != null) return null
            val tibetan = script == TypingEngine.Script.TIBETAN
            return SplitLayout.numberPad(tibetan, middlePadChoice ?: tibetan)
        }

    /** The letters, with the number row on top when that setting is on; or the field's number pad. */
    val rows: KeyRows
        get() {
            numberPad?.let { pad ->
                return NumberPadLayout.rows(pad, script == TypingEngine.Script.TIBETAN, padTibetanDigits, returnLabel)
            }
            val base = baseRows
            if (!numberRow || page != KeyboardPage.LETTERS) return base
            val tibetanDigits = script == TypingEngine.Script.TIBETAN && !wylie
            return listOf(NumberRow.keys(tibetanDigits)) + base
        }

    /** The key with this id as it is at this moment (a letter key's letter depends on Shift). */
    fun keyNow(id: String): KeySpec? = rows.firstNotNullOfOrNull { row -> row.firstOrNull { it.id == id } }

    /**
     * Rows of the current script's letter page, the number row included when it is on. Every page
     * keeps that page's height, so the keyboard does not change shape on 123 (as on Samsung's).
     */
    val letterPageRowCount: Int
        get() {
            val globe = host?.needsInputModeSwitchKey ?: true
            val letters = when (script) {
                TypingEngine.Script.ENGLISH -> EnglishLayout.rows(KeyboardPage.LETTERS, globe, "")
                TypingEngine.Script.TIBETAN ->
                    if (wylie) TibetanLayout.wylieRows(globe, "") else TibetanLayout.rows(KeyboardPage.LETTERS, false, globe, "")
            }
            return letters.size + if (numberRow) 1 else 0
        }

    /** The script key's label changes with the current script; the host's return label with the field. */
    private val baseRows: KeyRows
        get() {
            val globe = host?.needsInputModeSwitchKey ?: true
            return when (script) {
                TypingEngine.Script.ENGLISH -> EnglishLayout.rows(page, globe, returnLabel)
                TypingEngine.Script.TIBETAN ->
                    if (wylie && page == KeyboardPage.LETTERS) TibetanLayout.wylieRows(globe, returnLabel)
                    else TibetanLayout.rows(page, shift != TypingEngine.Shift.OFF, globe, returnLabel)
            }
        }

    /** Label actually shown on a key. */
    fun label(key: KeySpec): String {
        val action = key.action
        if (!engine.shiftAppliesCase || shift == TypingEngine.Shift.OFF || action !is KeyAction.Text) return key.label
        return action.text.uppercase()
    }

    val wyliePreview: String get() = engine.wyliePreview

    /** The ✨ panel's tabs in the user's order (their bar buttons first). */
    val panelTabs: List<AiAction> get() = AiBar.panelOrder(aiButtons)

    /** The AI buttons to draw in the bar now (none in private fields or while typing Wylie). */
    val shownAiButtons: List<AiAction>
        get() = AiBar.shown(aiButtons, fieldPrivacy, typingWylie = wylieBuffer.isNotEmpty())

    /** One of the Tibetan pages is showing (the Monlam arrangement): not Wylie's Latin letters, not a number pad. */
    val tibetanPage: Boolean
        get() = numberPad == null && script == TypingEngine.Script.TIBETAN && !(wylie && page == KeyboardPage.LETTERS)

    /** Characters offered when [key] is held (empty for most keys); the 🌐 key offers the other ways to type. */
    fun alternates(key: KeySpec): List<String> {
        // The number pads type exactly what their keys show.
        if (numberPad != null || key.id.startsWith(SplitLayout.PAD_ID_PREFIX)) return emptyList()
        if (key.action == KeyAction.SwitchScript && tibetanPage) return listOf(TO_ENGLISH, TO_WYLIE)
        val action = key.action as? KeyAction.Text ?: return emptyList()
        return when (script) {
            TypingEngine.Script.ENGLISH -> LongPressAlternates.alternates(action.text, LongPressAlternates.Layout.ENGLISH,
                uppercase = engine.shiftAppliesCase && shift != TypingEngine.Shift.OFF)
            TypingEngine.Script.TIBETAN ->
                if (wylie && page == KeyboardPage.LETTERS) emptyList()
                else LongPressAlternates.alternates(action.text, LongPressAlternates.Layout.TIBETAN)
        }
    }

    /** The key's own character when its strip shows it too ([LongPressAlternates.showsBase]). */
    fun stripBase(key: KeySpec): String? =
        (key.action as? KeyAction.Text)?.text?.takeIf { tibetanPage && LongPressAlternates.showsBase(LongPressAlternates.Layout.TIBETAN) }

    // MARK: - Input

    /** Touch-down on any key: space, delete and return have their own sound. */
    fun keyDown(key: KeySpec) { host?.playKeyFeedback(if (key.isBar) KeySoundKind.SPACE else KeySound.kind(key.action)) }

    fun tap(key: KeySpec) {
        val action = key.action
        when {
            // The middle number pad of the landscape split layout: its digits are typed as they
            // are (Wylie would turn 1 into ༡, and a ༡ key must type ༡), its key switches its digits.
            key.id.startsWith(SplitLayout.PAD_ID_PREFIX) -> when (action) {
                KeyAction.ToggleDigits -> middlePadChoice = !(middlePadChoice ?: (script == TypingEngine.Script.TIBETAN))
                is KeyAction.Text -> if (action.text.isNotEmpty()) engine.insertLiteral(action.text)
                else -> engine.handle(action)
            }
            numberPad == null -> engine.handle(action)
            action == KeyAction.ToggleDigits -> padTibetanDigits = !padTibetanDigits
            // A pad key is typed as it is: no Wylie conversion (which turns 1 into ༡), stacking,
            // case or autocorrect. A PIN gets the digit on the key.
            action is KeyAction.Text -> if (action.text.isNotEmpty()) engine.insertLiteral(action.text)
            else -> engine.handle(action)
        }
        sync()
    }

    /** What was chosen from [key]'s long-press strip: typed like a text key, or the way to type the 🌐 key offered. */
    fun chooseAlternate(key: KeySpec, text: String) {
        engine.handle(
            when {
                key.action != KeyAction.SwitchScript -> KeyAction.Text(text)
                text == TO_WYLIE -> KeyAction.ToggleWylie
                else -> KeyAction.SwitchScript
            }
        )
        sync()
    }

    /** An emoji from the emoji page: typed as is, and remembered as recent. */
    fun insertEmoji(emoji: String) {
        host?.playKeyFeedback()
        engine.insertLiteral(emoji)
        settings?.useEmoji(emoji)
        recentEmoji = listOf(emoji) + recentEmoji.filter { !EmojiSkinTone.sameEmoji(it, emoji) }.take(KeyboardSettings.RECENT_EMOJI_LIMIT - 1)
        sync()
    }

    /**
     * A tone chosen from the long-press strip on [emoji]: remembered for every hand and person
     * emoji, and [emoji] is typed in it.
     */
    fun chooseSkinTone(emoji: String, tone: EmojiSkinTone) {
        skinTone = tone
        settings?.emojiSkinTone = tone
        insertEmoji(EmojiSkinTone.apply(emoji, tone))
    }

    /**
     * The service saw a copy (see [PasteOffer.copied] for the arguments). Offered as a chip in the
     * bar for a minute, unless the field is private or the clip sensitive.
     */
    fun copied(text: String, sensitive: Boolean, copiedAt: Long?, seenAsItHappened: Boolean) {
        pasteOffer.copied(text, sensitive, copiedAt, seenAsItHappened)
        updatePasteChip()
    }

    /** The paste chip was tapped: its text is typed as is, and the chip goes. */
    fun pasteFromChip() {
        val text = pasteOffer.use(engine.privacy)
        updatePasteChip()
        if (text != null) pasteClip(text)
    }

    /** Clipboard history was turned off, or the keyboard is going away: no chip. */
    fun clearPasteChip() {
        pasteOffer.clear()
        updatePasteChip()
    }

    private fun updatePasteChip() {
        handler.removeCallbacks(pasteExpiry)
        val chip = pasteOffer.chip(engine.privacy)
        if (pasteChip != chip) pasteChip = chip
        if (chip != null) handler.postDelayed(pasteExpiry, (chip.expiresAt - System.currentTimeMillis()).coerceAtLeast(0) + 50)
    }

    /** Opens or closes the clipboard page. */
    fun toggleClipboard() {
        showingClipboard = !showingClipboard
        if (showingClipboard) {
            showingEmoji = false
            refreshClipboard()
        }
    }

    fun refreshClipboard() {
        clipboardItems = clipboard?.items ?: emptyList()
    }

    /** A clipboard item, typed as is. */
    fun pasteClip(text: String) {
        host?.playKeyFeedback()
        engine.insertLiteral(text)
        sync()
    }

    fun setClipPinned(text: String, pinned: Boolean) {
        clipboard?.setPinned(text, pinned)
        refreshClipboard()
    }

    fun removeClip(text: String) {
        clipboard?.remove(text)
        refreshClipboard()
    }

    fun clearClips() {
        clipboard?.clearUnpinned()
        refreshClipboard()
    }

    fun backspace() {
        host?.playKeyFeedback(KeySoundKind.DELETE)
        engine.handle(KeyAction.Backspace)
        sync()
    }

    /** Long press on space: the system keyboard picker. */
    fun showKeyboardPicker() {
        host?.playHaptic()
        host?.showKeyboardPicker()
    }

    /** Space-bar slide: moves the cursor by [offset] characters. */
    fun moveCursor(offset: Int) {
        engine.moveCursor(offset)
        sync()
    }

    /** The long-press strip appeared under the finger. */
    fun alternatesOpened() { host?.playHaptic() }

    fun choose(suggestion: Suggestion) {
        engine.choose(suggestion)
        sync()
    }

    /** The keyboard opens or goes away: back to the letters ([TypingEngine.reopen]). */
    fun reopen() {
        stopRepeating()
        press.cancel()
        engine.reopen()
        sync()
    }

    /** Called when the host app's text or selection changes. */
    fun refresh() {
        engine.refresh()
        sync()
        // The field may have changed (a password field hides the chip).
        updatePasteChip()
        val label = host?.returnKeyLabel ?: "return"
        if (returnLabel != label) returnLabel = label
    }

    /** Repeats backspace while the key is held. */
    fun startRepeatingBackspace() {
        stopRepeating()
        val tick = object : Runnable {
            override fun run() {
                host?.playKeyFeedback(KeySoundKind.DELETE)
                engine.handle(KeyAction.Backspace)
                sync()
                handler.postDelayed(this, 80)
            }
        }
        repeating = tick
        handler.postDelayed(tick, 450)
    }

    fun stopRepeating() {
        repeating?.let { handler.removeCallbacks(it) }
        repeating = null
    }

    private fun sync() {
        // Another page has another ⌫: a held one gets no finger-up, and would delete on and on.
        if (script != engine.script || wylie != engine.wylie || page != engine.page) stopRepeating()
        if (script != engine.script) {
            script = engine.script
            // The middle pad follows the new script's digits again.
            middlePadChoice = null
        }
        if (wylie != engine.wylie) wylie = engine.wylie
        if (page != engine.page) page = engine.page
        if (shift != engine.shift) shift = engine.shift
        // A number pad has no words to offer: the bar stays empty in number, PIN, phone and date fields.
        val words = if (numberPad != null) emptyList() else engine.suggestions
        if (suggestions != words) suggestions = words
        if (wylieBuffer != engine.wylieBuffer) wylieBuffer = engine.wylieBuffer
        press.popup?.takeIf { !it.keyID.startsWith(SplitLayout.PAD_ID_PREFIX) }?.let { popup ->
            // The held key is not on the page any more (its release will not come): no balloon left behind.
            if (rows.none { row -> row.any { it.id == popup.keyID.substringBefore(":left").substringBefore(":right") } }) press.cancel()
        }
    }

    private companion object {
        /** The two choices of the Tibetan pages' 🌐 key, as the key labels call them. */
        const val TO_ENGLISH = "ABC"
        const val TO_WYLIE = "wylie"
    }
}

/**
 * What floats above the pressed key: an enlarged preview, or the long-press strip of alternates.
 * Kept out of [KeyboardModel] so that moving a finger redraws only the popup, not every key.
 * Geometry is in pixels of the keyboard's root coordinate space.
 */
class KeyPressState {
    data class Popup(
        val keyID: String,
        /** The visible key, in keyboard coordinates. */
        val keyFrame: Rect,
        val containerWidth: Float,
        val label: String,
        /** Text each cell inserts, and what it shows. */
        val alternates: List<String> = emptyList(),
        val alternateLabels: List<String> = emptyList(),
        val strip: AlternatesStrip? = null,
        /** null once the finger has slid away below the key (release cancels). */
        val selected: Int? = null,
        /** False for keys without the enlarged preview (the wide bar, 🌐): nothing shows until the strip opens. */
        val balloon: Boolean = true
    ) {
        val isShowingAlternates: Boolean get() = strip != null
    }

    var popup by mutableStateOf<Popup?>(null)
        private set

    /** Setting "Key preview": off hides the enlarged balloon (the long-press strip still opens). */
    var previewVisible by mutableStateOf(true)

    private val handler = Handler(Looper.getMainLooper())
    private var longPress: Runnable? = null

    /** Where the finger is, in keyboard coordinates, while no strip is open; the hold starts from there. */
    private var fingerX = 0f
    private var hold: AlternatesHold? = null

    fun showPreview(keyID: String, label: String, keyFrame: Rect, containerWidth: Float, balloon: Boolean = true, fingerX: Float = keyFrame.center.x) {
        cancelLongPress()
        this.fingerX = fingerX
        hold = null
        popup = Popup(keyID, keyFrame, containerWidth, label, balloon = balloon)
    }

    /**
     * Opens the strip after the hold delay, if [keyID] is still the key shown. [base], the key's own
     * character, takes the cell over the key, the one chosen if the finger does not move.
     */
    fun scheduleAlternates(keyID: String, alternates: List<String>, base: String? = null, delayMillis: Long = 400, opened: () -> Unit) {
        cancelLongPress()
        val work = Runnable {
            val current = popup ?: return@Runnable
            if (current.keyID != keyID) return@Runnable
            val frame = current.keyFrame
            // Words (the 🌐 key's ABC and wylie) need wider cells than letters.
            val strip = AlternatesStrip(alternates.size + if (base == null) 0 else 1, frame.left.toDouble(), frame.width.toDouble(),
                (if (alternates.any { it.length > 2 && it[0] < '\u0F00' }) 64f * density else frame.width.coerceIn(30f * density, 48f * density)).toDouble(), current.containerWidth.toDouble(), 3.0 * density)
            val cells = if (base == null) alternates else alternates.toMutableList().apply { add(strip.initialIndex, base) }
            hold = AlternatesHold(strip, fingerX.toDouble(), 9.0 * density)
            popup = current.copy(alternates = cells, alternateLabels = cells.map(LongPressAlternates::label),
                strip = strip, selected = strip.initialIndex)
            opened()
        }
        longPress = work
        handler.postDelayed(work, delayMillis)
    }

    /** Pixels per dp, set by the view so the strip's minimum cell width and margin match iOS points. */
    var density: Float = 1f

    /** Follows the finger while the strip is open. */
    fun track(keyID: String, location: Offset) {
        val current = popup ?: return
        if (current.keyID != keyID) return
        val hold = hold ?: run { fingerX = location.x; return }
        val selected = hold.selection(location.x.toDouble(), (location.y - current.keyFrame.bottom).toDouble(),
            current.keyFrame.height.toDouble())
        if (selected != current.selected) popup = current.copy(selected = selected)
    }

    data class Release(val wasShowingAlternates: Boolean, val text: String?)

    /** Ends the press on [keyID]. Returns the alternate to insert if the strip was open (null text = backed out). */
    fun release(keyID: String): Release {
        cancelLongPress()
        val current = popup ?: return Release(false, null)
        if (current.keyID != keyID) return Release(false, null)
        popup = null
        if (!current.isShowingAlternates) return Release(false, null)
        return Release(true, current.selected?.let { current.alternates[it] })
    }

    /** Drops whatever is showing (the keys under it are being replaced). */
    fun cancel() {
        cancelLongPress()
        popup = null
    }

    private fun cancelLongPress() {
        longPress?.let { handler.removeCallbacks(it) }
        longPress = null
    }
}
