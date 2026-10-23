package com.kharagedition.yiglychecker.presentation.assistant

import androidx.annotation.StringRes
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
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
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.ui.theme.tibetanAware

/** The small blue rounded square with a "Y" that stands for the app. */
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

/** The colored dot beside an issue's category. */
@Composable
fun IssueType.dotColor(): Color = when (this) {
    IssueType.SPELLING -> MaterialTheme.colorScheme.error
    IssueType.GRAMMAR -> MaterialTheme.colorScheme.primary
    IssueType.PUNCTUATION -> MaterialTheme.extra.warning
    IssueType.WORD_CHOICE -> MaterialTheme.extra.success
    IssueType.HONORIFIC -> MaterialTheme.colorScheme.tertiary
    IssueType.CAPITALIZATION -> MaterialTheme.colorScheme.secondary
}

/**
 * Text with some character ranges highlighted as "inserted" (what a rewrite changed).
 * Tibetan text gets a roomy serif style.
 */
@Composable
fun HighlightedText(
    text: String,
    changed: List<IntRange>,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = 19.sp
) {
    val highlight = MaterialTheme.extra.insert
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
    Text(
        text = annotated,
        modifier = modifier,
        color = MaterialTheme.colorScheme.onSurface,
        style = tibetanAware(text, MaterialTheme.typography.bodyLarge.copy(fontSize = fontSize, lineHeight = fontSize * 1.5f))
    )
}

/**
 * "…before [old → fix] after…": the fix in its surroundings. The old text is struck through and the
 * fix highlighted; for a pure insertion only the fix shows.
 */
fun issueSnippet(
    text: String,
    word: WordChange,
    oldColor: Color,
    fixBackground: Color,
    context: Int = 14
): AnnotatedString = buildAnnotatedString {
    val ws = word.start.coerceIn(0, text.length)
    val we = word.end.coerceIn(ws, text.length)
    val from = (ws - context).coerceAtLeast(0)
    val to = (we + context).coerceAtMost(text.length)
    if (from > 0) append("…")
    append(text.substring(from, ws))
    if (word.before.isNotEmpty() && word.before != word.after) {
        withStyle(SpanStyle(color = oldColor, textDecoration = TextDecoration.LineThrough)) { append(word.before) }
        append(" ")
    }
    withStyle(SpanStyle(background = fixBackground, fontWeight = FontWeight.SemiBold)) { append(word.after) }
    append(text.substring(we, to))
    if (to < text.length) append("…")
}

/** Three softly pulsing bars shown while a result loads. */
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
                    .background(MaterialTheme.colorScheme.surfaceVariant)
            )
        }
    }
}
