package com.kharagedition.yiglychecker.keyboard.core

import com.kharagedition.yiglychecker.keyboard.core.predict.CommitObserving
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanScript
import com.kharagedition.yiglychecker.keyboard.core.tibetan.TibetanText
import com.kharagedition.yiglychecker.keyboard.core.tibetan.WylieConverter

// Port of YiglyCore/Typing/TypingEngine.swift.

/**
 * Everything the keyboard does with a key press, with no UI attached, so the typing rules can be
 * unit-tested on the JVM. The IME's `KeyboardModel` wraps this for Compose.
 *
 * @param now seconds, for double-tap detection (tests pass a fake clock).
 */
class TypingEngine(
    private val english: SuggestionEngine,
    /** Tibetan suggestions and autocorrect; null when the build ships no model. */
    private val tibetan: SuggestionEngine? = null,
    private val settings: KeyValueStore = InMemoryKeyValueStore(),
    private val now: () -> Double = { System.nanoTime() / 1e9 }
) {
    enum class Script(val raw: String) {
        ENGLISH("english"), TIBETAN("tibetan");

        companion object {
            fun fromRaw(raw: String?): Script = entries.firstOrNull { it.raw == raw } ?: TIBETAN
        }
    }

    enum class Shift { OFF, ONCE, LOCKED }

    var script: Script = Script.fromRaw(settings.getString(KeyboardSettings.Key.SCRIPT))
        private set
    var wylie: Boolean = settings.getBoolean(KeyboardSettings.Key.WYLIE) ?: false
        private set
    var page: KeyboardPage = KeyboardPage.LETTERS
        private set
    var shift: Shift = Shift.OFF
        private set
    var suggestions: List<Suggestion> = emptyList()
        private set
    /** Latin keys typed in Wylie mode that haven't been committed yet. */
    var wylieBuffer: String = ""
        private set

    /** The text field. Set by the IME. */
    var document: TextDocument? = null
    /**
     * What the current field allows, set by the IME for each field. In password and incognito
     * fields nothing is learned; in password and no-suggestion fields the bar and autocorrect are off.
     */
    var privacy: FieldPrivacy = FieldPrivacy.NORMAL
        set(value) {
            // A field with other rules: an unfinished Wylie syllable belongs to the last field, and
            // the next key would type it here (letters of a message inside a PIN).
            if (value != field) dropUnfinishedWylie()
            field = value
            // Another field: a capital meant for the last one's empty start is not for this one (a
            // password, or an app that does not answer). `refresh` turns it on again where it belongs.
            if (shiftIsAuto && shift == Shift.ONCE) shift = Shift.OFF
            shiftIsAuto = false
        }
    /** Called for the 🌐 key. */
    var onNextKeyboard: (() -> Unit)? = null

    private val doubleTapInterval = 0.35
    private var lastShiftTap = Double.NEGATIVE_INFINITY
    /** Shift is on because a sentence starts here, not because the user pressed it ([autoShift]). */
    private var shiftIsAuto = false
    /** Wylie: the last space typed a tsheg (a second space turns it into a real space). */
    private var spaceTypedTsheg = false
    /** Set right after an autocorrection so the next backspace can undo it. */
    private var undoableAutocorrect: Undo? = null

    private data class Undo(val typed: String, val replacement: String, val separator: String)

    /** Shift changes letter case in English and in Wylie; the Tibetan standard layout has its own shift layer. */
    val shiftAppliesCase: Boolean
        get() = page == KeyboardPage.LETTERS && (script == Script.ENGLISH || wylie)

    /** Live Tibetan rendering of the Wylie buffer, for the suggestion bar. */
    val wyliePreview: String
        get() = WylieConverter.toTibetan(wylieBuffer)

    // MARK: - Keys

    fun handle(action: KeyAction) {
        // Only the very next backspace may undo an autocorrection.
        if (action != KeyAction.Backspace) undoableAutocorrect = null
        if (action != KeyAction.Space) spaceTypedTsheg = false

        when (action) {
            is KeyAction.Text -> insert(action.text)
            KeyAction.Backspace -> backspace()
            KeyAction.Shift -> {
                val time = now()
                shift = if (shift == Shift.ONCE && time - lastShiftTap < doubleTapInterval) Shift.LOCKED
                else if (shift == Shift.OFF) Shift.ONCE else Shift.OFF
                shiftIsAuto = false
                lastShiftTap = time
            }
            KeyAction.Space -> space()
            KeyAction.Return -> {
                commitWylie()
                document?.insertText("\n")
            }
            KeyAction.NextKeyboard -> {
                commitWylie()
                onNextKeyboard?.invoke()
            }
            is KeyAction.Page -> {
                commitWylie()
                page = action.page
            }
            KeyAction.SwitchScript -> {
                commitWylie()
                script = if (script == Script.ENGLISH) Script.TIBETAN else Script.ENGLISH
                page = KeyboardPage.LETTERS
                shift = Shift.OFF
                settings.putString(KeyboardSettings.Key.SCRIPT, script.raw)
            }
            KeyAction.ToggleWylie -> if (wylie && page != KeyboardPage.LETTERS) {
                // "wylie" chosen on the numbers page while Wylie is on already: its letters, not the
                // Tibetan ones.
                page = KeyboardPage.LETTERS
                shift = Shift.OFF
            } else {
                commitWylie()
                wylie = !wylie
                page = KeyboardPage.LETTERS
                shift = Shift.OFF
                settings.putBoolean(KeyboardSettings.Key.WYLIE, wylie)
            }
            // The number pad's digit choice lives in the keyboard model, not here.
            KeyAction.ToggleDigits -> {}
        }
        // Don't let auto-capitalization undo a Shift the user just turned off.
        refresh(autoCapitalize = action != KeyAction.Shift)
    }

    /** Another field has the keyboard: the letters typed in the last one are not for this one. */
    fun dropUnfinishedWylie() { wylieBuffer = "" }

    /**
     * The keyboard opens (or goes away): whatever page and Shift it was left on, it shows the
     * letters again, with Shift off until the text says a sentence starts here ([refresh]).
     */
    fun reopen() {
        commitWylie()
        page = KeyboardPage.LETTERS
        shift = Shift.OFF
        shiftIsAuto = false
        undoableAutocorrect = null
        spaceTypedTsheg = false
    }

    /**
     * Types [text] as is, outside the layout's rules (an emoji): a pending Wylie syllable is
     * committed first, nothing is stacked, cased or autocorrected.
     */
    fun insertLiteral(text: String) {
        val doc = document ?: return
        undoableAutocorrect = null
        spaceTypedTsheg = false
        commitWylie()
        doc.insertText(text)
        refresh()
    }

    /** Moves the cursor by [offset] UTF-16 units (space-bar slide). A pending Wylie syllable is committed first. */
    fun moveCursor(offset: Int) {
        val doc = document ?: return
        undoableAutocorrect = null
        spaceTypedTsheg = false
        commitWylie()
        doc.moveCursor(offset)
        refresh()
    }

    /** The user tapped a suggestion: it replaces the word being typed. */
    fun choose(suggestion: Suggestion) {
        val doc = document ?: return
        if (script == Script.TIBETAN) { chooseTibetan(suggestion, doc); return }
        val context = TypingContext.of(doc.textBeforeCursor)
        if (suggestion.kind == Suggestion.Kind.VERBATIM && privacy.mayLearn) english.learn(suggestion.text)
        replaceCurrentWord(context.currentWord, suggestion.text)
        doc.insertText(" ")
        undoableAutocorrect = null
        refresh()
    }

    private fun chooseTibetan(suggestion: Suggestion, doc: TextDocument) {
        commitWylie()
        val before = doc.textBeforeCursor
        val context = TibetanText.typingContext(before)
        if (suggestion.kind == Suggestion.Kind.VERBATIM && privacy.mayLearn) tibetan?.learn(suggestion.text)
        replaceCurrentWord(TibetanText.trailingSyllable(before), suggestion.text)
        doc.insertText(TibetanScript.TSHEG)
        observeCommit(suggestion.text, context)
        undoableAutocorrect = null
        spaceTypedTsheg = true
        refresh()
    }

    /** The syllable before the cursor is complete: autocorrect it if that's on and the engine is sure, then learn it. */
    private fun commitTibetanSyllable(doc: TextDocument, separator: String) {
        val before = doc.textBeforeCursor
        if (before.endsWith(TibetanScript.HALANTA)) {
            // ྄ is still there: a Sanskrit final (ཏ྄), or a stack left unfinished. The syllable rules
            // know neither, so it stays exactly as typed, and is not learned.
            doc.insertText(separator)
            return
        }
        val context = TibetanText.typingContext(before)
        var committed = context.currentWord
        if (autocorrectOn() && context.currentWord.isNotEmpty()) {
            val fix = tibetan?.autocorrection(context.currentWord, context)
            if (fix != null && fix != context.currentWord) {
                val typed = TibetanText.trailingSyllable(before)
                replaceCurrentWord(typed, fix)
                undoableAutocorrect = Undo(typed, fix, separator)
                committed = fix
            }
        }
        doc.insertText(separator)
        observeCommit(committed, context)
    }

    private fun autocorrectOn(): Boolean =
        privacy.mayAutocorrect && switchOn(KeyboardSettings.Key.AUTOCORRECT)

    /**
     * A typing switch from the app's keyboard settings; all default to on, as before they existed.
     * Read on every use, so a change in the app applies the next time a key is pressed.
     */
    private fun switchOn(key: String): Boolean = settings.getBoolean(key) ?: true

    private fun observeCommit(text: String, context: TypingContext) {
        if (!privacy.mayLearn) return
        val observer = tibetan as? CommitObserving ?: return
        var history = context.previousWords
        // A tapped word or a split fix can hold several syllables.
        for (syllable in text.split(TibetanScript.TSHEG)) {
            if (syllable.isEmpty()) continue
            observer.didCommit(syllable, TypingContext(syllable, history))
            history = (history + syllable).takeLast(3)
        }
    }

    // MARK: - Typing

    private fun insert(text: String) {
        val doc = document ?: return
        val cased = if (shiftAppliesCase && shift != Shift.OFF) text.uppercase() else text
        when {
            script == Script.ENGLISH -> doc.insertText(cased)
            wylie && page == KeyboardPage.LETTERS -> {
                wylieBuffer += cased
                // A shad ends the syllable: convert and commit right away.
                if (text == "/") commitWylie()
            }
            else -> insertTibetan(text, doc)
        }
        if (shift == Shift.ONCE) shift = Shift.OFF
    }

    private fun insertTibetan(text: String, doc: TextDocument) {
        val before = doc.textBeforeCursor
        if (text == TibetanScript.SHAD) {
            val shad = TibetanScript.shadInsertion(before)
            repeat(shad.deleteBackward) { doc.deleteBackward() }
            doc.insertText(shad.insert)
            return
        }
        if (text == TibetanScript.TSHEG && TibetanScript.isAfterSyllable(before)) {
            commitTibetanSyllable(doc, TibetanScript.TSHEG)
            return
        }
        // After ྄ (the stack key) a consonant goes under the letter before it: ས྄ + ག = སྒ. With
        // nothing to stack under, ྄ stays as it was typed.
        if (before.endsWith(TibetanScript.HALANTA) && TibetanScript.canStack(before.dropLast(1))) {
            val stacked = stacked(text)
            if (stacked != null) {
                // Typing over a selection: the first delete only removes that.
                if (doc.hasSelection) doc.deleteBackward()
                doc.deleteBackward()
                doc.insertText(stacked)
                return
            }
        }
        doc.insertText(text)
    }

    /**
     * A consonant in the form it takes under another letter. Long-press alternates can be several
     * code points (གྷ = ག + ྷ): the first is stacked. A subjoined letter (the ྲ key) is in that form
     * already. Null for anything else.
     */
    private fun stacked(text: String): String? {
        if (text.isEmpty()) return null
        val first = text.codePointAt(0)
        if (TibetanScript.isSubjoined(first)) return text
        if (!TibetanScript.isConsonant(first)) return null
        val head = TibetanScript.subjoined(String(Character.toChars(first))) ?: return null
        return head + text.substring(Character.charCount(first))
    }

    private fun space() {
        val doc = document ?: return
        if (script == Script.TIBETAN) {
            if (!wylie) {
                // The Tibetan letters have a ་ key of their own: ␣ is a real space. It ends a syllable
                // too. With Wylie on there is no ་ key on any page, so there space still types it.
                if (TibetanScript.isAfterSyllable(doc.textBeforeCursor)) commitTibetanSyllable(doc, " ")
                else doc.insertText(" ")
            } else if (wylieBuffer.isNotEmpty()) {
                commitWylie(TibetanScript.TSHEG)
                spaceTypedTsheg = true
            } else if (spaceTypedTsheg && doc.textBeforeCursor.endsWith(TibetanScript.TSHEG)) {
                // Second space in a row: the tsheg becomes a real space.
                doc.deleteBackward()
                doc.insertText(" ")
                spaceTypedTsheg = false
            } else if (TibetanScript.isAfterSyllable(doc.textBeforeCursor)) {
                commitTibetanSyllable(doc, TibetanScript.TSHEG)
                spaceTypedTsheg = true
            } else {
                doc.insertText(" ")
            }
            return
        }

        // Double space after a word -> ". " (unless the user turned it off).
        val before = doc.textBeforeCursor
        if (switchOn(KeyboardSettings.Key.DOUBLE_SPACE_PERIOD) && before.endsWith(" ") && before.length >= 2) {
            val previous = before[before.length - 2]
            if (previous.isLetter() || previous.isDigit()) {
                doc.deleteBackward()
                doc.insertText(". ")
                // refresh() turns Shift on for the new sentence.
                return
            }
        }

        val context = TypingContext.of(before)
        if (autocorrectOn()) {
            val fix = english.autocorrection(context.currentWord, context)
            if (fix != null && fix != context.currentWord) {
                replaceCurrentWord(context.currentWord, fix)
                undoableAutocorrect = Undo(context.currentWord, fix, " ")
            }
        }
        doc.insertText(" ")
    }

    private fun backspace() {
        val doc = document ?: return
        if (wylie && wylieBuffer.isNotEmpty()) {
            wylieBuffer = wylieBuffer.substring(0, wylieBuffer.length - 1)
            return
        }
        val undo = undoableAutocorrect?.takeIf { switchOn(KeyboardSettings.Key.BACKSPACE_UNDOES_AUTOCORRECT) }
        if (undo != null && doc.textBeforeCursor.endsWith(undo.replacement + undo.separator)) {
            // Undo the autocorrection and remember the word the user meant.
            doc.deleteBackward()
            replaceCurrentWord(undo.replacement, undo.typed)
            if (privacy.mayLearn) (if (script == Script.TIBETAN) tibetan else english)?.learn(undo.typed)
            undoableAutocorrect = null
            return
        }
        undoableAutocorrect = null
        doc.deleteBackward()
    }

    private fun replaceCurrentWord(word: String, replacement: String) {
        val doc = document ?: return
        repeat(doc.deleteUnits(word)) { doc.deleteBackward() }
        doc.insertText(replacement)
    }

    private fun commitWylie(separator: String = "") {
        val doc = document ?: return
        if (wylieBuffer.isEmpty()) return
        var tibetan = WylieConverter.toTibetan(wylieBuffer)
        // The converter writes "nga/" as ང། ; orthography keeps the tsheg: ང་།
        if (tibetan.endsWith("ང" + TibetanScript.SHAD)) {
            tibetan = tibetan.substring(0, tibetan.length - 1) + TibetanScript.TSHEG + TibetanScript.SHAD
        }
        doc.insertText(tibetan + separator)
        wylieBuffer = ""
    }

    // MARK: - Refresh

    /**
     * English: Shift goes on by itself where a sentence starts, and off again when the cursor is no
     * longer there (the full stop was deleted, the cursor moved into a word). It only takes back a
     * Shift it turned on itself, never the user's. When the app does not say what is before the
     * cursor, nothing changes: "no answer" is not an empty field (it put capitals inside a word when
     * the keyboard was closed and opened again). Never in a password, email or web address field.
     */
    private fun autoShift(doc: TextDocument, before: String) {
        if (script != Script.ENGLISH || page != KeyboardPage.LETTERS || shift == Shift.LOCKED) return
        if (!privacy.mayCapitalize || !switchOn(KeyboardSettings.Key.AUTO_CAPITALIZE)) return
        if (before.isEmpty() && !doc.isEmptyBeforeCursor) return
        val last = before.trim { it == ' ' || it == '\t' || it == '\u00A0' }.lastOrNull()
        val sentenceStart = before.isEmpty() || before.endsWith("\n") ||
            (before.endsWith(" ") && (last == null || last == '\n' || last == '.' || last == '!' || last == '?'))
        if (sentenceStart && shift == Shift.OFF) {
            shift = Shift.ONCE
            shiftIsAuto = true
        } else if (!sentenceStart && shift == Shift.ONCE && shiftIsAuto) {
            shift = Shift.OFF
            shiftIsAuto = false
        }
    }

    /** The text without a ྄ that waits for the letter to stack: the words are for what is before it. */
    private fun withoutPendingStack(before: String): String =
        if (before.endsWith(TibetanScript.HALANTA) && TibetanScript.canStack(before.dropLast(1))) before.dropLast(1) else before

    /** Called after every key and when the host app's text changes. */
    fun refresh(autoCapitalize: Boolean = true) {
        val doc = document ?: return
        val before = doc.textBeforeCursor

        if (autoCapitalize) autoShift(doc, before)

        val found = when {
            !privacy.maySuggest -> emptyList()
            script == Script.ENGLISH -> english.suggestions(TypingContext.of(before))
            page == KeyboardPage.LETTERS && wylieBuffer.isEmpty() ->
                tibetan?.suggestions(TibetanText.typingContext(withoutPendingStack(before))) ?: emptyList()
            else -> emptyList()
        }
        // Where autocorrect is off for the field (no-suggestions flag), no word is marked as the
        // one space will type.
        suggestions = if (privacy.mayAutocorrect) found else found.map { if (it.isAutocorrect) it.copy(isAutocorrect = false) else it }
    }
}
