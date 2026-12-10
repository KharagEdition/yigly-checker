package com.kharagedition.yiglychecker.data.local

import android.content.Context
import android.content.SharedPreferences
import com.kharagedition.yiglychecker.service.utils.ServiceConstants
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.distinctUntilChanged

/** Everything the user can change about the floating assistant. */
data class OverlaySettings(
    /** Master switch: show the floating button when the keyboard opens. */
    val assistantEnabled: Boolean = true,
    /** Check a moment after typing stops. Off: only when the button is tapped (saves usage). */
    val checkWhileTyping: Boolean = false,
    /**
     * What the app's own editor does (see [OverlayPreferences.editorChecksWhileTyping]): the choice once
     * made, else on. What the "Check while I type" switches show. Read only; [OverlayPreferences.update]
     * does not write it.
     */
    val editorCheckWhileTyping: Boolean = true,
    /** 1 (small) to 5 (large). */
    val pillSize: Int = DEFAULT_SIZE,
    /** 1 (solid) to 5 (faint). Applies while the button is waiting, not while it has suggestions. */
    val pillTransparency: Int = DEFAULT_TRANSPARENCY,
    /** Show only the number of suggestions, not the first fix. */
    val compactPill: Boolean = false,
    /** Offer Undo for a few seconds after a change. */
    val showUndo: Boolean = true,
    /** Packages the user blocked (pill dropped on the X). */
    val blockedPackages: Set<String> = emptySet(),
    /** Packages of [DefaultBlocklist] the user unblocked. */
    val unblockedDefaults: Set<String> = emptySet()
) {
    /** Every package where the assistant stays off: the user's blocks and the defaults still on. */
    val allBlocked: Set<String> = blockedPackages + (DefaultBlocklist.packages - unblockedDefaults)

    /** [allBlocked], and any other app whose name says bank or payments ([DefaultBlocklist.blocksByName]). */
    fun isBlocked(packageName: String): Boolean =
        packageName in allBlocked || DefaultBlocklist.blocksByName(packageName)

    companion object {
        const val MIN_LEVEL = 1
        const val MAX_LEVEL = 5
        const val DEFAULT_SIZE = 3
        const val DEFAULT_TRANSPARENCY = 2
    }
}

/**
 * Reads and writes [OverlaySettings] in the same preferences file the accessibility service uses, so a
 * change in the app's Settings screen reaches the floating button straight away.
 */
class OverlayPreferences(private val prefs: SharedPreferences) {

    constructor(context: Context) : this(
        context.applicationContext.getSharedPreferences(ServiceConstants.PREFS_NAME, Context.MODE_PRIVATE)
    )

    fun read(): OverlaySettings = OverlaySettings(
        assistantEnabled = prefs.getBoolean(KEY_ENABLED, true),
        checkWhileTyping = prefs.getBoolean(KEY_CHECK_WHILE_TYPING, false),
        editorCheckWhileTyping = !prefs.getBoolean(KEY_CHECK_WHILE_TYPING_CHOSEN, false) || prefs.getBoolean(KEY_CHECK_WHILE_TYPING, false),
        pillSize = prefs.getInt(KEY_SIZE, OverlaySettings.DEFAULT_SIZE).coerceLevel(),
        pillTransparency = prefs.getInt(KEY_TRANSPARENCY, OverlaySettings.DEFAULT_TRANSPARENCY).coerceLevel(),
        compactPill = prefs.getBoolean(KEY_COMPACT, false),
        showUndo = prefs.getBoolean(KEY_UNDO, true),
        blockedPackages = prefs.getStringSet(KEY_BLOCKED, emptySet())?.toSet() ?: emptySet(),
        unblockedDefaults = prefs.getStringSet(KEY_UNBLOCKED_DEFAULTS, emptySet())?.toSet() ?: emptySet()
    )

    /** Settings now, then again after every change (from the app or the service). */
    val changes: Flow<OverlaySettings> = callbackFlow {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> trySend(read()) }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        trySend(read())
        awaitClose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }.distinctUntilChanged()

    fun update(transform: (OverlaySettings) -> OverlaySettings) {
        val s = transform(read())
        prefs.edit()
            .putBoolean(KEY_ENABLED, s.assistantEnabled)
            .putBoolean(KEY_CHECK_WHILE_TYPING, s.checkWhileTyping)
            .putInt(KEY_SIZE, s.pillSize.coerceLevel())
            .putInt(KEY_TRANSPARENCY, s.pillTransparency.coerceLevel())
            .putBoolean(KEY_COMPACT, s.compactPill)
            .putBoolean(KEY_UNDO, s.showUndo)
            .putStringSet(KEY_BLOCKED, s.blockedPackages)
            .putStringSet(KEY_UNBLOCKED_DEFAULTS, s.unblockedDefaults)
            .apply()
    }

    /**
     * The user's own "Check while I type" choice (Settings, Profile, or the account's `autoCheck`): saved,
     * and remembered as chosen, so [editorChecksWhileTyping] follows it from then on. [update] alone
     * writes every key on any change (a blocked app, the pill size), so a saved value is not a choice.
     */
    fun setCheckWhileTyping(on: Boolean) {
        update { it.copy(checkWhileTyping = on) }
        prefs.edit().putBoolean(KEY_CHECK_WHILE_TYPING_CHOSEN, true).apply()
    }

    /** True once the user (or their account) chose "Check while I type" on or off. */
    val checkWhileTypingChosen: Boolean get() = prefs.getBoolean(KEY_CHECK_WHILE_TYPING_CHOSEN, false)

    /**
     * Whether the app's own document editor checks while typing: the user's choice once made, else on,
     * as the website's editor (`autoCheck ?? true`). The floating assistant keeps
     * [OverlaySettings.checkWhileTyping], off until chosen: it reads text in other apps.
     */
    fun editorChecksWhileTyping(): Boolean = read().editorCheckWhileTyping

    fun block(packageName: String) = update {
        it.copy(blockedPackages = it.blockedPackages + packageName, unblockedDefaults = it.unblockedDefaults - packageName)
    }

    /** Turns the assistant back on in [packageName], whether the user or [DefaultBlocklist] blocked it. */
    fun unblock(packageName: String) = update {
        it.copy(
            blockedPackages = it.blockedPackages - packageName,
            unblockedDefaults = if (packageName in DefaultBlocklist.packages) it.unblockedDefaults + packageName else it.unblockedDefaults
        )
    }

    fun resetAppearance() = update {
        it.copy(
            pillSize = OverlaySettings.DEFAULT_SIZE,
            pillTransparency = OverlaySettings.DEFAULT_TRANSPARENCY,
            compactPill = false,
            showUndo = true
        )
    }

    /** Debug builds only: answer with canned results so the assistant works without signing in. */
    var useDemoBackend: Boolean
        get() = prefs.getBoolean(KEY_DEMO_BACKEND, false)
        set(value) = prefs.edit().putBoolean(KEY_DEMO_BACKEND, value).apply()

    private fun Int.coerceLevel() = coerceIn(OverlaySettings.MIN_LEVEL, OverlaySettings.MAX_LEVEL)

    private companion object {
        const val KEY_ENABLED = "overlay_assistant_enabled"
        const val KEY_CHECK_WHILE_TYPING = "overlay_check_while_typing"
        const val KEY_CHECK_WHILE_TYPING_CHOSEN = "overlay_check_while_typing_chosen"
        const val KEY_SIZE = "overlay_pill_size"
        const val KEY_TRANSPARENCY = "overlay_pill_transparency"
        const val KEY_COMPACT = "overlay_pill_compact"
        const val KEY_UNDO = "overlay_show_undo"
        const val KEY_BLOCKED = "overlay_blocked_packages"
        const val KEY_UNBLOCKED_DEFAULTS = "overlay_unblocked_default_packages"
        const val KEY_DEMO_BACKEND = "overlay_demo_backend"
    }
}
