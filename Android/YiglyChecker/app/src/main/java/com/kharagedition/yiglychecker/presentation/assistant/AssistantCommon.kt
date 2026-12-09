package com.kharagedition.yiglychecker.presentation.assistant

import androidx.annotation.StringRes
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.WordChange
import com.kharagedition.yiglychecker.domain.model.IssueType
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor

/**
 * True where the tabs get little height (the keyboard's ✨ panel in landscape, ~40 % of a phone's
 * short side): controls take one row, the header scrolls with the results, and less room is kept
 * empty, so the results scroll and the main buttons (Accept all, Use, Copy) stay on screen.
 */
val LocalAssistantCompact = staticCompositionLocalOf { false }

/**
 * Asks the window the tabs are in for the keyboard (true) or gives it back (false). The floating
 * assistant's overlay is not focusable, so the app underneath keeps its keyboard; a tab with a text
 * box (Reply) asks for focus while the user types in it or pastes. A no-op where the window is an
 * ordinary focusable one (the app's editor).
 */
val LocalSheetKeyboard = staticCompositionLocalOf<(Boolean) -> Unit> { {} }

/** The small blue rounded square with a "Y" that stands for the app (login, home; not the sheet). */
@Composable
fun YiglyMark(size: Dp = 32.dp, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(size * 0.28f))
            .background(MaterialTheme.colorScheme.primary),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = "Y",
            color = MaterialTheme.colorScheme.onPrimary,
            fontWeight = FontWeight.Bold,
            fontSize = (size.value * 0.45f).sp
        )
    }
}

@StringRes
fun IssueType.labelRes(): Int = when (this) {
    IssueType.SPELLING -> R.string.a_type_spelling
    IssueType.GRAMMAR -> R.string.a_type_grammar
    IssueType.PUNCTUATION -> R.string.a_type_punctuation
    IssueType.WORD_CHOICE -> R.string.a_type_word_choice
    IssueType.HONORIFIC -> R.string.a_type_honorific
    IssueType.CAPITALIZATION -> R.string.a_type_capitalization
}

// ── Black-and-white type for the sheet ──────────────────────────────────

/** Tab titles and section headings. */
internal val SheetTitleStyle = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp)
internal val SheetBodyStyle = TextStyle(fontSize = 14.sp, lineHeight = 20.sp)
internal val SheetSmallStyle = TextStyle(fontSize = 12.5.sp, lineHeight = 17.sp)

/** Result text: Tibetan in the Tibetan face, one step larger. */
internal fun resultStyle(text: String, fontSize: TextUnit = 16.sp): TextStyle =
    textStyleFor(text, TextStyle(fontSize = fontSize, lineHeight = fontSize * 1.5f))

/**
 * Text with some character ranges marked as changed (what Improve changed): ink, bold, on a `line` tint.
 */
@Composable
fun HighlightedText(
    text: String,
    changed: List<IntRange>,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = 16.sp
) {
    val highlight = bw.line
    val annotated = remember(text, changed, highlight) {
        buildAnnotatedString {
            var pos = 0
            for (range in changed) {
                if (range.first > pos) append(text.substring(pos, range.first))
                val end = (range.last + 1).coerceAtMost(text.length)
                withStyle(SpanStyle(background = highlight, fontWeight = FontWeight.SemiBold)) {
                    append(text.substring(range.first.coerceAtMost(text.length), end))
                }
                pos = end
            }
            if (pos < text.length) append(text.substring(pos))
        }
    }
    Text(text = annotated, modifier = modifier, color = bw.ink, style = resultStyle(text, fontSize))
}

/**
 * "…before [word → fix] after…": the fix in its surroundings. The old word is struck through in
 * [oldColor], then an arrow, then the fix in [fixColor], bold. A pure insertion shows only the fix.
 */
fun issueSnippet(
    text: String,
    word: WordChange,
    oldColor: Color,
    fixColor: Color,
    context: Int = 14
): AnnotatedString = buildAnnotatedString {
    val ws = word.start.coerceIn(0, text.length)
    val we = word.end.coerceIn(ws, text.length)
    val from = clusterStart(text, (ws - context).coerceAtLeast(0))
    val to = clusterEnd(text, (we + context).coerceAtMost(text.length))
    if (from > 0) append("…")
    append(text.substring(from, ws))
    if (word.before.isNotEmpty() && word.before != word.after) {
        withStyle(SpanStyle(color = oldColor, textDecoration = TextDecoration.LineThrough)) { append(word.before) }
        withStyle(SpanStyle(color = oldColor)) { append(" → ") }
    }
    withStyle(SpanStyle(color = fixColor, fontWeight = FontWeight.Bold)) { append(word.after) }
    append(text.substring(we, to))
    if (to < text.length) append("…")
}

/**
 * [at] moved back to the start of its letter, so a cut never starts on a combining mark (a Tibetan
 * vowel or subjoined letter shown on a dotted circle) or the second half of an emoji.
 */
internal fun clusterStart(text: String, at: Int): Int {
    var i = at.coerceIn(0, text.length)
    while (i in 1 until text.length && joinsPrevious(text, i)) i--
    return i
}

/** [at] moved forward past the marks of the letter before it, so a cut never splits a letter. */
internal fun clusterEnd(text: String, at: Int): Int {
    var i = at.coerceIn(0, text.length)
    while (i < text.length && joinsPrevious(text, i)) i++
    return i
}

/** The UTF-16 unit at [i] belongs to the letter before it: a combining mark or an emoji's second half. */
private fun joinsPrevious(text: String, i: Int): Boolean {
    val c = text[i]
    if (Character.isLowSurrogate(c)) return true
    return when (Character.getType(c).toByte()) {
        Character.NON_SPACING_MARK, Character.COMBINING_SPACING_MARK, Character.ENCLOSING_MARK -> true
        else -> false
    }
}

/** A result card: 10 dp corners, 1 dp `line` border; the chosen one has a 1.5 dp `ink` border. */
@Composable
fun ResultCard(
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val base = modifier
        .fillMaxWidth()
        .clip(BwSmallShape)
        .background(bw.panel)
        .border(if (selected) 1.5.dp else 1.dp, if (selected) bw.ink else bw.line, BwSmallShape)
    val clickable = if (onClick != null) Modifier.selectable(selected = selected, role = Role.RadioButton, onClick = onClick) else Modifier
    val vertical = if (LocalAssistantCompact.current) 8.dp else 12.dp
    Column(base.then(clickable).padding(horizontal = 14.dp, vertical = vertical), content = content)
}

/**
 * A result's text and its 👍 / 👎: the thumbs under the text, or (compact) beside it, so the card is a
 * row shorter and the result fits above the pinned buttons.
 */
@Composable
fun ColumnScope.ResultBody(text: @Composable (Modifier) -> Unit, thumbs: @Composable (Modifier) -> Unit) {
    if (LocalAssistantCompact.current) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
            text(Modifier.weight(1f))
            thumbs(Modifier)
        }
    } else {
        text(Modifier)
        thumbs(Modifier.align(Alignment.End))
    }
}

/**
 * A notice card in a tab: errors, limits and Premium. Icon and title, a line of text, and an optional
 * primary action (Upgrade, Try again).
 */
@Composable
fun NoticeCard(
    icon: ImageVector?,
    title: String?,
    body: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    extra: @Composable (ColumnScope.() -> Unit)? = null
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.paper)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (icon != null) Icon(icon, null, tint = bw.ink, modifier = Modifier.size(18.dp))
            if (title != null) Text(title, style = SheetBodyStyle.copy(fontWeight = FontWeight.SemiBold), color = bw.ink)
        }
        if (body.isNotBlank()) {
            Text(
                text = body,
                style = SheetBodyStyle,
                color = bw.ink2,
                modifier = Modifier.padding(top = if (title != null || icon != null) 6.dp else 0.dp)
            )
        }
        extra?.invoke(this)
        if (actionLabel != null && onAction != null) {
            PrimaryButton(actionLabel, onAction, modifier = Modifier.padding(top = 12.dp))
        }
    }
}

/** Softly pulsing skeleton cards shown while results load. */
@Composable
fun SkeletonCards(count: Int, modifier: Modifier = Modifier) {
    val transition = rememberInfiniteTransition(label = "skeleton")
    val alpha by transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.85f,
        animationSpec = infiniteRepeatable(tween(800), RepeatMode.Reverse),
        label = "skeletonAlpha"
    )
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        repeat(count) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(BwSmallShape)
                    .border(1.dp, bw.line, BwSmallShape)
                    .padding(horizontal = 14.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf(0.95f, 0.6f).forEach { fraction ->
                    Box(
                        Modifier
                            .fillMaxWidth(fraction)
                            .height(12.dp)
                            .alpha(alpha)
                            .clip(RoundedCornerShape(6.dp))
                            .background(bw.line)
                    )
                }
            }
        }
    }
}

/** Three softly pulsing bars shown while a check runs. */
@Composable
fun LoadingBars(modifier: Modifier = Modifier) {
    val transition = rememberInfiniteTransition(label = "loadingBars")
    val alpha by transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.85f,
        animationSpec = infiniteRepeatable(tween(800), RepeatMode.Reverse),
        label = "loadingAlpha"
    )
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        listOf(1f, 0.85f, 0.6f).forEach { fraction ->
            Box(
                Modifier
                    .fillMaxWidth(fraction)
                    .height(16.dp)
                    .alpha(alpha)
                    .clip(RoundedCornerShape(8.dp))
                    .background(bw.line)
            )
        }
    }
}

/** A short centred hint, e.g. "Tap a style to rewrite your text." */
@Composable
fun SheetHint(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        style = SheetSmallStyle.copy(fontSize = 13.sp),
        color = bw.ink3,
        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 18.dp, horizontal = 4.dp)
    )
}

/**
 * Shown when the last fix, Accept all or Use could not be written into the field (the app refused
 * the change, or its text changed meanwhile). Nothing was marked done.
 */
@Composable
fun WriteFailedNote(state: com.kharagedition.yiglychecker.assistant.SessionState, modifier: Modifier = Modifier) {
    if (!state.writeFailed) return
    Text(
        text = androidx.compose.ui.res.stringResource(com.kharagedition.yiglychecker.R.string.a_write_failed),
        style = SheetSmallStyle,
        color = com.kharagedition.yiglychecker.ui.theme.bw.ink,
        modifier = modifier.padding(top = 8.dp)
    )
}
