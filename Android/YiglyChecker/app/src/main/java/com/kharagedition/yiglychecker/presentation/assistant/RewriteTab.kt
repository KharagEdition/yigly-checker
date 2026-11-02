package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.ui.graphics.Color
import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Face
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Notes
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.SentimentSatisfied
import androidx.compose.material.icons.filled.ShortText
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.HumanizeVoice
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.assistant.RewriteState
import com.kharagedition.yiglychecker.assistant.TextDiff
import com.kharagedition.yiglychecker.ui.theme.tibetanAware

@StringRes
private fun RewriteMode.labelRes(): Int = when (this) {
    RewriteMode.IMPROVE -> R.string.a_mode_improve
    RewriteMode.FORMAL -> R.string.a_mode_formal
    RewriteMode.SIMPLE -> R.string.a_mode_simple
    RewriteMode.SHORTER -> R.string.a_mode_shorter
    RewriteMode.LONGER -> R.string.a_mode_longer
    RewriteMode.ACADEMIC -> R.string.a_mode_academic
    RewriteMode.FUNNY -> R.string.a_mode_funny
    RewriteMode.HUMANIZE -> R.string.a_mode_humanize
}

private fun RewriteMode.icon(): ImageVector = when (this) {
    RewriteMode.IMPROVE -> Icons.Filled.AutoAwesome
    RewriteMode.FORMAL -> Icons.Filled.Work
    RewriteMode.SIMPLE -> Icons.Filled.Lightbulb
    RewriteMode.SHORTER -> Icons.Filled.ShortText
    RewriteMode.LONGER -> Icons.Filled.Notes
    RewriteMode.ACADEMIC -> Icons.Filled.School
    RewriteMode.FUNNY -> Icons.Filled.SentimentSatisfied
    RewriteMode.HUMANIZE -> Icons.Filled.Face
}

@StringRes
private fun HumanizeVoice.labelRes(): Int = when (this) {
    HumanizeVoice.NATURAL -> R.string.a_voice_natural
    HumanizeVoice.SCHOLAR -> R.string.a_voice_scholar
    HumanizeVoice.STORYTELLER -> R.string.a_voice_storyteller
    HumanizeVoice.CONCISE -> R.string.a_voice_concise
}

/** Tab 2: improve, change the tone, or humanize the whole text. */
@Composable
fun RewriteTab(
    controller: AssistantController,
    onWriteText: (String) -> Unit,
    onUpgrade: () -> Unit,
    onDone: () -> Unit
) {
    val rewrite by controller.rewrite.collectAsState()
    val session by controller.session.state.collectAsState()

    Column {
        val title = when (rewrite.mode) {
            RewriteMode.IMPROVE -> stringResource(R.string.a_improve_title)
            RewriteMode.HUMANIZE -> stringResource(R.string.a_humanize_title)
            else -> stringResource(R.string.a_tone_title, stringResource(rewrite.mode.labelRes()))
        }
        Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(bottom = 12.dp))

        // The result area scrolls; the tone grid and the buttons stay put.
        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = 96.dp)
                .verticalScroll(rememberScrollState())
        ) {
            ResultArea(rewrite, originalText = session.text, onUpgrade = onUpgrade, controller = controller)
        }

        Spacer(Modifier.height(14.dp))
        Text(
            text = stringResource(R.string.a_tone),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 8.dp)
        )
        // Tone modes use the daily words for Rewrite/Translate/Write; Improve is grammar and stays open.
        val extrasLocked = remember(rewrite) { controller.extrasLock() != null }
        ToneGrid(
            selected = rewrite.mode,
            isPaid = controller.isPaidUser(),
            extrasLocked = extrasLocked,
            onSelect = controller::selectRewriteMode
        )

        if (rewrite.mode == RewriteMode.HUMANIZE && !rewrite.premiumRequired) {
            VoiceRow(selected = rewrite.voice, onSelect = controller::selectVoice)
        }

        if (rewrite.mode.usesExtras && rewrite.current != null && !rewrite.loading) {
            TextButton(onClick = controller::moreVersions, modifier = Modifier.height(40.dp)) {
                Text(
                    text = stringResource(R.string.a_more_versions, stringResource(rewrite.mode.labelRes())),
                    style = MaterialTheme.typography.labelMedium
                )
            }
        }

        if (rewrite.results.size > 1) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = stringResource(R.string.a_version_of, rewrite.index + 1, rewrite.results.size),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                TextButton(onClick = controller::nextVersion, modifier = Modifier.height(40.dp)) {
                    Text(stringResource(R.string.a_next_version), style = MaterialTheme.typography.labelMedium)
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)
        ) {
            TextButton(onClick = onDone, modifier = Modifier.height(46.dp)) {
                Text(stringResource(R.string.a_dismiss), style = MaterialTheme.typography.labelLarge)
            }
            Button(
                onClick = { controller.useRewrite()?.let(onWriteText); onDone() },
                enabled = rewrite.current != null && !rewrite.loading,
                modifier = Modifier.height(46.dp),
                shape = RoundedCornerShape(12.dp),
                contentPadding = PaddingValues(horizontal = 22.dp)
            ) {
                Text(
                    text = stringResource(R.string.a_use_version),
                    style = MaterialTheme.typography.labelLarge,
                    maxLines = 1,
                    softWrap = false
                )
            }
        }
    }
}

@Composable
private fun ResultArea(
    rewrite: RewriteState,
    originalText: String,
    onUpgrade: () -> Unit,
    controller: AssistantController
) {
    AnimatedContent(
        targetState = Triple(rewrite.loading, rewrite.premiumRequired, rewrite.error),
        transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(100)) },
        label = "rewriteResult"
    ) { (loading, premium, error) ->
        when {
            premium -> PremiumNotice(onUpgrade)
            error != null && rewrite.planError != null -> PlanLimitNotice(rewrite.planError, onUpgrade)
            error != null -> Column {
                Text(
                    text = stringResource(R.string.a_rewrite_error),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.error
                )
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp, bottom = 8.dp)
                )
                TextButton(onClick = controller::retryRewrite) { Text(stringResource(R.string.a_retry)) }
            }
            // A tone runs only when its tile is tapped: until then, say so instead of spinning.
            !loading && rewrite.current == null && rewrite.mode.usesExtras -> Text(
                text = stringResource(R.string.a_rewrite_pick),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 8.dp)
            )
            loading || rewrite.current == null -> LoadingBars()
            else -> {
                val result = rewrite.current.orEmpty()
                // Only Improve is a small edit, so only then is "what changed" worth highlighting.
                val changed = remember(originalText, result, rewrite.mode) {
                    if (rewrite.mode == RewriteMode.IMPROVE) TextDiff.changedRanges(originalText, result) else emptyList()
                }
                HighlightedText(text = result, changed = changed, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun PremiumNotice(onUpgrade: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.primaryContainer)
            .padding(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.Lock, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
            Text(
                stringResource(R.string.a_humanize_premium_title),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
        }
        Text(
            text = stringResource(R.string.a_humanize_premium_desc),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onPrimaryContainer,
            modifier = Modifier.padding(top = 6.dp, bottom = 12.dp)
        )
        Button(onClick = onUpgrade, shape = RoundedCornerShape(12.dp), modifier = Modifier.height(44.dp)) {
            Text(stringResource(R.string.a_upgrade), style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** Eight tiles, four per row: an icon and a label each. The chosen tone is outlined and tinted. */
@Composable
private fun ToneGrid(selected: RewriteMode, isPaid: Boolean, extrasLocked: Boolean, onSelect: (RewriteMode) -> Unit) {
    val modes = RewriteMode.entries
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        modes.chunked(4).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { mode ->
                    ToneTile(
                        mode = mode,
                        selected = mode == selected,
                        lock = when {
                            mode.isPremium && !isPaid -> TileLock.PREMIUM
                            mode.usesExtras && extrasLocked -> TileLock.EXTRAS
                            else -> null
                        },
                        onClick = { onSelect(mode) },
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

/** Why a tone tile shows a lock: Premium only, or today's Rewrite/Translate/Write words are used. */
private enum class TileLock { PREMIUM, EXTRAS }

@Composable
private fun ToneTile(mode: RewriteMode, selected: Boolean, lock: TileLock?, onClick: () -> Unit, modifier: Modifier) {
    val container by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent,
        tween(150),
        label = "toneContainer"
    )
    val content = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
    Surface(
        onClick = onClick,
        modifier = modifier.heightIn(min = 72.dp),
        shape = RoundedCornerShape(14.dp),
        color = container,
        border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline)
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 4.dp, vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Box {
                Icon(mode.icon(), contentDescription = null, tint = content, modifier = Modifier.size(22.dp))
                if (lock != null) {
                    Icon(
                        Icons.Filled.Lock,
                        contentDescription = stringResource(
                            if (lock == TileLock.PREMIUM) R.string.a_premium else R.string.a_extras_locked
                        ),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier
                            .size(11.dp)
                            .align(Alignment.TopEnd)
                    )
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = stringResource(mode.labelRes()),
                color = content,
                fontSize = 12.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                textAlign = TextAlign.Center,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun VoiceRow(selected: HumanizeVoice, onSelect: (HumanizeVoice) -> Unit) {
    Column(Modifier.padding(top = 12.dp)) {
        Text(
            text = stringResource(R.string.a_voice),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 8.dp)
        )
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            HumanizeVoice.entries.forEach { voice ->
                val on = voice == selected
                Surface(
                    onClick = { onSelect(voice) },
                    shape = RoundedCornerShape(999.dp),
                    color = if (on) MaterialTheme.colorScheme.primary else Color.Transparent,
                    border = BorderStroke(1.dp, if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline)
                ) {
                    Text(
                        text = stringResource(voice.labelRes()),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (on) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
                    )
                }
            }
        }
    }
}
