package com.kharagedition.yiglychecker.presentation.assistant

import androidx.annotation.StringRes
import com.kharagedition.yiglychecker.assistant.assistantErrorText
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Notes
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.SentimentSatisfied
import androidx.compose.material.icons.filled.ShortText
import androidx.compose.material.icons.filled.Subject
import androidx.compose.material.icons.filled.WavingHand
import androidx.compose.material.icons.filled.Work
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.RewriteMode
import com.kharagedition.yiglychecker.assistant.RewriteState
import com.kharagedition.yiglychecker.assistant.TextDiff
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackThumbs
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw

@StringRes
internal fun RewriteMode.labelRes(): Int = when (this) {
    RewriteMode.IMPROVE -> R.string.a_mode_improve
    RewriteMode.FORMAL -> R.string.a_mode_formal
    RewriteMode.SIMPLE -> R.string.a_mode_simple
    RewriteMode.FRIENDLY -> R.string.a_mode_friendly
    RewriteMode.SHORTER -> R.string.a_mode_shorter
    RewriteMode.LONGER -> R.string.a_mode_longer
    RewriteMode.ACADEMIC -> R.string.a_mode_academic
    RewriteMode.FUNNY -> R.string.a_mode_funny
    RewriteMode.STANDARD -> R.string.a_mode_standard
}

private fun RewriteMode.icon(): ImageVector = when (this) {
    RewriteMode.IMPROVE -> Icons.Filled.AutoAwesome
    RewriteMode.FORMAL -> Icons.Filled.Work
    RewriteMode.SIMPLE -> Icons.Filled.Lightbulb
    RewriteMode.FRIENDLY -> Icons.Filled.WavingHand
    RewriteMode.SHORTER -> Icons.Filled.ShortText
    RewriteMode.LONGER -> Icons.Filled.Notes
    RewriteMode.ACADEMIC -> Icons.Filled.School
    RewriteMode.FUNNY -> Icons.Filled.SentimentSatisfied
    RewriteMode.STANDARD -> Icons.Filled.Subject
}

/**
 * Tab 2 (ASSISTANT.md, "Rewrite tab"): a 3 × 3 grid of styles, then up to three version cards, then
 * "↻ 3 more {Style} versions" and Use. Opening the tab only pre-selects the saved style.
 */
@Composable
fun RewriteTab(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onDone: () -> Unit
) {
    val rewrite by controller.rewrite.collectAsState()
    val session by controller.session.state.collectAsState()
    val myAi by controller.myAi.collectAsState()
    // Tone styles use the daily words for Rewrite/Translate/Write; Improve is grammar and stays open.
    val extrasLock = remember(rewrite) { controller.extrasLock() }
    // A built-in style is selected unless one of My tones (or its Upgrade notice) is showing.
    val custom = rewrite.customToneId != null || rewrite.premiumRequired
    val selectedMode = rewrite.mode.takeUnless { custom }

    val compact = LocalAssistantCompact.current
    Column {
        if (compact) {
            ToneChips(
                selected = selectedMode,
                extrasLocked = extrasLock != null,
                onSelect = controller::selectRewriteMode
            )
        } else {
            ToneGrid(
                selected = selectedMode,
                extrasLocked = extrasLock != null,
                onSelect = controller::selectRewriteMode
            )
        }
        Spacer(Modifier.height(if (compact) 6.dp else 8.dp))
        MyAiRow(
            title = stringResource(R.string.a_my_tones),
            premium = controller.isPaidUser(),
            loaded = myAi.loaded,
            chips = myAi.tones.mapNotNull { t -> t.id?.let { MyAiChip(it, t.name) } },
            selectedId = rewrite.customToneId,
            lockedSelected = rewrite.premiumRequired,
            enabled = extrasLock == null,
            emptyHint = stringResource(R.string.a_my_tones_empty),
            onSelect = { id -> myAi.tones.firstOrNull { it.id == id }?.let(controller::selectCustomTone) },
            onLocked = controller::showMyTonesUpgrade,
            tag = "my_tone"
        )
        Spacer(Modifier.height(if (compact) 6.dp else 10.dp))

        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = if (compact) 0.dp else 72.dp)
                .verticalScroll(rememberScrollState())
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (extrasLock != null) PlanLimitNotice(extrasLock, onUpgrade)
                ResultArea(
                    rewrite = rewrite,
                    originalText = session.text,
                    locked = extrasLock != null,
                    onUpgrade = onUpgrade,
                    controller = controller
                )
            }
        }

        val hasResult = rewrite.current != null && !rewrite.loading
        WriteFailedNote(session)
        Spacer(Modifier.height(if (compact) 6.dp else 10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val toneName = rewrite.customToneId?.let { id -> myAi.tones.firstOrNull { it.id == id }?.name }
            if ((rewrite.mode.usesExtras || rewrite.customToneId != null) && hasResult && extrasLock == null) {
                SecondaryButton(
                    text = stringResource(R.string.a_more_versions, toneName ?: stringResource(rewrite.mode.labelRes())),
                    onClick = controller::moreVersions,
                    modifier = Modifier.weight(1f, fill = false)
                )
            }
            Spacer(Modifier.weight(1f))
            PrimaryButton(
                text = stringResource(R.string.a_use),
                onClick = { if (controller.useRewrite(onWriteText) != null) onDone() },
                enabled = hasResult,
                modifier = Modifier.testTag("rewrite_use")
            )
        }
    }
}

@Composable
private fun ResultArea(
    rewrite: RewriteState,
    originalText: String,
    locked: Boolean,
    onUpgrade: () -> Unit,
    controller: AssistantController
) {
    // One of My tones counts as a tone; Improve is only the built-in tile.
    val tone = rewrite.customToneId != null || rewrite.mode.usesExtras
    val improve = rewrite.customToneId == null && rewrite.mode == RewriteMode.IMPROVE
    when {
        // My tones without Premium: nothing was sent.
        rewrite.premiumRequired -> NoticeCard(
            icon = Icons.Filled.WorkspacePremium,
            title = stringResource(R.string.a_my_tones_premium),
            body = "",
            actionLabel = stringResource(R.string.a_upgrade),
            onAction = onUpgrade
        )
        // The lock notice above already says why; nothing else to show for a tone.
        locked && tone -> Unit
        rewrite.error != null && rewrite.planError != null -> PlanLimitNotice(rewrite.planError, onUpgrade)
        rewrite.error != null -> NoticeCard(
            icon = Icons.Filled.ErrorOutline,
            title = stringResource(R.string.a_rewrite_error),
            body = assistantErrorText(rewrite.error),
            actionLabel = stringResource(R.string.a_retry),
            onAction = controller::retryRewrite
        )
        // Improve: the AI was down and only the server's grammar rules answered. Finished, not loading.
        rewrite.aiUnavailable -> AiUnavailable(aiBackAt = rewrite.aiBackAt, onRetry = controller::retryRewrite)
        rewrite.loading -> SkeletonCards(if (improve) 1 else 3)
        // A style runs only when its tile is tapped: until then, say so instead of spinning.
        rewrite.current == null && tone -> SheetHint(stringResource(R.string.a_rewrite_pick))
        rewrite.current == null -> SkeletonCards(1)
        improve -> {
            val result = rewrite.current.orEmpty()
            // Improve is a small edit, so what changed is worth marking.
            val changed = remember(originalText, result) { TextDiff.changedRanges(originalText, result) }
            ResultCard(selected = true) {
                ResultBody(
                    text = { m -> HighlightedText(text = result, changed = changed, modifier = m.fillMaxWidth()) },
                    thumbs = { m -> ResultThumbs(controller, rewrite, 0, m) }
                )
            }
        }
        else -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            rewrite.results.forEachIndexed { i, version ->
                val label = stringResource(R.string.a_version_of, i + 1, rewrite.results.size)
                ResultCard(
                    selected = i == rewrite.index,
                    onClick = { controller.selectVersion(i) },
                    modifier = Modifier.semantics { contentDescription = "$label. $version" }
                ) {
                    ResultBody(
                        text = { m -> Text(version, style = resultStyle(version), color = bw.ink, modifier = m) },
                        thumbs = { m -> ResultThumbs(controller, rewrite, i, m) }
                    )
                }
            }
        }
    }
}

/** 👍 / 👎 on a result card, for version [index]. */
@Composable
private fun ResultThumbs(controller: AssistantController, rewrite: RewriteState, index: Int, modifier: Modifier) {
    val feedback = controller.feedback ?: return
    FeedbackThumbs(
        feedback,
        remember(rewrite.origin, rewrite.results, index) { controller.rewriteTarget(index) },
        modifier = modifier
    )
}

/** Nine tiles, three per row: an icon above a label. The selected tile is filled with ink. */
@Composable
private fun ToneGrid(selected: RewriteMode?, extrasLocked: Boolean, onSelect: (RewriteMode) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        RewriteMode.entries.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                row.forEach { mode ->
                    ToneTile(
                        mode = mode,
                        selected = mode == selected,
                        enabled = !(mode.usesExtras && extrasLocked),
                        onClick = { onSelect(mode) },
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

/** Landscape: the nine styles in one row of chips that scrolls sideways (the selected one in view). */
@Composable
private fun ToneChips(selected: RewriteMode?, extrasLocked: Boolean, onSelect: (RewriteMode) -> Unit) {
    val state = rememberLazyListState()
    LaunchedEffect(Unit) { state.scrollToItem(selected?.let { RewriteMode.entries.indexOf(it) }?.coerceAtLeast(0) ?: 0) }
    LazyRow(state = state, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        items(RewriteMode.entries) { mode ->
            val isSelected = mode == selected
            val enabled = !(mode.usesExtras && extrasLocked)
            val content = if (isSelected && enabled) bw.paper else bw.ink2
            Row(
                modifier = Modifier
                    .height(34.dp)
                    .clip(CircleShape)
                    .background(if (isSelected && enabled) bw.ink else bw.panel)
                    .border(1.dp, if (isSelected && enabled) bw.ink else bw.line, CircleShape)
                    .selectable(selected = isSelected, enabled = enabled, role = Role.Button, onClick = { onSelect(mode) })
                    .alpha(if (enabled) 1f else 0.4f)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(mode.icon(), contentDescription = null, tint = content, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    text = stringResource(mode.labelRes()),
                    color = content,
                    fontSize = 13.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1
                )
            }
        }
    }
}

@Composable
private fun ToneTile(mode: RewriteMode, selected: Boolean, enabled: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val fill = if (selected && enabled) bw.ink else bw.panel
    val content = when {
        selected && enabled -> bw.paper
        else -> bw.ink2
    }
    Column(
        modifier = modifier
            .heightIn(min = 60.dp)
            .clip(BwSmallShape)
            .background(fill)
            .border(1.dp, if (selected && enabled) bw.ink else bw.line, BwSmallShape)
            .selectable(selected = selected, enabled = enabled, role = Role.Button, onClick = onClick)
            .alpha(if (enabled) 1f else 0.4f)
            .padding(horizontal = 2.dp, vertical = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(mode.icon(), contentDescription = null, tint = content, modifier = Modifier.size(18.dp))
        Spacer(Modifier.height(4.dp))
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
