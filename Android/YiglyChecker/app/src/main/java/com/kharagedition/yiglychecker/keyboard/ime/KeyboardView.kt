package com.kharagedition.yiglychecker.keyboard.ime

import androidx.compose.foundation.background
import androidx.compose.ui.res.stringResource
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.EmojiEmotions
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.Keyboard
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardColorTheme
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPhoto
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSizing
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.keyboard.core.PasteOffer
import com.kharagedition.yiglychecker.keyboard.core.KeyboardTokens
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.layout.KeyRows
import com.kharagedition.yiglychecker.keyboard.layout.KeySpec
import com.kharagedition.yiglychecker.keyboard.layout.KeyStyle
import com.kharagedition.yiglychecker.keyboard.layout.NumberPadLayout
import com.kharagedition.yiglychecker.keyboard.layout.SplitLayout
import com.kharagedition.yiglychecker.keyboard.layout.TibetanLayout
import com.kharagedition.yiglychecker.keyboard.core.LongPressAlternates
import com.kharagedition.yiglychecker.presentation.assistant.labelRes
import com.kharagedition.yiglychecker.presentation.components.BetaBadge
import com.kharagedition.yiglychecker.presentation.components.betaDescription
import com.kharagedition.yiglychecker.presentation.components.isBeta
import com.kharagedition.yiglychecker.ui.theme.BwDark
import com.kharagedition.yiglychecker.ui.theme.BwLight
import com.kharagedition.yiglychecker.ui.theme.YiglyTheme
import com.kharagedition.yiglychecker.ui.theme.hasTibetan
import com.kharagedition.yiglychecker.ui.theme.bw

// Port of iOS/Keyboard/Views/KeyboardRootView.swift and the drawing half of KeyPopup.swift.

object KeyboardMetrics {
    /** Portrait; the keyboard draws with [KeyboardSizing], which is shorter in landscape. */
    val barHeight = 44.dp
    /** Room for five rows (the Tibetan letter page); four-row pages get taller keys. */
    val keysHeight = (47 * 5 + 8).dp
    val totalHeight = barHeight + keysHeight
    val keySpacing = 6.dp
    val keyCorner = 6.dp
    /** The Tibetan pages sit closer together, with wider keys (the Monlam keyboard's proportions). */
    val tibetanKeySpacing = 2.6.dp
    val tibetanVerticalInset = 2.3.dp
    val tibetanKeyCorner = 4.6.dp
    val sidePadding = 3.dp
    /** Extra height while the ✨ panel shows, so results get room between its controls and buttons. */
    val assistantExtra = 120.dp
}

/**
 * The keyboard's colours, from the chosen theme's tokens ([KeyboardColorTheme], docs/design/COLORS.md
 * "Keyboard themes"). Nothing in the keyboard picks a colour of its own.
 */
@Immutable
data class KeyboardColors(
    val keyboardBackground: Color,
    val bar: Color,
    val characterKey: Color,
    val functionKey: Color,
    val pressedKey: Color,
    val keyText: Color,
    val keyShadow: Color,
    val keyPopup: Color,
    val yigly: Color,
    val onYigly: Color,
    val secondary: Color
) {
    companion object {
        fun from(tokens: KeyboardTokens) = KeyboardColors(
            keyboardBackground = Color(tokens.ground), bar = Color(tokens.bar), characterKey = Color(tokens.key),
            functionKey = Color(tokens.keyFn), pressedKey = Color(tokens.pressed), keyText = Color(tokens.keyText),
            keyShadow = Color(tokens.shadow), keyPopup = Color(tokens.popup), yigly = Color(tokens.accent),
            onYigly = Color(tokens.onAccent), secondary = Color(tokens.keySub)
        )

        val light = from(KeyboardColorTheme.DEFAULT.lightSet)
        val dark = from(KeyboardColorTheme.DEFAULT.darkSet)
    }
}

private val LocalKeyboardColors = staticCompositionLocalOf { KeyboardColors.light }
private val kb: KeyboardColors @Composable get() = LocalKeyboardColors.current

/**
 * Room to leave under the keys for the navigation bar. Since Android 13 the system draws the
 * keyboard's own navigation row (hide and switch-keyboard buttons) inside the IME window, at the
 * height of `navigation_bar_frame_height`. Some phones report only the thin gesture-bar inset, so
 * the keys ended up under those buttons: take the larger of the two whenever there is a bar.
 */
@Composable
private fun keyboardBottomInset(): androidx.compose.ui.unit.Dp {
    val density = LocalDensity.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val nav = WindowInsets.navigationBars.getBottom(density)
    val frame = remember(context) { imeNavigationRowPx(context) }
    val px = if (nav > 0) maxOf(nav, frame) else 0
    return with(density) { px.toDp() }
}

/** Height of the system's keyboard navigation row (0 before Android 13, which draws no such row). */
private fun imeNavigationRowPx(context: android.content.Context): Int {
    if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU) return 0
    val res = context.resources
    @android.annotation.SuppressLint("DiscouragedApi", "InternalInsetResource")
    val id = res.getIdentifier("navigation_bar_frame_height", "dimen", "android")
    return if (id != 0) res.getDimensionPixelSize(id) else (48 * res.displayMetrics.density).toInt()
}

/** The whole keyboard: top bar, then the keys or the ✨ panel, with the key popup floating over both. */
@Composable
fun KeyboardScreen(
    model: KeyboardModel,
    assistant: KeyboardAssistant,
    dark: Boolean,
    onUpgrade: () -> Unit,
    theme: KeyboardColorTheme = KeyboardColorTheme.DEFAULT,
    /** "Use my photo" (Premium): drawn behind the keys under a layer of the theme's ground. */
    photo: ImageBitmap? = null,
    /** Dimming in percent ([KeyboardPhoto.dimAlpha]); raised with borderless keys. */
    photoDim: Int = KeyboardPhoto.DEFAULT_DIM
) {
    val colors = remember(theme, dark) { KeyboardColors.from(theme.tokens(dark)) }
    val bwColors = if (dark) BwDark else BwLight
    YiglyTheme(darkTheme = dark) {
        CompositionLocalProvider(LocalKeyboardColors provides colors) {
            var rootCoordinates by remember { mutableStateOf<LayoutCoordinates?>(null) }
            val sizing = keyboardSizing(model)
            val barHeight = sizing.barHeight.dp
            val bodyHeight = sizing.bodyHeight.dp
            // The IME window reaches under the navigation bar, where Android draws its own keyboard
            // buttons (hide, switch keyboard): keep the keys above them.
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(if (model.showingAssistant) bwColors.panel else colors.keyboardBackground)
                    .padding(bottom = keyboardBottomInset())
                    .height(barHeight + bodyHeight)
                    .onGloballyPositioned { rootCoordinates = it }
            ) {
                Column(Modifier.fillMaxSize()) {
                    TopBar(
                        model, assistant,
                        // The ✨ panel brings its own ground; otherwise the theme's bar colour.
                        Modifier.height(barHeight).background(if (model.showingAssistant) Color.Transparent else colors.bar),
                        compact = sizing.isLandscape
                    )
                    Box(Modifier.fillMaxWidth().height(bodyHeight)) {
                        if (photo != null && !model.showingAssistant) {
                            Image(photo, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
                            Box(Modifier.matchParentSize().background(colors.keyboardBackground.copy(alpha = KeyboardPhoto.dimAlpha(photoDim, model.borderlessKeys))))
                        }
                        when {
                            model.showingAssistant ->
                                KeyboardAssistantPanel(assistant, compact = sizing.isLandscape, onUpgrade = onUpgrade, onClose = {
                                    // Same as the ✨ toggle: the panel's text and results go too.
                                    model.showingAssistant = false
                                    assistant.panelClosed()
                                })
                            model.showingClipboard -> ClipboardPanel(
                                items = model.clipboardItems,
                                enabled = model.clipboard != null,
                                keep = model.clipboardKeep,
                                colors = colors,
                                onPaste = model::pasteClip,
                                onPin = model::setClipPinned,
                                onRemove = model::removeClip,
                                onClear = model::clearClips,
                                onBackspace = model::backspace,
                                onLetters = { model.showingClipboard = false },
                                lettersLabel = if (model.script == TypingEngine.Script.TIBETAN) "ཀཁག" else "ABC"
                            )
                            model.showingEmoji -> EmojiPanel(
                                recent = model.recentEmoji,
                                skinTone = model.skinTone,
                                colors = colors,
                                onEmoji = model::insertEmoji,
                                onSkinTone = model::chooseSkinTone,
                                onBackspace = model::backspace,
                                onLetters = { model.showingEmoji = false },
                                lettersLabel = if (model.script == TypingEngine.Script.TIBETAN) "\u0F40\u0F41\u0F42" else "ABC"
                            )
                            else -> KeysView(model, sizing, rootCoordinates)
                        }
                    }
                }
                KeyPopupOverlay(model.press)
            }
        }
    }
}

// MARK: - Top bar: Yigly button + suggestions / Wylie preview / feature tabs

/**
 * The bar's buttons are small and start at the edge, so the words get the width: on a 360 dp phone
 * the buttons of a full bar take 236 dp (they took 314, which left the three words 46 dp together).
 */
private object BarMetrics {
    val EDGE = 4.dp
    val GAP = 2.dp
    val ASSISTANT_WIDTH = 28.dp
    val ASSISTANT_HEIGHT = 26.dp
    val BUTTON_WIDTH = 28.dp
    val ICON = 17.dp
}

@Composable
private fun TopBar(model: KeyboardModel, assistant: KeyboardAssistant, modifier: Modifier, compact: Boolean) {
    val showing = model.showingAssistant
    val bwColors = bw
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        val assistantLabel = if (showing) stringResource(R.string.kb_cd_back_to_keyboard) else stringResource(R.string.kb_cd_assistant)
        Box(
            Modifier
                .padding(start = BarMetrics.EDGE, end = BarMetrics.GAP)
                .size(width = BarMetrics.ASSISTANT_WIDTH, height = BarMetrics.ASSISTANT_HEIGHT)
                .clip(RoundedCornerShape(8.dp))
                .background(if (showing) bwColors.panel else bwColors.ink)
                .border(1.dp, if (showing) bwColors.line else bwColors.ink, RoundedCornerShape(8.dp))
                .clickable {
                    if (showing) {
                        model.showingAssistant = false
                        assistant.panelClosed()
                    } else {
                        model.showingAssistant = true
                        assistant.panelOpened()
                    }
                }
                .semantics { contentDescription = assistantLabel },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                if (showing) Icons.Filled.Keyboard else Icons.Filled.AutoAwesome,
                contentDescription = null,
                tint = if (showing) bwColors.ink else bwColors.paper,
                modifier = Modifier.size(14.dp)
            )
        }
        Box(Modifier.weight(1f).fillMaxHeight()) {
            when {
                showing -> {
                    // The user's buttons first; every other tab after them, including tabs added later.
                    val first = model.panelTabs.map { it.tab }
                    FeatureTabs(assistant, compact, first + AssistantTab.entries.filter { it !in first })
                }
                model.wylieBuffer.isNotEmpty() -> WyliePreview(model.wylieBuffer, model.wyliePreview)
                else -> Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                    val buttons = model.shownAiButtons
                    if (buttons.isNotEmpty()) {
                        val words = model.suggestions.size + (if (model.pasteChip != null) 1 else 0)
                        AiButtons(buttons, showLabels = AiBar.showsLabels(words)) { action ->
                            model.showingEmoji = false
                            model.showingClipboard = false
                            model.showingAssistant = true
                            assistant.panelOpened(action.tab)
                        }
                    }
                    Box(Modifier.weight(1f).fillMaxHeight()) { SuggestionStrip(model) }
                }
            }
        }
        // Like Gboard: while a word is being typed its completions and fixes (or the Wylie preview)
        // get the bar's whole width, and the 📋 😊 ⚙ buttons come back between words (empty bar or
        // short next-word guesses), so they stay in reach. A page they opened keeps its way back.
        val barBusy = model.suggestions.any { it.kind != Suggestion.Kind.PREDICTION } || model.wylieBuffer.isNotEmpty()
        // Undo after the ✨ panel changed the text: only while the field is exactly as it left it.
        if (!showing && assistant.canUndo) {
            BarButton(Icons.AutoMirrored.Filled.Undo, stringResource(R.string.kb_cd_undo_ai)) { assistant.undoLast() }
        }
        if (!showing && (!barBusy || model.showingClipboard || model.showingEmoji)) {
            BarButton(
                icon = if (model.showingClipboard) Icons.Filled.Keyboard else Icons.Filled.ContentPaste,
                description = if (model.showingClipboard) stringResource(R.string.kb_cd_back_to_keyboard) else stringResource(R.string.kb_clipboard_title)
            ) { model.toggleClipboard() }
            BarButton(
                icon = if (model.showingEmoji) Icons.Filled.Keyboard else Icons.Filled.EmojiEmotions,
                description = if (model.showingEmoji) stringResource(R.string.kb_cd_back_to_keyboard) else stringResource(R.string.kb_cd_emoji)
            ) {
                model.showingEmoji = !model.showingEmoji
                if (model.showingEmoji) model.showingClipboard = false
            }
            if (model.showsVoiceKey && !model.showingClipboard && !model.showingEmoji) {
                BarButton(Icons.Filled.Mic, stringResource(R.string.kb_cd_voice)) { model.host?.switchToVoiceInput() }
            }
            BarButton(Icons.Filled.Settings, stringResource(R.string.kb_settings_section)) { model.host?.openSettings() }
            Spacer(Modifier.width(BarMetrics.GAP))
        }
    }
}

/**
 * The one-tap AI buttons at the start of the bar ([AiBar]): icons in the muted bar colour, the whole
 * bar high and [BarMetrics.BUTTON_WIDTH] wide; with nothing else in the bar and room for them, their names too. A tap opens the ✨
 * panel on that action, which starts on the field's text; nothing is read or sent before the tap.
 */
@Composable
private fun AiButtons(buttons: List<AiAction>, showLabels: Boolean, onTap: (AiAction) -> Unit) {
    val colors = kb
    val configuration = androidx.compose.ui.platform.LocalConfiguration.current
    // Names only when there is room for them next to the bar's own buttons (and their Beta pills;
    // the Tibetan pill is far wider than "Beta").
    val pillDp = if (stringResource(R.string.beta_label).hasTibetan()) AiBar.BETA_PILL_DP_TIBETAN else AiBar.BETA_PILL_DP
    val labels = showLabels && AiBar.labelsFit(configuration.screenWidthDp, buttons.size, buttons.count { it.isBeta }, pillDp)
    Row(verticalAlignment = Alignment.CenterVertically) {
        for (action in buttons) {
            val label = stringResource(action.tab.labelRes())
            // "Translate, beta" for TalkBack, whether or not the name is on screen.
            val name = if (action.isBeta) betaDescription(label) else label
            Row(
                Modifier
                    .height(40.dp)
                    .widthIn(min = BarMetrics.BUTTON_WIDTH)
                    .clip(RoundedCornerShape(14.dp))
                    .clickable { onTap(action) }
                    .padding(horizontal = if (labels) 8.dp else 0.dp)
                    .semantics(mergeDescendants = true) { contentDescription = name; role = Role.Button },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center
            ) {
                Icon(action.icon, contentDescription = null, tint = colors.secondary, modifier = Modifier.size(BarMetrics.ICON))
                if (labels) {
                    Spacer(Modifier.width(4.dp))
                    Text(label, fontSize = 13.sp, color = colors.secondary, maxLines = 1)
                    if (action.isBeta) {
                        Spacer(Modifier.width(4.dp))
                        BetaBadge(color = colors.secondary)
                    }
                }
            }
        }
    }
}

/** A small icon button at the end of the bar (emoji, settings), as on Gboard's toolbar. */
@Composable
private fun BarButton(icon: androidx.compose.ui.graphics.vector.ImageVector, description: String, onClick: () -> Unit) {
    Box(
        Modifier.size(width = BarMetrics.BUTTON_WIDTH, height = 36.dp).clip(RoundedCornerShape(14.dp)).clickable(onClick = onClick)
            .semantics { contentDescription = description; role = Role.Button },
        contentAlignment = Alignment.Center
    ) { Icon(icon, contentDescription = null, tint = kb.secondary, modifier = Modifier.size(BarMetrics.ICON)) }
}

/**
 * The page starts with a number row: letters with the setting on, the English symbol pages always.
 * Never the number pad, whose four rows are all the same height.
 */
private fun hasNumberRow(model: KeyboardModel): Boolean =
    model.numberPad == null && KeyboardSizing.pageHasNumberRow(model.page, model.script == TypingEngine.Script.ENGLISH, model.numberRow)

/**
 * The keyboard's heights for what is on screen now ([KeyboardSizing]): rows of 50 dp times the
 * "Keyboard height" setting in portrait; compact rows and a cap of half the screen in landscape.
 */
@Composable
private fun keyboardSizing(model: KeyboardModel): KeyboardSizing {
    val configuration = androidx.compose.ui.platform.LocalConfiguration.current
    val landscape = configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
    return KeyboardSizing(
        // Landscape has its own height setting; the half-screen cap in KeyboardSizing still applies.
        scale = if (landscape) model.landscapeHeightScale else model.heightScale,
        numberRow = model.numberRow,
        pageRows = model.rows.size,
        pageHasNumberRow = hasNumberRow(model),
        letterPageRows = model.letterPageRowCount - if (model.numberRow) 1 else 0,
        body = when {
            model.showingAssistant -> KeyboardSizing.Body.ASSISTANT
            model.showingClipboard -> KeyboardSizing.Body.CLIPBOARD
            model.showingEmoji -> KeyboardSizing.Body.EMOJI
            else -> KeyboardSizing.Body.KEYS
        },
        landscapeScreenHeight = if (landscape) configuration.screenHeightDp.toFloat() else null
    )
}

@Composable
private fun SuggestionStrip(model: KeyboardModel) = BoxWithConstraints(Modifier.fillMaxSize()) {
    val colors = kb
    val density = LocalDensity.current
    val barHeight = with(density) { maxHeight.toPx() }
    val cellWidth = with(density) { (maxWidth / 3 - 8.dp).toPx() }
    // The suggestions share one measured size and baseline, like the keys.
    val band = remember(model.suggestions, barHeight, cellWidth) {
        TibetanBand.of(model.suggestions.map { Pair(it.text, cellWidth) }, barHeight, barHeight * 0.6f, fill = 0.72f)
    }
    // English suggestions share one size too: the one the longest needs to fit its cell, down to
    // [SUGGESTION_MIN_SIZE] (below that it is ellipsized), so the three words look even.
    val measurer = rememberTextMeasurer()
    val count = model.suggestions.size.coerceAtLeast(1)
    val labelWidth = with(density) { ((maxWidth - 1.dp * (count - 1)) / count - 8.dp).toPx() } * 0.92f
    val latinSize = remember(model.suggestions, labelWidth) {
        val widths = model.suggestions.filter { !it.text.hasTibetanScript() }.map { s ->
            measurer.measure(
                suggestionLabel(s),
                TextStyle(fontSize = SUGGESTION_MAX_SIZE, fontWeight = if (s.isAutocorrect) FontWeight.SemiBold else FontWeight.Normal),
                maxLines = 1,
                softWrap = false
            ).size.width.toFloat()
        }
        sharedLatinSize(widths, labelWidth, SUGGESTION_MAX_SIZE.value, SUGGESTION_MIN_SIZE.value).sp
    }
    val chipMaxWidth = maxWidth * 0.45f
    Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
        model.pasteChip?.let { chip -> PasteChip(chip, Modifier.widthIn(max = chipMaxWidth)) { model.pasteFromChip() } }
        model.suggestions.forEachIndexed { index, suggestion ->
            if (index > 0) Box(Modifier.width(1.dp).height(22.dp).background(colors.keyText.copy(alpha = 0.25f)))
            Box(
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .clickable { model.choose(suggestion) },
                contentAlignment = Alignment.Center
            ) {
                FittedLabel(
                    text = suggestionLabel(suggestion),
                    // Tibetan: the band. English: the shared size, still shrinking past it if needed.
                    maxSize = if (suggestion.text.hasTibetanScript()) SUGGESTION_MAX_SIZE else latinSize,
                    bold = suggestion.isAutocorrect,
                    color = colors.keyText,
                    band = band,
                    fillWidth = 0.92f,
                    // A long English word shrinks to fit before it is cut ("transac…").
                    minSize = SUGGESTION_MIN_SIZE,
                    modifier = Modifier.padding(horizontal = 4.dp)
                )
            }
        }
        if (model.suggestions.isEmpty()) Spacer(Modifier.weight(1f))
    }
}

/** "Paste what you copied": a chip with the first few characters of the copy; a tap pastes it. */
@Composable
private fun PasteChip(chip: PasteOffer.Chip, modifier: Modifier, onClick: () -> Unit) {
    val colors = kb
    val description = stringResource(R.string.kb_cd_paste, chip.preview)
    Row(
        modifier
            .padding(horizontal = 4.dp)
            .height(30.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(colors.characterKey)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp)
            .semantics(mergeDescendants = true) { contentDescription = description; role = Role.Button },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Icon(Icons.Filled.ContentPaste, contentDescription = null, tint = colors.secondary, modifier = Modifier.size(14.dp))
        Text(chip.preview, fontSize = 13.sp, color = colors.keyText, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
    }
}

@Composable
private fun WyliePreview(latin: String, tibetan: String) {
    val colors = kb
    Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(latin, fontSize = 14.sp, fontFamily = FontFamily.Monospace, color = colors.secondary, maxLines = 1)
        Icon(Icons.Filled.ArrowForward, contentDescription = null, tint = colors.secondary, modifier = Modifier.size(11.dp))
        FittedLabel(tibetan, color = colors.keyText, maxSize = 22.sp, modifier = Modifier.weight(1f), fillWidth = 1f, fillHeight = 0.72f)
    }
}

/** The panel tabs, the user's bar buttons first (A3). Selected: `ink` text with a 2 dp `ink` underline; others `ink-3`. */
@Composable
private fun FeatureTabs(assistant: KeyboardAssistant, compact: Boolean, order: List<AssistantTab>) {
    val tab by assistant.controller.tab.collectAsState()
    val bwColors = bw
    Column(Modifier.fillMaxSize()) {
        Row(
            // Scrolls sideways: six tabs and their Beta pills can be wider than the bar.
            Modifier.weight(1f).fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.Bottom
        ) {
            order.forEach { t ->
                val selected = t == tab
                val name = stringResource(t.labelRes())
                // "Translate, beta" for TalkBack; the pill itself is hidden from it.
                val spoken = if (t.isBeta) betaDescription(name) else name
                // The row scrolls, so the chosen tab may start off screen (a bar button opened the
                // panel on it, or the Tibetan pills pushed it out): bring it into view.
                val intoView = remember { BringIntoViewRequester() }
                LaunchedEffect(selected) { if (selected) intoView.bringIntoView() }
                Column(
                    Modifier
                        .bringIntoViewRequester(intoView)
                        // The underline spans the tab's own width.
                        .width(IntrinsicSize.Max)
                        .clickable { assistant.select(t) }
                        .semantics { role = Role.Tab; this.selected = selected; contentDescription = spoken },
                    verticalArrangement = Arrangement.Bottom
                ) {
                    // A thinner bar in landscape: less room around the label.
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = if (compact) 5.dp else 8.dp)) {
                        Text(
                            name,
                            fontSize = 14.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                            color = if (selected) bwColors.ink else bwColors.ink3,
                            maxLines = 1
                        )
                        if (t.isBeta) {
                            Spacer(Modifier.width(4.dp))
                            BetaBadge(color = bwColors.ink3)
                        }
                        if (t == AssistantTab.HUMANIZE && assistant.humanizeLocked) {
                            Spacer(Modifier.width(3.dp))
                            Icon(Icons.Filled.WorkspacePremium, contentDescription = null, tint = bwColors.ink3, modifier = Modifier.size(11.dp))
                        }
                    }
                    Box(Modifier.fillMaxWidth().height(2.dp).background(if (selected) bwColors.ink else Color.Transparent))
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(bwColors.line))
    }
}

// MARK: - Keys

@Composable
private fun KeysView(model: KeyboardModel, sizing: KeyboardSizing, rootCoordinates: LayoutCoordinates?) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val rows = model.rows
        val numberRow = hasNumberRow(model)
        // Every page fills the letter page's height: fewer rows get taller, the English symbol
        // pages' extra digit row (number row setting off) makes their rows shorter.
        val stretch = (maxHeight - 8.dp) / (sizing.pageHeight.dp - 8.dp)
        val rowH = sizing.rowHeight.dp * stretch
        val numH = sizing.numberRowHeight.dp * stretch
        val density = LocalDensity.current
        val containerWidth = with(density) { maxWidth.toPx() }
        model.press.density = density.density
        // Landscape, "Landscape layout" Split or Split with number pad: the page in two halves
        // ([SplitLayout]) with the middle empty or holding a number pad. Portrait is never split.
        val split = if (sizing.isLandscape) model.splitRows else null
        if (split != null) {
            // Both halves share one Tibetan letter size: it is measured over the whole page.
            val whole = split.left.indices.map { split.left[it] + split.right[it] }
            val pad = model.middlePadRows
            val shares = SplitLayout.shares(model.splitGap, withNumberPad = pad != null)
            val halfWidth = maxWidth * shares.half
            val middleWidth = maxWidth * shares.middle
            Row(Modifier.fillMaxSize()) {
                KeyGrid(split.left, whole, halfWidth, numberRow, rowH, numH, model, sizing, rootCoordinates, containerWidth)
                if (pad != null) {
                    // Four rows over the page's whole height, whatever the page's own row count.
                    val padRowH = (this@BoxWithConstraints.maxHeight - 8.dp) / pad.size
                    KeyGrid(pad, pad, middleWidth, false, padRowH, padRowH, model, sizing, rootCoordinates, containerWidth)
                } else {
                    Spacer(Modifier.width(middleWidth))
                }
                KeyGrid(split.right, whole, halfWidth, numberRow, rowH, numH, model, sizing, rootCoordinates, containerWidth)
            }
        } else {
            // A numeric field's number pad in landscape with a split layout: not split, centred,
            // so its keys are not a quarter of a wide screen each.
            val centred = sizing.isLandscape && model.numberPad != null && model.landscapeLayout.isSplit
            val width = if (centred) maxWidth * SplitLayout.CENTRED_PAD_SHARE else maxWidth
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                KeyGrid(rows, rows, width, numberRow, rowH, numH, model, sizing, rootCoordinates, containerWidth)
            }
        }
    }
}

/**
 * Rows of keys in a block [width] wide: the whole page, one half of a split page, or a number pad.
 * A row's ten units fill the block. [bandRows] are the rows the shared Tibetan letter size is
 * measured over (the block's own, or both halves of a split page).
 */
@Composable
private fun KeyGrid(
    rows: KeyRows, bandRows: KeyRows, width: androidx.compose.ui.unit.Dp, numberRow: Boolean,
    rowH: androidx.compose.ui.unit.Dp, numH: androidx.compose.ui.unit.Dp,
    model: KeyboardModel, sizing: KeyboardSizing, rootCoordinates: LayoutCoordinates?, containerWidth: Float
) {
    val unit = (width - KeyboardMetrics.sidePadding * 2) / 10
    val tibetan = model.tibetanPage
    val inset = if (tibetan) minOf(KeyboardMetrics.tibetanVerticalInset, sizing.keyVerticalInset.dp) else sizing.keyVerticalInset.dp
    val spacing = if (tibetan) KeyboardMetrics.tibetanKeySpacing else KeyboardMetrics.keySpacing
    val density = LocalDensity.current
    // The key face: the slot minus the inset top and bottom (5 dp, 3 dp in landscape) and the
    // 1 dp shadow; half the spacing each side.
    fun faceHeight(h: androidx.compose.ui.unit.Dp) = with(density) { (h - inset * 2 - 1.dp).toPx() }
    fun faceWidth(key: KeySpec) = with(density) { (unit * key.width.toFloat() - spacing).toPx() }
    // One measured size and baseline for every Tibetan letter key of the page, and one for the
    // number row (the approved design: every glyph inside its key, one head line, text follows
    // the key size).
    val letterRows = if (numberRow) bandRows.drop(1) else bandRows
    // "Key text size" scales the Tibetan band too, as far as the key face allows.
    val text = model.textScale
    val fill = (0.72f * text).coerceAtMost(0.92f)
    val widthFill = (0.84f * text).coerceAtMost(0.95f)
    val letterBand = remember(letterRows, rowH, unit, text) {
        val items = letterRows.flatten().filter { it.usesLetterBand() }.map { Pair(it.label, faceWidth(it)) }
        TibetanBand.of(items, faceHeight(rowH), faceHeight(rowH) * 0.62f * text, fill = fill, widthFill = widthFill)
    }
    val numberBand = remember(numberRow, bandRows.firstOrNull(), numH, unit, text) {
        if (!numberRow) null
        else TibetanBand.of(bandRows.first().map { Pair(it.label, faceWidth(it)) }, faceHeight(numH), faceHeight(numH) * 0.62f * text, fill = fill, widthFill = widthFill)
    }
    Column(Modifier.width(width).fillMaxHeight().padding(vertical = 4.dp, horizontal = KeyboardMetrics.sidePadding)) {
        rows.forEachIndexed { index, row ->
            val isNumberRow = numberRow && index == 0
            val h = if (isNumberRow) numH else rowH
            val band = if (isNumberRow) numberBand ?: letterBand else letterBand
            val face = faceHeight(h)
            Row(Modifier.fillMaxWidth().height(h), horizontalArrangement = Arrangement.Center) {
                for (key in row) {
                    // An empty slot (a number pad, the Tibetan symbol pages): it keeps the keys in their columns.
                    if (key.style == KeyStyle.SPACER) Spacer(Modifier.width(unit * key.width.toFloat()))
                    else KeyButton(key, model, rootCoordinates, containerWidth, band, face * sizing.labelScale, inset, spacing, Modifier.width(unit * key.width.toFloat()).fillMaxHeight())
                }
            }
        }
    }
}

@Composable
private fun KeyButton(key: KeySpec, model: KeyboardModel, rootCoordinates: LayoutCoordinates?, containerWidth: Float, band: TibetanBand, facePx: Float, verticalInset: androidx.compose.ui.unit.Dp, spacing: androidx.compose.ui.unit.Dp, modifier: Modifier) {
    val colors = kb
    var pressed by remember { mutableStateOf(false) }
    var frame by remember { mutableStateOf(Rect.Zero) }
    var keyCoordinates by remember { mutableStateOf<LayoutCoordinates?>(null) }
    val isBackspace = key.action == KeyAction.Backspace
    val isSpace = key.action == KeyAction.Space
    /** Sliding along it moves the cursor: space, and the Tibetan letters' wide ་ bar. */
    val slides = isSpace || key.isBar
    val tibetanPage = model.tibetanPage
    val shape = RoundedCornerShape(if (tibetanPage) KeyboardMetrics.tibetanKeyCorner else KeyboardMetrics.keyCorner)
    /**
     * Character keys that type text get the enlarged preview (not space). Not on the number pad:
     * its keys are large already, and a balloon would show each digit of a PIN to anyone looking.
     */
    val showsPreview = key.style == KeyStyle.CHARACTER && key.action is KeyAction.Text && !key.isBar && model.numberPad == null
    val isActive = when (key.action) {
        KeyAction.Shift -> model.shift != TypingEngine.Shift.OFF
        KeyAction.ToggleWylie -> model.wylie
        else -> false
    }
    val title = if (key.action == KeyAction.Shift) (if (model.shift == TypingEngine.Shift.LOCKED) "⇪" else "⇧") else model.label(key)
    // "Borderless keys": letter keys have no key shape, only a press highlight.
    val borderless = model.borderlessKeys && key.style == KeyStyle.CHARACTER && !isActive
    val fill = when {
        borderless -> if (pressed && !showsPreview) colors.pressedKey else Color.Transparent
        isActive -> colors.characterKey
        key.style == KeyStyle.CHARACTER -> if (pressed && !showsPreview) colors.pressedKey else colors.characterKey
        key.style == KeyStyle.FUNCTION -> if (pressed) colors.characterKey else colors.functionKey
        else -> if (pressed) colors.yigly.copy(alpha = 0.7f) else colors.yigly
    }
    /** What TalkBack says: the globe drawn on the key to English and ༡༢༣ say nothing to an English voice. */
    val spoken = when {
        key.action == KeyAction.SwitchScript && title == TibetanLayout.SWITCH_LABEL -> "ABC"
        key.action == KeyAction.ToggleDigits ->
            stringResource(if (title == NumberPadLayout.TO_TIBETAN_LABEL) R.string.kb_digits_to_tibetan else R.string.kb_digits_to_ascii)
        else -> title
    }
    val press = model.press
    /**
     * The key as it is now, not as it was when the gesture block started: a key keeps its id when
     * Shift or the digits change what it types, also while a finger is on it.
     */
    val currentKey by rememberUpdatedState(key)

    // The key leaves the screen under the finger (another page, ✨, emoji or the clipboard opened with
    // the other thumb): no finger-up comes, so a held ⌫ and the popup end here.
    DisposableEffect(key.id) {
        onDispose {
            if (isBackspace) model.stopRepeating()
            press.release(key.id)
        }
    }

    Box(
        modifier
            .padding(horizontal = spacing / 2, vertical = verticalInset)
            .pointerInput(key.id) {
                pressed = false
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    // After the touch: this block has been waiting since the last one, maybe before Shift.
                    @Suppress("NAME_SHADOWING")
                    val key = currentKey
                    down.consume()
                    pressed = true
                    model.keyDown(key)
                    if (isBackspace) {
                        model.tap(key)
                        model.startRepeatingBackspace()
                    } else {
                        val alternates = model.alternates(key)
                        if (showsPreview || alternates.isNotEmpty()) {
                            val root = rootCoordinates
                            val local = keyCoordinates
                            val downX = if (root != null && local != null && local.isAttached) root.localPositionOf(local, down.position).x else frame.center.x
                            // The label of the key as it is now: `title` is from when this block started.
                            press.showPreview(key.id, model.label(key), frame, containerWidth, balloon = showsPreview, fingerX = downX)
                        }
                        if (alternates.isNotEmpty()) press.scheduleAlternates(key.id, alternates, model.stripBase(key)) { model.alternatesOpened() }
                    }
                    // Space-bar slide (as on Gboard and SwiftKey): each step of the finger moves the cursor by one.
                    val cursorStep = 12.dp.toPx()
                    var slid = 0
                    // Holding space without sliding opens the keyboard picker (there is no 🌐 key on Android).
                    var pickerShown = false
                    val pickerHold = if (isSpace) Runnable { pickerShown = true; model.showKeyboardPicker() } else null
                    pickerHold?.let { spaceHandler.postDelayed(it, SPACE_HOLD_MILLIS) }
                    // Follow the finger until it lifts.
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: event.changes.first()
                        change.consume()
                        if (slides && press.popup?.isShowingAlternates != true) {
                            val steps = ((change.position.x - down.position.x) / cursorStep).toInt()
                            if (steps != slid && !pickerShown) {
                                pickerHold?.let { spaceHandler.removeCallbacks(it) }
                                // The finger slides: no long-press strip any more.
                                press.release(key.id)
                                model.moveCursor(steps - slid)
                                slid = steps
                            }
                        }
                        val root = rootCoordinates
                        val local = keyCoordinates
                        if (root != null && local != null && local.isAttached) {
                            press.track(key.id, root.localPositionOf(local, change.position))
                        }
                        if (!change.pressed) break
                    }
                    pressed = false
                    pickerHold?.let { spaceHandler.removeCallbacks(it) }
                    if (isBackspace) {
                        model.stopRepeating()
                    } else if (slides && (slid != 0 || pickerShown)) {
                        // The slide moved the cursor: nothing is typed.
                        press.release(key.id)
                    } else {
                        val release = press.release(key.id)
                        // Typing with two thumbs: Shift goes off when the first key is lifted, so the
                        // second one types what its place means then, not the capital it showed.
                        // Asked of the model: the keys on screen are redrawn a moment later.
                        val released = model.keyNow(key.id) ?: currentKey
                        if (release.wasShowingAlternates) {
                            release.text?.let { model.chooseAlternate(released, it) }
                        } else {
                            model.tap(released)
                        }
                    }
                }
            }
            .semantics {
                contentDescription = spoken
                role = Role.Button
                // TalkBack can't hold and slide, so the choices of the hold strip are actions.
                customActions = model.alternates(key).map { alternate ->
                    CustomAccessibilityAction(LongPressAlternates.label(alternate)) { model.chooseAlternate(key, alternate); true }
                }
            }
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .onGloballyPositioned { coords ->
                    keyCoordinates = coords
                    rootCoordinates?.let { root -> if (coords.isAttached) frame = root.localBoundingBoxOf(coords, clipBounds = false) }
                }
                .shadow(elevation = 0.dp, shape = shape, clip = false)
                .background(if (borderless) Color.Transparent else colors.keyShadow, shape)
                .padding(bottom = 1.dp)
                .clip(shape)
                .background(fill),
            contentAlignment = Alignment.Center
        ) {
            val labelColor = if (key.style == KeyStyle.PRIMARY) colors.onYigly else colors.keyText
            val icon = KeyIcons.of(key, model.shift, tibetanPage)
            if (icon != null) {
                // Half the key face high, within what a narrow key allows; "Key text size" applies.
                val size = with(LocalDensity.current) { (facePx * 0.5f * model.textScale).toDp() }.coerceIn(14.dp, 26.dp)
                Icon(icon, contentDescription = null, tint = labelColor, modifier = Modifier.size(size))
                return@Box
            }
            val big = key.style == KeyStyle.CHARACTER && key.label.codePointCount(0, key.label.length) <= 2
            // Latin labels follow the key face too: half its height for letters, about a third for function keys.
            val latinSize = with(LocalDensity.current) { (facePx * (if (big) 0.5f else 0.36f) * model.textScale).toSp() }
            FittedLabel(
                title,
                color = labelColor,
                maxSize = latinSize,
                // Letter keys share the page's size and baseline; function keys (the page keys) fit on their own.
                band = if (key.usesLetterBand()) band else null,
                fillWidth = 0.7f,
                fillHeight = (0.5f * model.textScale).coerceAtMost(0.8f)
            )
        }
    }
}

// MARK: - Popup

/** Draws the popup. Sits over the whole keyboard and never takes touches; the key's own gesture keeps tracking the finger. */
@Composable
private fun KeyPopupOverlay(press: KeyPressState) {
    val popup = press.popup ?: return
    if (popup.strip == null && (!press.previewVisible || !popup.balloon)) return
    val colors = kb
    val density = LocalDensity.current
    val key = popup.keyFrame
    val neck = with(density) { 10.dp.toPx() }
    // Top-row keys have only the bar above them, so the bubble shrinks rather than clip.
    val height = maxOf(with(density) { 34.dp.toPx() }, minOf(key.height * 1.1f, key.top - neck - 2))
    val top = key.top - neck - height
    val flare = minOf(with(density) { 10.dp.toPx() }, key.width * 0.3f)
    val strip = popup.strip
    val bubble = if (strip != null) {
        Rect(strip.originX.toFloat(), top, (strip.originX + strip.width).toFloat(), top + height)
    } else {
        val width = key.width + 2 * flare
        val x = minOf(maxOf(key.center.x - width / 2, 0f), popup.containerWidth - width)
        Rect(x, top, x + width, top + height)
    }
    Box(Modifier.fillMaxSize()) {
        Canvas(Modifier.fillMaxSize()) {
            val radius = with(density) { 8.dp.toPx() }
            // Shadow, then the balloon: bubble, neck and the key's own face.
            val path = Path().apply {
                addRoundRect(androidx.compose.ui.geometry.RoundRect(bubble, androidx.compose.ui.geometry.CornerRadius(radius)))
                val neckTopMinX = maxOf(key.left - flare, bubble.left)
                val neckTopMaxX = minOf(key.right + flare, bubble.right)
                val topY = bubble.bottom - 4
                val bottomY = key.top + 4
                val mid = (topY + bottomY) / 2
                moveTo(neckTopMinX, topY)
                lineTo(neckTopMaxX, topY)
                cubicTo(neckTopMaxX, mid, key.right, mid, key.right, bottomY)
                lineTo(key.left, bottomY)
                cubicTo(key.left, mid, neckTopMinX, mid, neckTopMinX, topY)
                close()
                addRoundRect(androidx.compose.ui.geometry.RoundRect(key, androidx.compose.ui.geometry.CornerRadius(with(density) { 6.dp.toPx() })))
            }
            translate(0f, with(density) { 1.dp.toPx() }) { drawPath(path, colors.keyShadow, style = Fill) }
            drawPath(path, colors.keyPopup, style = Fill)
        }
        if (strip != null) {
            val cellWidth = with(density) { strip.cellWidth.toFloat().toDp() }
            popup.alternateLabels.forEachIndexed { index, label ->
                val selected = index == popup.selected
                Box(
                    Modifier
                        .absoluteOffset(x = with(density) { (strip.cellMinX(index).toFloat() + 1).toDp() }, y = with(density) { (bubble.top + 4).toDp() })
                        .size(width = cellWidth - 2.dp, height = with(density) { (bubble.height - 8).toDp() })
                        .background(if (selected) colors.yigly else Color.Transparent, RoundedCornerShape(6.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    FittedLabel(label, color = if (selected) colors.onYigly else colors.keyText, maxSize = 22.sp)
                }
            }
        } else {
            Box(
                Modifier
                    .absoluteOffset(x = with(density) { bubble.left.toDp() }, y = with(density) { bubble.top.toDp() })
                    .size(width = with(density) { bubble.width.toDp() }, height = with(density) { bubble.height.toDp() }),
                contentAlignment = Alignment.Center
            ) {
                FittedLabel(popup.label, color = colors.keyText, maxSize = 30.sp)
            }
        }
    }
}

/** Character keys that type text share the page's letter size; space, return and function keys don't. */
private fun KeySpec.usesLetterBand(): Boolean = style == KeyStyle.CHARACTER && action is KeyAction.Text

/** The smallest a long Latin suggestion shrinks to before it is ellipsized. */
private val SUGGESTION_MIN_SIZE = 11.sp
private val SUGGESTION_MAX_SIZE = 16.sp

/** What the bar shows for a suggestion: the word, in quotes when it is what was typed. */
private fun suggestionLabel(suggestion: Suggestion): String =
    if (suggestion.kind == Suggestion.Kind.VERBATIM) "“${suggestion.text}”" else suggestion.text

/** How long space is held, without sliding, before the keyboard picker opens. */
private const val SPACE_HOLD_MILLIS = 600L

private val spaceHandler = android.os.Handler(android.os.Looper.getMainLooper())
