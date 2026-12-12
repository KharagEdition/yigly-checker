package com.kharagedition.yiglychecker.presentation.screens.keyboard

import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Keyboard
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.graphics.luminance
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.ClipboardKeep
import com.kharagedition.yiglychecker.keyboard.core.KeyboardHeight
import com.kharagedition.yiglychecker.keyboard.core.KeyboardLookSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSizing
import com.kharagedition.yiglychecker.keyboard.core.KeyboardTokens
import com.kharagedition.yiglychecker.keyboard.core.KeyTextSize
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.core.KeySoundKind
import com.kharagedition.yiglychecker.keyboard.core.LandscapeLayout
import com.kharagedition.yiglychecker.keyboard.core.SplitGap
import com.kharagedition.yiglychecker.keyboard.layout.SplitLayout
import com.kharagedition.yiglychecker.keyboard.core.KeySoundStyle
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardEngines
import com.kharagedition.yiglychecker.keyboard.core.KeyVibration
import com.kharagedition.yiglychecker.keyboard.ime.KeySoundPlayer
import com.kharagedition.yiglychecker.keyboard.ime.KeyVibrator
import com.kharagedition.yiglychecker.keyboard.ime.labelRes
import com.kharagedition.yiglychecker.keyboard.ime.isYiglyKeyboardEnabled
import com.kharagedition.yiglychecker.keyboard.ime.isYiglyKeyboardSelected
import com.kharagedition.yiglychecker.presentation.components.YiglyButton
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService
import com.kharagedition.yiglychecker.utils.isAccessibilityServiceEnabled
import com.kharagedition.yiglychecker.utils.openAccessibilitySettings

/**
 * How to turn the Yigly keyboard on, a field to try it in, and its switches: the Android version
 * of the iOS Home `KeyboardSetupSection` and the keyboard rows of its Settings tab. The switches
 * write the same keys the keyboard reads ([KeyboardSettings]).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KeyboardSetupScreen(onBackClick: () -> Unit, onThemeClick: () -> Unit = {}) {
    val context = LocalContext.current
    var enabled by remember { mutableStateOf(isYiglyKeyboardEnabled(context)) }
    var selected by remember { mutableStateOf(isYiglyKeyboardSelected(context)) }
    var pill by remember { mutableStateOf(pillStatus(context)) }
    val settings = remember { KeyboardEngines.settings(context) }
    var script by remember { mutableStateOf(settings.script) }
    var wylie by remember { mutableStateOf(settings.wylie) }
    var autocorrect by remember { mutableStateOf(settings.autocorrect) }
    var backspaceUndo by remember { mutableStateOf(settings.backspaceUndoesAutocorrect) }
    var doubleSpace by remember { mutableStateOf(settings.doubleSpacePeriod) }
    var autoCapitalize by remember { mutableStateOf(settings.autoCapitalize) }
    var sound by remember { mutableStateOf(settings.keySound) }
    var soundStyle by remember { mutableStateOf(settings.keySoundStyle) }
    // The picker's preview: the same player and samples as the keyboard, released with this screen.
    val soundPlayer = remember { KeySoundPlayer(context) }
    DisposableEffect(Unit) { onDispose { soundPlayer.release() } }
    val previewSound = { style: KeySoundStyle ->
        soundPlayer.prepare(listOf(style))
        soundPlayer.play(style, KeySoundKind.KEY)
    }
    var haptics by remember { mutableStateOf(settings.haptics) }
    var hapticStrength by remember { mutableStateOf(settings.hapticStrength) }
    val vibrator = remember { KeyVibrator(context) }
    var numberRow by remember { mutableStateOf(settings.numberRow) }
    var landscapeLayout by remember { mutableStateOf(settings.landscapeLayout) }
    var height by remember { mutableStateOf(settings.keyboardHeight) }
    var landscapeHeight by remember { mutableStateOf(settings.landscapeHeight) }
    var splitGap by remember { mutableStateOf(settings.splitGap) }
    var keyText by remember { mutableStateOf(settings.keyTextSize) }
    var borderless by remember { mutableStateOf(settings.borderlessKeys) }
    var keyPreview by remember { mutableStateOf(settings.keyPreview) }
    var clipboardHistory by remember { mutableStateOf(settings.clipboardHistory) }
    var clipboardKeep by remember { mutableStateOf(settings.clipboardKeep) }
    var clipboardLimit by remember { mutableStateOf(settings.clipboardLimit) }
    var confirmClear by remember { mutableStateOf(false) }
    val look = remember { KeyboardLookSettings(settings.store) }
    var colorTheme by remember { mutableStateOf(look.theme) }
    var tryText by remember { mutableStateOf("") }
    var aiButtons by remember { mutableStateOf(settings.aiButtons) }
    var choosingAiButtons by remember { mutableStateOf(false) }

    // "AI buttons" (A3) opens over this screen (no navigation route: back returns here).
    if (choosingAiButtons) {
        AiButtonsScreen(settings) {
            aiButtons = settings.aiButtons
            choosingAiButtons = false
        }
        return
    }

    // Back from the system settings or the keyboard picker: the ticks may have changed.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        enabled = isYiglyKeyboardEnabled(context)
        selected = isYiglyKeyboardSelected(context)
        pill = pillStatus(context)
        script = settings.script
        wylie = settings.wylie
        colorTheme = look.theme
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.kb_setup_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface,
                    navigationIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant
                )
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item { SectionLabel(stringResource(R.string.kb_setup_section)) }
            item {
                Card {
                    SetupStep(1, stringResource(R.string.kb_step_1), done = enabled,
                        status = if (enabled) stringResource(R.string.kb_status_enabled) else stringResource(R.string.kb_status_not_yet))
                    Divider()
                    SetupStep(2, stringResource(R.string.kb_step_2), done = selected,
                        status = if (selected) stringResource(R.string.kb_status_selected) else stringResource(R.string.kb_status_not_yet))
                    Divider()
                    SetupStep(3, stringResource(R.string.kb_step_3), done = null, status = null)
                    Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        YiglyButton(stringResource(R.string.kb_open_settings), { openKeyboardSettings(context) }, Modifier.weight(1f).height(46.dp))
                        YiglyButton(stringResource(R.string.kb_choose_keyboard), { showKeyboardPicker(context) }, Modifier.weight(1f).height(46.dp), enabled = enabled)
                    }
                }
            }

            // The floating Yigly button comes from the accessibility service, not the keyboard: it shows
            // over any keyboard (Yigly's too) once that service is on and running.
            item { SectionLabel(stringResource(R.string.kb_pill_section)) }
            item {
                Card {
                    SetupStep(4, stringResource(R.string.kb_pill_step), done = pill == PillStatus.RUNNING,
                        status = stringResource(when (pill) {
                            PillStatus.RUNNING -> R.string.kb_pill_on
                            PillStatus.NOT_RUNNING -> R.string.kb_pill_not_running
                            PillStatus.OFF -> R.string.kb_pill_off
                        }))
                    if (pill != PillStatus.RUNNING) {
                        Row(Modifier.padding(16.dp)) {
                            YiglyButton(stringResource(R.string.kb_pill_open), { openAccessibilitySettings(context) }, Modifier.weight(1f).height(46.dp))
                        }
                    }
                }
            }

            item { SectionLabel(stringResource(R.string.kb_try_section)) }
            item {
                OutlinedTextField(
                    value = tryText,
                    onValueChange = { tryText = it },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 140.dp),
                    placeholder = { Text(stringResource(R.string.kb_try_hint)) },
                    shape = RoundedCornerShape(12.dp)
                )
            }

            item { SectionLabel(stringResource(R.string.kb_settings_section)) }
            item {
                Card {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.kb_setting_script), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                        ScriptChip(stringResource(R.string.kb_script_tibetan), script == TypingEngine.Script.TIBETAN) {
                            script = TypingEngine.Script.TIBETAN; settings.script = script
                        }
                        Spacer(Modifier.width(8.dp))
                        ScriptChip(stringResource(R.string.kb_script_english), script == TypingEngine.Script.ENGLISH) {
                            script = TypingEngine.Script.ENGLISH; settings.script = script
                        }
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_wylie), stringResource(R.string.kb_setting_wylie_desc), wylie) { wylie = it; settings.wylie = it }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_autocorrect), stringResource(R.string.kb_setting_autocorrect_desc), autocorrect) { autocorrect = it; settings.autocorrect = it }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_backspace_undo), stringResource(R.string.kb_setting_backspace_undo_desc), backspaceUndo) {
                        backspaceUndo = it; settings.backspaceUndoesAutocorrect = it
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_double_space), stringResource(R.string.kb_setting_double_space_desc), doubleSpace) {
                        doubleSpace = it; settings.doubleSpacePeriod = it
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_auto_capitalize), stringResource(R.string.kb_setting_auto_capitalize_desc), autoCapitalize) {
                        autoCapitalize = it; settings.autoCapitalize = it
                    }
                    Divider()
                    val none = stringResource(R.string.kb_ai_buttons_off)
                    val names = aiButtons.map { stringResource(it.labelRes()) }
                    NavigationRow(stringResource(R.string.kb_ai_buttons_title), if (names.isEmpty()) none else names.joinToString(" · ")) {
                        choosingAiButtons = true
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_sound), null, sound) {
                        sound = it; settings.keySound = it
                        // Turning it on plays the chosen sound, so the switch answers at once.
                        if (it) previewSound(soundStyle)
                    }
                    if (sound) {
                        ChipRow(stringResource(R.string.kb_setting_sound_style)) {
                            for ((value, label) in listOf(
                                KeySoundStyle.SOFT to R.string.kb_sound_soft,
                                KeySoundStyle.TYPEWRITER to R.string.kb_sound_typewriter,
                                KeySoundStyle.POP to R.string.kb_sound_pop
                            )) {
                                ScriptChip(stringResource(label), soundStyle == value) {
                                    soundStyle = value; settings.keySoundStyle = value
                                    previewSound(value)
                                }
                            }
                        }
                        Text(stringResource(R.string.kb_setting_sound_note), style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp))
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_haptics), null, haptics) {
                        haptics = it; settings.haptics = it
                        // Turning it on vibrates once, so the switch answers at once.
                        if (it) vibrator.vibrate(hapticStrength)
                    }
                    if (haptics) {
                        ChipRow(stringResource(R.string.kb_setting_haptic_strength)) {
                            for ((value, label) in listOf(
                                KeyVibration.LIGHT to R.string.kb_haptic_light,
                                KeyVibration.MEDIUM to R.string.kb_haptic_medium,
                                KeyVibration.STRONG to R.string.kb_haptic_strong
                            )) {
                                ScriptChip(stringResource(label), hapticStrength == value) {
                                    hapticStrength = value; settings.hapticStrength = value
                                    vibrator.vibrate(value)
                                }
                            }
                        }
                    }
                }
            }

            item { SectionLabel(stringResource(R.string.kb_size_section)) }
            item {
                Card {
                    SizePreview(height, keyText, borderless, tibetan = script == TypingEngine.Script.TIBETAN && !wylie,
                        tokens = colorTheme.tokens(MaterialTheme.colorScheme.background.luminance() < 0.5f))
                    PercentSlider(stringResource(R.string.kb_setting_height), height, KeyboardHeight.MIN, KeyboardHeight.MAX, KeyboardHeight.STEP,
                        onChange = { height = it }, onDone = { settings.keyboardHeight = height })
                    PercentSlider(stringResource(R.string.kb_setting_height_landscape), landscapeHeight, KeyboardHeight.MIN, KeyboardHeight.MAX, KeyboardHeight.STEP,
                        onChange = { landscapeHeight = it }, onDone = { settings.landscapeHeight = landscapeHeight })
                    PercentSlider(stringResource(R.string.kb_setting_key_text), keyText, KeyTextSize.MIN, KeyTextSize.MAX, KeyTextSize.STEP,
                        onChange = { keyText = it }, onDone = { settings.keyTextSize = keyText })
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_borderless), stringResource(R.string.kb_setting_borderless_desc), borderless) {
                        borderless = it; settings.borderlessKeys = it
                    }
                }
            }

            item { SectionLabel(stringResource(R.string.kb_layout_section)) }
            item {
                Card {
                    ValueRow(stringResource(R.string.kb_setting_theme), stringResource(colorTheme.labelRes), onThemeClick)
                    Divider()
                    ChipRow(stringResource(R.string.kb_setting_landscape_layout)) {
                        for ((value, label) in listOf(
                            LandscapeLayout.FULL to R.string.kb_landscape_full,
                            LandscapeLayout.SPLIT to R.string.kb_landscape_split,
                            LandscapeLayout.SPLIT_NUMBERS to R.string.kb_landscape_split_numbers
                        )) {
                            ScriptChip(stringResource(label), landscapeLayout == value) {
                                landscapeLayout = value; settings.landscapeLayout = value
                            }
                        }
                    }
                    if (landscapeLayout.isSplit) {
                        // With the number pad the middle is never narrower than the pad, so the slider
                        // starts there; a smaller gap chosen for the plain split is kept.
                        val min = if (landscapeLayout == LandscapeLayout.SPLIT_NUMBERS) SplitLayout.MIN_PAD_PERCENT else SplitGap.MIN
                        PercentSlider(stringResource(R.string.kb_setting_split_gap), splitGap.coerceAtLeast(min), min, SplitGap.MAX, SplitGap.STEP,
                            onChange = { splitGap = it }, onDone = { settings.splitGap = splitGap })
                    }
                    LandscapePreview(landscapeLayout, splitGap, colorTheme.tokens(MaterialTheme.colorScheme.background.luminance() < 0.5f))
                    Text(stringResource(R.string.kb_setting_landscape_layout_desc), style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp))
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_number_row), stringResource(R.string.kb_setting_number_row_desc), numberRow) {
                        numberRow = it; settings.numberRow = it
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_key_preview), stringResource(R.string.kb_setting_key_preview_desc), keyPreview) {
                        keyPreview = it; settings.keyPreview = it
                    }
                    Divider()
                    SwitchRow(stringResource(R.string.kb_setting_clipboard), stringResource(R.string.kb_setting_clipboard_desc), clipboardHistory) {
                        clipboardHistory = it; settings.clipboardHistory = it
                        if (!it) ClipboardHistory(settings.store).clearAll()
                    }
                    if (clipboardHistory) {
                        Divider()
                        ChipRow(stringResource(R.string.kb_setting_clipboard_keep)) {
                            for ((value, label) in listOf(
                                ClipboardKeep.HOUR to R.string.kb_clipboard_keep_hour,
                                ClipboardKeep.DAY to R.string.kb_clipboard_keep_day,
                                ClipboardKeep.UNTIL_DELETED to R.string.kb_clipboard_keep_forever
                            )) {
                                ScriptChip(stringResource(label), clipboardKeep == value) {
                                    clipboardKeep = value; settings.clipboardKeep = value
                                    ClipboardHistory(settings.store).pruneExpired()
                                }
                            }
                        }
                        if (clipboardKeep == ClipboardKeep.UNTIL_DELETED) {
                            // Older apps do not mark copied passwords as private, so they would stay too.
                            Text(stringResource(R.string.kb_clipboard_keep_forever_warning), style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp))
                        }
                        Divider()
                        ChipRow(stringResource(R.string.kb_setting_clipboard_limit)) {
                            for (limit in KeyboardSettings.CLIPBOARD_LIMITS) {
                                ScriptChip(limit.toString(), clipboardLimit == limit) {
                                    clipboardLimit = limit; settings.clipboardLimit = limit
                                    ClipboardHistory(settings.store).pruneExpired()
                                }
                            }
                        }
                        Divider()
                        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                            TextButton(onClick = { confirmClear = true }) {
                                Text(stringResource(R.string.kb_clipboard_clear_all), color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
    }

    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text(stringResource(R.string.kb_clipboard_clear_all_title)) },
            text = { Text(stringResource(R.string.kb_clipboard_clear_all_desc)) },
            confirmButton = {
                TextButton(onClick = {
                    ClipboardHistory(settings.store).clearAll()
                    confirmClear = false
                }) { Text(stringResource(R.string.kb_clipboard_clear_all), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { confirmClear = false }) { Text(stringResource(R.string.cancel)) } }
        )
    }
}

/**
 * One key row drawn at the chosen height, text size and border, so the sliders show what they do.
 * Drawn in the chosen colour theme's tokens, so borderless keys look as they will on the keyboard.
 */
@Composable
private fun SizePreview(heightPercent: Int, textPercent: Int, borderless: Boolean, tibetan: Boolean, tokens: KeyboardTokens) {
    val labels = if (tibetan) listOf("ཀ", "ཁ", "ག", "ང", "ཅ", "ཆ", "ཇ", "ཉ", "ཏ", "ཐ") else "qwertyuiop".map(Char::toString)
    val rowHeight = (KeyboardSizing.BASE_ROW * heightPercent / 100f).dp
    val description = stringResource(R.string.kb_size_preview_cd)
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp).height(rowHeight)
            .clip(RoundedCornerShape(8.dp)).background(Color(tokens.ground))
            .padding(horizontal = 2.dp, vertical = 5.dp)
            .semantics { contentDescription = description },
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        for (label in labels) {
            Box(
                Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(6.dp))
                    .background(if (borderless) Color.Transparent else Color(tokens.key)),
                contentAlignment = Alignment.Center
            ) {
                Text(label, fontSize = (20f * textPercent / 100f).sp, color = Color(tokens.keyText), maxLines = 1)
            }
        }
    }
}

/**
 * A small picture of the keyboard in landscape for the chosen layout: the keys across the whole
 * width, in two halves with an empty middle, or in two halves with a number pad between them.
 * Blocks only (no letters), in the chosen colour theme's tokens.
 */
@Composable
private fun LandscapePreview(layout: LandscapeLayout, splitGap: Int, tokens: KeyboardTokens) {
    val description = stringResource(R.string.kb_landscape_preview_cd)
    @Composable
    fun block(keys: List<Int>, modifier: Modifier) {
        Column(modifier.fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            for (count in keys) {
                Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    repeat(count) {
                        Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(3.dp)).background(Color(tokens.key)))
                    }
                }
            }
        }
    }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 10.dp).height(64.dp)
            .clip(RoundedCornerShape(8.dp)).background(Color(tokens.ground)).padding(5.dp)
            .semantics { contentDescription = description },
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        if (layout == LandscapeLayout.FULL) {
            block(listOf(10, 9, 9, 5), Modifier.weight(1f))
        } else {
            // The shares the keyboard itself uses.
            val numbers = layout == LandscapeLayout.SPLIT_NUMBERS
            val shares = SplitLayout.shares(splitGap, numbers)
            block(listOf(5, 5, 5, 4), Modifier.weight(shares.half))
            if (numbers) block(listOf(3, 3, 3, 3), Modifier.weight(shares.middle))
            else Spacer(Modifier.weight(shares.middle))
            block(listOf(5, 4, 4, 3), Modifier.weight(shares.half))
        }
    }
}

/** A slider in whole percents with its value on the right; saved when the finger lifts. */
@Composable
private fun PercentSlider(title: String, value: Int, min: Int, max: Int, step: Int, onChange: (Int) -> Unit, onDone: () -> Unit) {
    val percent = stringResource(R.string.kb_percent, value)
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Text(percent, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Slider(
            value = value.toFloat(),
            onValueChange = { onChange(((it - min) / step).roundToInt() * step + min) },
            onValueChangeFinished = onDone,
            valueRange = min.toFloat()..max.toFloat(),
            steps = (max - min) / step - 1,
            // Read as "Space between the halves, 16%", not as a place in the range.
            modifier = Modifier.semantics { contentDescription = title; stateDescription = percent }
        )
    }
}

/** A label with a row of chips under it (choices too long for one line). */
@Composable
private fun ChipRow(title: String, chips: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)) {
        Text(title, style = MaterialTheme.typography.bodyLarge)
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { chips() }
    }
}

/** Home card: whether the keyboard is on, opening the setup screen. */
@Composable
fun KeyboardHomeCard(enabled: Boolean, onClick: () -> Unit) {
    // White card, blue when on (green is kept for writing fixes).
    val accent = if (enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    val tile = if (enabled) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(tile), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Keyboard, contentDescription = null, tint = accent)
        }
        Column(Modifier.weight(1f)) {
            Text(stringResource(if (enabled) R.string.kb_home_card_on else R.string.kb_home_card_off), style = MaterialTheme.typography.titleSmall)
            Text(
                stringResource(if (enabled) R.string.kb_home_card_on_desc else R.string.kb_home_card_off_desc),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

fun openKeyboardSettings(context: Context) {
    context.startActivity(Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

fun showKeyboardPicker(context: Context) {
    (context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showInputMethodPicker()
}

@Composable
private fun SectionLabel(text: String) {
    Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Card(content: @Composable () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp,
        shadowElevation = 1.dp
    ) { Column { content() } }
}

@Composable
private fun Divider() {
    Box(Modifier.fillMaxWidth().height(1.dp).background(MaterialTheme.colorScheme.outline.copy(alpha = 0.4f)))
}

private enum class PillStatus { RUNNING, NOT_RUNNING, OFF }

/** On in Settings and bound; on in Settings but stopped by the phone; or off. */
private fun pillStatus(context: android.content.Context): PillStatus = when {
    !isAccessibilityServiceEnabled(context) -> PillStatus.OFF
    GrammarAccessibilityService.isRunning -> PillStatus.RUNNING
    else -> PillStatus.NOT_RUNNING
}

@Composable
private fun SetupStep(number: Int, text: String, done: Boolean?, status: String?) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(
            Modifier.size(22.dp).clip(CircleShape)
                .background(if (done == true) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center
        ) {
            if (done == true) Icon(Icons.Filled.Check, contentDescription = null, tint = MaterialTheme.colorScheme.background, modifier = Modifier.size(14.dp))
            else Text("$number", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimaryContainer)
        }
        Column(Modifier.weight(1f)) {
            Text(text, style = MaterialTheme.typography.bodyMedium)
            if (status != null) {
                Text(status, style = MaterialTheme.typography.bodySmall,
                    color = if (done == true) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/** A row that opens another screen, with what is chosen there under its title. */
@Composable
private fun NavigationRow(title: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(value, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun SwitchRow(title: String, description: String?, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable { onChange(!checked) }.padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            if (description != null) Text(description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

/** A row that opens its own page, showing the current value. */
@Composable
private fun ValueRow(title: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ScriptChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.labelLarge,
        color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp)
    )
}
