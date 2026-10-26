package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.PillContent
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.ui.theme.tibetanAware

/**
 * The floating button. It sits on a screen edge (flat side against the edge) and says what Yigly
 * found before you tap: a count and the first fix. States: waiting, checking, found, all good, undo.
 *
 * [flatSideIsRight] is the edge the pill rests on.
 */
@Composable
fun AssistantPill(
    content: PillContent,
    settings: OverlaySettings,
    flatSideIsRight: Boolean,
    modifier: Modifier = Modifier
) {
    // 1 (small) .. 5 (large) => 0.8x .. 1.2x
    val factor = 0.8f + 0.1f * (settings.pillSize - 1)
    val circle = (38f * factor).dp
    val waitingAlpha = 1f - (settings.pillTransparency - 1) * 0.15f

    val shape = if (flatSideIsRight) {
        RoundedCornerShape(topStart = 50.dp, bottomStart = 50.dp, topEnd = 0.dp, bottomEnd = 0.dp)
    } else {
        RoundedCornerShape(topStart = 0.dp, bottomStart = 0.dp, topEnd = 50.dp, bottomEnd = 50.dp)
    }
    val isUndo = content is PillContent.Undo
    val containerColor = if (isUndo) MaterialTheme.colorScheme.onSurface else MaterialTheme.extra.card
    val description = pillDescription(content)

    // A plain Box, not a Surface: Surface swallows touches, and the overlay window needs them
    // to tell a tap from a drag.
    Box(
        modifier = modifier
            .alpha(if (content is PillContent.Idle) waitingAlpha else 1f)
            .shadow(6.dp, shape)
            .clip(shape)
            .background(containerColor)
            .then(if (isUndo) Modifier else Modifier.edgeBorder(MaterialTheme.colorScheme.outline, flatSideIsRight))
            .semantics { contentDescription = description }
    ) {
        AnimatedContent(
            targetState = content,
            transitionSpec = {
                (fadeIn(tween(160)) togetherWith fadeOut(tween(100))).using(SizeTransform(clip = false))
            },
            contentKey = { it::class },
            label = "pillContent",
            modifier = Modifier.animateContentSize(spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessMediumLow))
        ) { state ->
            Row(
                modifier = Modifier.padding(
                    start = if (flatSideIsRight) 4.dp else 8.dp,
                    end = if (flatSideIsRight) 8.dp else 4.dp,
                    top = 4.dp,
                    bottom = 4.dp
                ),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                when (state) {
                    PillContent.Idle -> Mark(circle, factor, checking = false)
                    PillContent.Checking -> Mark(circle, factor, checking = true)
                    PillContent.AllGood -> StatusCircle(circle, MaterialTheme.extra.success) {
                        Icon(Icons.Filled.Check, null, tint = Color.White, modifier = Modifier.size(circle * 0.55f))
                    }
                    PillContent.Undo -> Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = (circle.value * 0.2f).dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.Undo,
                            null,
                            tint = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = stringResource(R.string.a_undo),
                            color = MaterialTheme.colorScheme.surface,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = (14f * factor).sp
                        )
                    }
                    is PillContent.Found -> Found(state, circle, factor, compact = settings.compactPill)
                }
            }
        }
    }
}

@Composable
private fun StatusCircle(size: androidx.compose.ui.unit.Dp, color: Color, content: @Composable () -> Unit) {
    Box(
        modifier = Modifier.size(size).background(color, CircleShape),
        contentAlignment = Alignment.Center
    ) { content() }
}

/** The "Y" mark; with a spinning ring while checking. */
@Composable
private fun Mark(size: androidx.compose.ui.unit.Dp, factor: Float, checking: Boolean) {
    Box(contentAlignment = Alignment.Center) {
        StatusCircle(
            size,
            if (checking) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.primary
        ) {
            Text(
                text = "Y",
                color = if (checking) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onPrimary,
                fontWeight = FontWeight.Bold,
                fontSize = (16f * factor).sp
            )
        }
        if (checking) {
            CircularProgressIndicator(
                modifier = Modifier.size(size + 6.dp),
                strokeWidth = 2.5.dp,
                color = MaterialTheme.colorScheme.primary
            )
        }
    }
}

@Composable
private fun Found(
    state: PillContent.Found,
    circle: androidx.compose.ui.unit.Dp,
    factor: Float,
    compact: Boolean
) {
    val badgeColor = MaterialTheme.colorScheme.error
    // The badge pops in whenever the count changes, with a red ring that fades twice.
    val pop = remember { Animatable(1f) }
    val ring = remember { Animatable(1f) }
    LaunchedEffect(state.count) {
        pop.snapTo(0.7f)
        pop.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = 420f))
        repeat(2) {
            ring.snapTo(0f)
            ring.animateTo(1f, tween(700))
        }
    }

    Box(
        modifier = Modifier
            .scale(pop.value)
            .drawBehind {
                val r = size.minDimension / 2f
                drawCircle(
                    color = badgeColor.copy(alpha = (1f - ring.value) * 0.35f),
                    radius = r + ring.value * 10.dp.toPx()
                )
            }
            .size(circle)
            .background(badgeColor, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = state.count.coerceAtMost(99).toString(),
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = (15f * factor).sp
        )
    }

    if (!compact) {
        Column(modifier = Modifier.widthIn(max = 150.dp).padding(end = 6.dp)) {
            Text(
                text = stringResource(state.type.labelRes()),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = (11f * factor).sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = state.fix.ifBlank { "·" },
                color = MaterialTheme.colorScheme.primary,
                style = tibetanAware(
                    state.fix,
                    MaterialTheme.typography.titleSmall.copy(fontSize = (16f * factor).sp, lineHeight = (20f * factor).sp)
                ),
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun pillDescription(content: PillContent): String = when (content) {
    PillContent.Idle -> stringResource(R.string.a_pill_idle)
    PillContent.Checking -> stringResource(R.string.a_pill_checking)
    PillContent.AllGood -> stringResource(R.string.a_pill_all_good)
    PillContent.Undo -> stringResource(R.string.a_pill_undo)
    is PillContent.Found -> pluralStringResource(R.plurals.a_pill_found, content.count, content.count)
}

/**
 * A 1dp outline around the pill except on its flat side. The outline is drawn on a rectangle that
 * reaches past the flat edge, and the pill's clip cuts that part off, so no straight line shows where
 * the pill sits against an edge.
 */
private fun Modifier.edgeBorder(color: Color, flatSideIsRight: Boolean): Modifier = drawWithContent {
    drawContent()
    val stroke = 1.dp.toPx()
    val overshoot = stroke * 3
    val left = if (flatSideIsRight) 0f else -overshoot
    val right = if (flatSideIsRight) size.width + overshoot else size.width
    drawRoundRect(
        color = color,
        topLeft = Offset(left + stroke / 2, stroke / 2),
        size = Size(right - left - stroke, size.height - stroke),
        cornerRadius = CornerRadius(size.height / 2),
        style = Stroke(stroke)
    )
}
